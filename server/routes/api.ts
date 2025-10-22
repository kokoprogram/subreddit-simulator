import express from 'express';
import { readAiConfig, writeAiConfig, testApiKey, encryptApiKey, saveApiKeyToSession, getDecryptedApiKey } from '../controllers/openrouter.js';
import type { AiConfig } from '../controllers/openrouter.js';
import { store } from '../utils/fileStore.js';
import { simulationEngine } from '../controllers/simulation.js';
import { v4 as uuid } from 'uuid';

const router = express.Router();

router.post('/test-key', async (req, res) => {
  const { apiKey } = req.body as { apiKey?: string };
  if (!apiKey) {
    return res.status(400).json({ success: false, message: 'API key is required.' });
  }

  const valid = await testApiKey(apiKey);
  if (!valid) {
    return res.status(401).json({ success: false, message: 'Invalid API key.' });
  }

  const sessionSecret = process.env.SESSION_SECRET || 'subreddit-sim-secret';
  const encrypted = encryptApiKey(apiKey, sessionSecret);
  saveApiKeyToSession(req as any, encrypted);

  return res.json({ success: true });
});

router.get('/config', async (_req, res) => {
  const config = await readAiConfig();
  res.json(config);
});

router.post('/config', async (req, res) => {
  await writeAiConfig(req.body as Partial<AiConfig>);
  res.json({ success: true });
});

router.get('/subreddits', async (_req, res) => {
  const subreddits = await store.getSubreddits();
  res.json(subreddits);
});

router.post('/subreddits', async (req, res) => {
  const { name, icon, themeColor, tone, description, deepDescription, rules, moderators, famousMembers } = req.body;
  if (!name || !tone || !deepDescription) {
    return res.status(400).json({ message: 'Name, tone, and deep description are required.' });
  }
  const subreddits = await store.getSubreddits();
  const newSubreddit = {
    id: uuid(),
    name,
    icon: icon || '',
    themeColor: themeColor || '#ff4500',
    tone,
    description: description || '',
    deepDescription,
    rules: Array.isArray(rules) ? rules : [],
    moderators: Array.isArray(moderators) ? moderators : [],
    famousMembers: Array.isArray(famousMembers) ? famousMembers : [],
    createdAt: new Date().toISOString(),
    growthSeed: Math.random(),
    pinnedPostId: undefined
  };
  subreddits.push(newSubreddit);
  await store.saveSubreddits(subreddits);
  res.status(201).json(newSubreddit);
});

router.put('/subreddits/:id', async (req, res) => {
  const { id } = req.params;
  const subreddits = await store.getSubreddits();
  const index = subreddits.findIndex((s) => s.id === id);
  if (index === -1) {
    return res.status(404).json({ message: 'Subreddit not found.' });
  }
  subreddits[index] = { ...subreddits[index], ...req.body };
  await store.saveSubreddits(subreddits);
  res.json(subreddits[index]);
});

router.delete('/subreddits/:id', async (req, res) => {
  const { id } = req.params;
  const subreddits = await store.getSubreddits();
  const posts = await store.getPosts();
  const filteredSubreddits = subreddits.filter((s) => s.id !== id);
  const filteredPosts = posts.filter((p) => p.subredditId !== id);
  await store.saveSubreddits(filteredSubreddits);
  await store.savePosts(filteredPosts);
  res.json({ success: true });
});

router.get('/subreddits/:id/posts', async (req, res) => {
  const { id } = req.params;
  const posts = await store.getPosts();
  res.json(posts.filter((post) => post.subredditId === id));
});

router.post('/subreddits/:id/posts', async (req, res) => {
  const { id } = req.params;
  const { title, body, author } = req.body;
  if (!title || !body) {
    return res.status(400).json({ message: 'Title and body are required.' });
  }
  const posts = await store.getPosts();
  const newPost = {
    id: uuid(),
    subredditId: id,
    title,
    body,
    author: author || 'u/ManualPoster',
    upvotes: 0,
    createdAt: new Date().toISOString(),
    locked: false,
    comments: []
  };
  posts.push(newPost);
  await store.savePosts(posts);
  res.status(201).json(newPost);
});

router.post('/posts/:postId/comments', async (req, res) => {
  const { postId } = req.params;
  const { body, username } = req.body;
  if (!body) {
    return res.status(400).json({ message: 'Comment body is required.' });
  }
  const posts = await store.getPosts();
  const post = posts.find((p) => p.id === postId);
  if (!post) {
    return res.status(404).json({ message: 'Post not found.' });
  }
  const comment = {
    id: uuid(),
    postId,
    body,
    username: username || 'u/ManualCommenter',
    upvotes: 0,
    createdAt: new Date().toISOString()
  };
  post.comments.push(comment);
  await store.savePosts(posts);
  res.status(201).json(comment);
});

router.post('/posts/:postId/moderate', async (req, res) => {
  const { postId } = req.params;
  const { action } = req.body as { action?: 'lock' | 'unlock' | 'pin'; };
  const subreddits = await store.getSubreddits();
  const posts = await store.getPosts();
  const post = posts.find((p) => p.id === postId);
  if (!post) {
    return res.status(404).json({ message: 'Post not found.' });
  }
  if (action === 'lock') {
    post.locked = true;
  }
  if (action === 'unlock') {
    post.locked = false;
  }
  if (action === 'pin') {
    const subreddit = subreddits.find((s) => s.id === post.subredditId);
    if (subreddit) {
      subreddit.pinnedPostId = postId;
      await store.saveSubreddits(subreddits);
    }
  }
  await store.savePosts(posts);
  res.json(post);
});

router.post('/subreddits/:id/simulate', async (req, res) => {
  const { id } = req.params;
  const subreddits = await store.getSubreddits();
  const subreddit = subreddits.find((s) => s.id === id);
  if (!subreddit) {
    return res.status(404).json({ message: 'Subreddit not found.' });
  }
  const sessionSecret = process.env.SESSION_SECRET || 'subreddit-sim-secret';
  const apiKey = getDecryptedApiKey(req as any, sessionSecret);
  if (!apiKey) {
    return res.status(403).json({ message: 'API key not configured.' });
  }

  const post = await simulationEngine.triggerOnce(req, subreddit);
  res.json({ success: Boolean(post), post });
});

router.post('/subreddits/:id/simulation/start', async (req, res) => {
  const { id } = req.params;
  const subreddits = await store.getSubreddits();
  const subreddit = subreddits.find((s) => s.id === id);
  if (!subreddit) {
    return res.status(404).json({ message: 'Subreddit not found.' });
  }
  const sessionSecret = process.env.SESSION_SECRET || 'subreddit-sim-secret';
  const apiKey = getDecryptedApiKey(req as any, sessionSecret);
  if (!apiKey) {
    return res.status(403).json({ message: 'API key not configured.' });
  }
  await simulationEngine.start(req, subreddit);
  res.json({ success: true });
});

router.post('/subreddits/:id/simulation/stop', async (req, res) => {
  const { id } = req.params;
  await simulationEngine.stop(id);
  res.json({ success: true });
});

export default router;
