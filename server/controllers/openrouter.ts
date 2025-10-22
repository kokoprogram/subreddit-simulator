import type { Request } from 'express';
import { decrypt, encrypt } from '../utils/crypto.js';
import { store, PostRecord } from '../utils/fileStore.js';
import { v4 as uuid } from 'uuid';
import fs from 'fs/promises';
import path from 'path';

const OPENROUTER_DEFAULT_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

const DEFAULT_AI_CONFIG: AiConfig = {
  apiEndpoint: OPENROUTER_DEFAULT_ENDPOINT,
  model: 'cognitivecomputations/dolphin-mistral-24b-venice-edition:free',
  temperature: '0.9',
  maxTokens: '600',
  minIntervalMs: '120000',
  maxIntervalMs: '300000',
  tokenBudget: '5000',
  retryAttempts: '2',
  enableComments: 'true'
};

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

function normalizeAiConfig(config: Partial<AiConfig> | null | undefined): AiConfig {
  const merged = { ...DEFAULT_AI_CONFIG, ...(config ?? {}) } as AiConfig;
  return Object.fromEntries(
    Object.entries(merged).map(([key, value]) => [
      key,
      value === undefined || value === null || value === ''
        ? DEFAULT_AI_CONFIG[key as keyof AiConfig]
        : String(value)
    ])
  ) as AiConfig;
}

export async function readAiConfig(): Promise<AiConfig> {
  const configPath = path.resolve(process.cwd(), 'config/ai.json');
  try {
    const raw = await fs.readFile(configPath, 'utf8');
    return normalizeAiConfig(JSON.parse(raw) as Partial<AiConfig>);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      await writeAiConfig(DEFAULT_AI_CONFIG);
      return { ...DEFAULT_AI_CONFIG };
    }
    throw error;
  }
}

export async function writeAiConfig(config: Partial<AiConfig>): Promise<void> {
  const configPath = path.resolve(process.cwd(), 'config/ai.json');
  const normalized = normalizeAiConfig(config);
  await fs.writeFile(configPath, JSON.stringify(normalized, null, 2), 'utf8');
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
        model: DEFAULT_AI_CONFIG.model,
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
  const normalized = normalizeAiConfig(config);
  const endpoint = normalized.apiEndpoint.trim() || OPENROUTER_DEFAULT_ENDPOINT;
  const retryAttempts = Number(normalized.retryAttempts) || retryOverride || 2;
  const temperature = normalized.temperature ? Number(normalized.temperature) : undefined;
  const maxTokens = normalized.maxTokens ? Number(normalized.maxTokens) : undefined;
  if (!normalized.model) {
    throw new Error('AI model not configured.');
  }

  const payload = {
    model: normalized.model,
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
      return loadFallbackContent(prompt);
    }

    const json = await response.json();
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      return loadFallbackContent(prompt);
    }

    try {
      return JSON.parse(content) as GeneratedContent;
    } catch (error) {
      console.error('Failed to parse AI response', error, content);
      return loadFallbackContent(prompt);
    }
  } catch (error) {
    console.error('OpenRouter request failed', error);
    return loadFallbackContent(prompt);
  }
}

async function loadFallbackContent(prompt: {
  name: string;
  deepDescription: string;
  tone: string;
  rules: string[];
  moderators: string[];
  famousMembers: string[];
  enableComments: boolean;
}): Promise<GeneratedContent | null> {
  try {
    return createLocalFallback(prompt);
  } catch (error) {
    console.error('Local fallback generation failed', error);
  }

  try {
    const samplePath = path.resolve(process.cwd(), 'server/controllers/samples/fallback.json');
    const raw = await fs.readFile(samplePath, 'utf8');
    const sample = JSON.parse(raw) as GeneratedContent;
    return {
      ...sample,
      title: `${prompt.name} Snapshot: ${sample.title}`
    };
  } catch (error) {
    console.error('Failed to load fallback content', error);
    return null;
  }
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function sentenceCase(input: string): string {
  if (!input) {
    return input;
  }
  return input.charAt(0).toUpperCase() + input.slice(1);
}

function createLocalFallback(prompt: {
  name: string;
  deepDescription: string;
  tone: string;
  rules: string[];
  moderators: string[];
  famousMembers: string[];
  enableComments: boolean;
}): GeneratedContent {
  const keywords = prompt.deepDescription
    .split(/[^a-zA-Z]+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 4)
    .slice(0, 12);

  const tonePhrases: Record<string, string[]> = {
    wholesome: ['gentle', 'supportive', 'uplifting'],
    chaotic: ['unexpected', 'wild', 'offbeat'],
    academic: ['rigorous', 'sourced', 'thoughtful'],
    default: ['lively', 'spirited', 'curious']
  };
  const toneKey = prompt.tone.toLowerCase();
  const toneDescriptor = pick(tonePhrases[toneKey as keyof typeof tonePhrases] ?? tonePhrases.default);

  const themeKeyword = keywords.length > 0 ? pick(keywords) : prompt.tone || prompt.name;
  const capitalizedKeyword = sentenceCase(themeKeyword);

  const titleStarters = [
    `Let's talk about ${capitalizedKeyword}`,
    `${capitalizedKeyword} keeps popping up`,
    `Today's ${capitalizedKeyword} check-in`,
    `${capitalizedKeyword} and the community pulse`
  ];

  const contextLines = [
    `This community prides itself on staying ${toneDescriptor} while exploring ${capitalizedKeyword.toLowerCase()}.`,
    `The deep culture notes emphasise ${prompt.deepDescription.slice(0, 120)}...`,
    `Moderators ${prompt.moderators.join(', ') || 'the mod team'} want to keep things aligned with our core values.`
  ];

  const body = [
    pick([
      `Hey r/${prompt.name}, I've been reflecting on how ${capitalizedKeyword.toLowerCase()} shapes our daily threads.`,
      `Quick pulse check for r/${prompt.name}: what does ${capitalizedKeyword.toLowerCase()} look like for you right now?`,
      `Inspired by a chat in modmail about ${capitalizedKeyword.toLowerCase()}, so let's surface it to the front page.`
    ]),
    pick(contextLines),
    `How does this resonate with our rules${prompt.rules.length ? ` like ${prompt.rules.join(', ')}` : ''}?`
  ].join('\n\n');

  const baseAuthorPool = prompt.famousMembers.length > 0 ? prompt.famousMembers : ['u/SimulatedNarrator', 'u/SubCultureScribe'];
  const author = pick(baseAuthorPool);

  const baseUpvotes = Math.floor(Math.random() * 200) + 50;

  const comments = !prompt.enableComments
    ? []
    : Array.from({ length: Math.floor(Math.random() * 3) + 1 }).map(() => ({
        username: pick(
          [
            ...prompt.famousMembers,
            'u/CommunityVoice',
            'u/FirstTimePoster',
            'u/MetaMod'
          ].filter(Boolean) || ['u/CommunityVoice']
        ),
        body: pick([
          `I love how this ties back to our culture of ${toneDescriptor} dialogue.`,
          `Does anyone remember when we first talked about ${themeKeyword.toLowerCase()} last season?`,
          `Mods might want to pin a resources thread if this keeps growing.`
        ]),
        upvotes: Math.floor(Math.random() * 80)
      }));

  return {
    title: pick(titleStarters),
    body,
    author,
    upvotes: baseUpvotes,
    comments
  };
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
