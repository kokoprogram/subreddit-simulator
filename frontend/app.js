import {
  testApiKey,
  fetchSubreddits,
  createSubreddit,
  fetchPosts,
  createPost,
  commentOnPost,
  moderatePost,
  simulatePost,
  startSimulationLoop,
  stopSimulationLoop
} from './api.js';
import { mountAiSettings } from './aiSettings.js';
import { renderFeed } from './feed.js';
import { loadState, saveState } from './storage.js';

const state = {
  subreddits: [],
  posts: [],
  activeSubredditId: null,
  keyVerified: false
};

const keyInput = document.getElementById('api-key-input');
const testKeyBtn = document.getElementById('test-key-btn');
const keyStatus = document.getElementById('key-status');
const subredditSelect = document.getElementById('subreddit-select');
const feedContainer = document.getElementById('feed');
const detailsContainer = document.getElementById('subreddit-details');
const refreshPostsBtn = document.getElementById('refresh-posts-btn');
const simulatePostBtn = document.getElementById('simulate-post-btn');
const startLoopBtn = document.getElementById('start-loop-btn');
const stopLoopBtn = document.getElementById('stop-loop-btn');
const subredditForm = document.getElementById('create-subreddit-form');
const postForm = document.getElementById('create-post-form');

async function init() {
  await mountAiSettings(document.getElementById('ai-settings'));
  restoreState();
  bindEvents();
  await hydrateSubreddits();
}

function restoreState() {
  const stored = loadState();
  if (stored.activeSubredditId) {
    state.activeSubredditId = stored.activeSubredditId;
  }
  if (stored.keyVerified) {
    state.keyVerified = true;
    document.getElementById('key-setup').classList.add('verified');
    keyStatus.textContent = 'Key verified for this session.';
  }
}

function bindEvents() {
  testKeyBtn.addEventListener('click', async () => {
    const apiKey = keyInput.value.trim();
    if (!apiKey) {
      keyStatus.textContent = 'Please enter your API key first.';
      return;
    }
    keyStatus.textContent = 'Testing…';
    try {
      await testApiKey(apiKey);
      state.keyVerified = true;
      saveState({ keyVerified: true });
      keyStatus.textContent = '✅ API key verified!';
      document.getElementById('key-setup').classList.add('verified');
    } catch (error) {
      keyStatus.textContent = '❌ Key failed. Check console for details.';
      console.error(error);
    }
  });

  subredditForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(subredditForm);
    const payload = {
      name: formData.get('name'),
      icon: formData.get('icon'),
      themeColor: formData.get('themeColor'),
      tone: formData.get('tone'),
      description: formData.get('description'),
      deepDescription: formData.get('deepDescription'),
      rules: formData.get('rules')?.toString().split(',').map((v) => v.trim()).filter(Boolean) ?? [],
      moderators: formData.get('moderators')?.toString().split(',').map((v) => v.trim()).filter(Boolean) ?? [],
      famousMembers: formData.get('famousMembers')?.toString().split(',').map((v) => v.trim()).filter(Boolean) ?? []
    };

    try {
      const created = await createSubreddit(payload);
      state.subreddits.push(created);
      selectSubreddit(created.id);
      subredditForm.reset();
      await loadPosts();
      renderSubredditOptions();
    } catch (error) {
      console.error('Failed to create subreddit', error);
    }
  });

  subredditSelect.addEventListener('change', async (event) => {
    const id = event.target.value;
    selectSubreddit(id);
    await loadPosts();
  });

  refreshPostsBtn.addEventListener('click', loadPosts);

  simulatePostBtn.addEventListener('click', async () => {
    if (!state.activeSubredditId) return;
    try {
      await simulatePost(state.activeSubredditId);
      await loadPosts();
    } catch (error) {
      console.error('Simulation failed', error);
    }
  });

  startLoopBtn.addEventListener('click', async () => {
    if (!state.activeSubredditId) return;
    try {
      await startSimulationLoop(state.activeSubredditId);
    } catch (error) {
      console.error('Failed to start simulation loop', error);
    }
  });

  stopLoopBtn.addEventListener('click', async () => {
    if (!state.activeSubredditId) return;
    try {
      await stopSimulationLoop(state.activeSubredditId);
    } catch (error) {
      console.error('Failed to stop simulation loop', error);
    }
  });

  postForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.activeSubredditId) {
      return;
    }
    const formData = new FormData(postForm);
    const payload = {
      title: formData.get('title'),
      body: formData.get('body'),
      author: formData.get('author')
    };
    try {
      await createPost(state.activeSubredditId, payload);
      postForm.reset();
      await loadPosts();
    } catch (error) {
      console.error('Failed to create post', error);
    }
  });

  feedContainer.addEventListener('submit', async (event) => {
    if (!(event.target instanceof HTMLFormElement)) return;
    if (!event.target.classList.contains('comment-form')) return;
    event.preventDefault();
    const article = event.target.closest('article');
    const postId = article?.dataset.postId;
    if (!postId) return;
    const formData = new FormData(event.target);
    const payload = {
      username: formData.get('username'),
      body: formData.get('body')
    };
    try {
      await commentOnPost(postId, payload);
      event.target.reset();
      await loadPosts();
    } catch (error) {
      console.error('Failed to add comment', error);
    }
  });

  feedContainer.addEventListener('click', async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.classList.contains('moderate')) return;
    const action = target.dataset.action;
    const article = target.closest('article');
    const postId = article?.dataset.postId;
    if (!postId) return;
    try {
      await moderatePost(postId, action);
      await loadPosts();
    } catch (error) {
      console.error('Moderation failed', error);
    }
  });
}

async function hydrateSubreddits() {
  try {
    state.subreddits = await fetchSubreddits();
    renderSubredditOptions();
    if (!state.activeSubredditId && state.subreddits.length > 0) {
      selectSubreddit(state.subreddits[0].id);
    }
    if (state.activeSubredditId) {
      await loadPosts();
    }
  } catch (error) {
    console.error('Failed to load subreddits', error);
  }
}

function selectSubreddit(id) {
  state.activeSubredditId = id;
  saveState({ activeSubredditId: id });
  subredditSelect.value = id ?? '';
  renderSubredditDetails();
}

async function loadPosts() {
  if (!state.activeSubredditId) {
    feedContainer.innerHTML = '<p>Select a subreddit to view posts.</p>';
    return;
  }
  try {
    state.posts = await fetchPosts(state.activeSubredditId);
    renderFeedSection();
  } catch (error) {
    console.error('Failed to load posts', error);
  }
}

function renderSubredditOptions() {
  subredditSelect.innerHTML = state.subreddits
    .map((subreddit) => `<option value="${subreddit.id}">${subreddit.name}</option>`)
    .join('');
}

function renderSubredditDetails() {
  if (!state.activeSubredditId) {
    detailsContainer.innerHTML = '<p>No subreddit selected.</p>';
    return;
  }
  const subreddit = state.subreddits.find((s) => s.id === state.activeSubredditId);
  if (!subreddit) {
    detailsContainer.innerHTML = '<p>Subreddit not found.</p>';
    return;
  }
  detailsContainer.innerHTML = `
    <div style="border-left: 4px solid ${subreddit.themeColor}; padding-left: 1rem;">
      <h2>
        <span class="icon">${subreddit.icon ? `<img src="${subreddit.icon}" alt="${subreddit.name}" />` : '🧠'}</span>
        r/${subreddit.name}
      </h2>
      <p>${subreddit.description ?? ''}</p>
      <p><strong>Tone:</strong> ${subreddit.tone}</p>
      <p><strong>Deep Description:</strong> ${subreddit.deepDescription}</p>
      <p><strong>Rules:</strong> ${subreddit.rules.join(', ') || 'Not specified'}</p>
      <p><strong>Moderators:</strong> ${subreddit.moderators.join(', ') || 'None'}</p>
      <p><strong>Famous Members:</strong> ${subreddit.famousMembers.join(', ') || 'None'}</p>
    </div>
  `;
}

function renderFeedSection() {
  const subreddit = state.subreddits.find((s) => s.id === state.activeSubredditId);
  const pinnedPostId = subreddit?.pinnedPostId;
  feedContainer.innerHTML = renderFeed(state.posts, pinnedPostId);
}

init();
