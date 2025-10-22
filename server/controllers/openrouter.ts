import type { Request } from 'express';
import { decrypt, encrypt } from '../utils/crypto.js';
import { store, PostRecord } from '../utils/fileStore.js';
import { v4 as uuid } from 'uuid';
import fs from 'fs/promises';
import path from 'path';

const OPENROUTER_DEFAULT_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

interface SessionWithKey extends Request {
  session: {
    id: string;
    apiKey?: string;
    encryptedApiKey?: {
      iv: string;
      content: string;
      authTag: string;
    };
  } & Request['session'];
}

export interface AiConfig {
  apiEndpoint: string;
  model: string;
  temperature: string;
  maxTokens: string;
  minIntervalMs: string;
  maxIntervalMs: string;
  tokenBudget: string;
  retryAttempts: string;
  enableComments: string;
}

export async function readAiConfig(): Promise<AiConfig> {
  const configPath = path.resolve(process.cwd(), 'config/ai.json');
  const raw = await fs.readFile(configPath, 'utf8');
  return JSON.parse(raw) as AiConfig;
}

export async function writeAiConfig(config: AiConfig): Promise<void> {
  const configPath = path.resolve(process.cwd(), 'config/ai.json');
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8');
}

export function saveApiKeyToSession(req: SessionWithKey, encryptedKey: { iv: string; content: string; authTag: string }): void {
  req.session.encryptedApiKey = encryptedKey;
}

export function encryptApiKey(apiKey: string, secret: string) {
  return encrypt(apiKey, secret);
}

export function getDecryptedApiKey(req: SessionWithKey, secret: string): string | undefined {
  if (!req.session?.encryptedApiKey) {
    return undefined;
  }
  try {
    return decrypt(req.session.encryptedApiKey, secret);
  } catch (error) {
    console.error('Failed to decrypt API key', error);
    return undefined;
  }
}

async function fetchWithRetry(apiKey: string, endpoint: string, body: Record<string, unknown>, retries: number): Promise<Response> {
  let attempt = 0;
  let delay = 1000;
  while (attempt <= retries) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (response.ok || (response.status !== 429 && response.status < 500)) {
      return response;
    }

    attempt += 1;
    if (attempt > retries) {
      return response;
    }

    await new Promise((resolve) => setTimeout(resolve, delay));
    delay *= 2;
  }
  return fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
}

export async function testApiKey(apiKey: string): Promise<boolean> {
  try {
    const response = await fetch(OPENROUTER_DEFAULT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'openrouter/openai/gpt-4o-mini',
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1
      })
    });

    if (!response.ok) {
      console.error('API key test failed', await response.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error('API key test error', error);
    return false;
  }
}

export interface GeneratedContent {
  title: string;
  body: string;
  author: string;
  upvotes: number;
  comments?: Array<{ username: string; body: string; upvotes: number }>;
}

export async function requestSubredditContent(options: {
  apiKey: string;
  prompt: {
    name: string;
    deepDescription: string;
    tone: string;
    rules: string[];
    moderators: string[];
    famousMembers: string[];
    enableComments: boolean;
  };
  config: AiConfig;
  retryOverride?: number;
}): Promise<GeneratedContent | null> {
  const { apiKey, prompt, config, retryOverride } = options;
  const endpoint = config.apiEndpoint.trim() || OPENROUTER_DEFAULT_ENDPOINT;
  const retryAttempts = Number(config.retryAttempts) || retryOverride || 2;
  const temperature = config.temperature ? Number(config.temperature) : undefined;
  const maxTokens = config.maxTokens ? Number(config.maxTokens) : undefined;
  if (!config.model) {
    throw new Error('AI model not configured.');
  }

  const payload = {
    model: config.model,
    temperature,
    max_tokens: maxTokens,
    messages: [
      {
        role: 'system',
        content: `You simulate Reddit-like content for a subreddit named ${prompt.name}.` +
          `\nDeep Description: ${prompt.deepDescription}` +
          `\nTone: ${prompt.tone}` +
          `\nRules: ${prompt.rules.join('; ') || 'None'}` +
          `\nModerators: ${prompt.moderators.join(', ') || 'None'}` +
          `\nFamous Members: ${prompt.famousMembers.join(', ') || 'None'}` +
          `\nRespond with strict JSON matching the schema.`
      },
      {
        role: 'user',
        content: 'Generate a fresh subreddit post and initial comments based on the culture, tone, and personalities described.'
      }
    ]
  };

  try {
    const response = await fetchWithRetry(apiKey, endpoint, payload, retryAttempts);

    if (!response.ok) {
      console.error('OpenRouter response error', response.status, await response.text());
      return loadFallbackContent(prompt.name);
    }

    const json = await response.json();
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      return loadFallbackContent(prompt.name);
    }

    try {
      return JSON.parse(content) as GeneratedContent;
    } catch (error) {
      console.error('Failed to parse AI response', error, content);
      return loadFallbackContent(prompt.name);
    }
  } catch (error) {
    console.error('OpenRouter request failed', error);
    return loadFallbackContent(prompt.name);
  }
}

async function loadFallbackContent(subredditName: string): Promise<GeneratedContent | null> {
  try {
    const samplePath = path.resolve(process.cwd(), 'server/controllers/samples/fallback.json');
    const raw = await fs.readFile(samplePath, 'utf8');
    const sample = JSON.parse(raw) as GeneratedContent;
    return {
      ...sample,
      title: `${subredditName} Snapshot: ${sample.title}`
    };
  } catch (error) {
    console.error('Failed to load fallback content', error);
    return null;
  }
}

export async function persistGeneratedPost(subredditId: string, generated: GeneratedContent): Promise<PostRecord> {
  const posts = await store.getPosts();
  const newPost: PostRecord = {
    id: uuid(),
    subredditId,
    title: generated.title,
    body: generated.body,
    author: generated.author,
    upvotes: generated.upvotes,
    createdAt: new Date().toISOString(),
    locked: false,
    comments: (generated.comments || []).map((comment) => ({
      id: uuid(),
      postId: '',
      body: comment.body,
      username: comment.username,
      upvotes: comment.upvotes,
      createdAt: new Date().toISOString()
    }))
  };
  newPost.comments = newPost.comments.map((comment) => ({ ...comment, postId: newPost.id }));
  posts.push(newPost);
  await store.savePosts(posts);
  return newPost;
}
