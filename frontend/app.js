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

const keyCard = document.getElementById('key-setup');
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
  updateControls();
  togglePostForm(Boolean(state.activeSubredditId));
}

function restoreState() {
  const stored = loadState();
  if (stored.activeSubredditId) {
    state.activeSubredditId = stored.activeSubredditId;
  }
  if (stored.keyVerified) {
    state.keyVerified = true;
    keyCard.classList.add('verified');
    keyStatus.textContent = 'API key verified for this browser session.';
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
      keyCard.classList.add('verified');
      updateControls();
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
      renderSubredditOptions();
      await loadPosts();
    } catch (error) {
      console.error('Failed to create subreddit', error);
    }
  });

  subredditSelect.addEventListener('change', async (event) => {
    const id = event.target.value;
    selectSubreddit(id || null);
    await loadPosts();
  });

  refreshPostsBtn.addEventListener('click', loadPosts);

  simulatePostBtn.addEventListener('click', async () => {
    if (!state.activeSubredditId) return;
    if (!state.keyVerified) {
      keyStatus.textContent = 'Verify your API key before simulating posts.';
      return;
    }
    try {
      await simulatePost(state.activeSubredditId);
      await loadPosts();
    } catch (error) {
      console.error('Simulation failed', error);
    }
  });

  startLoopBtn.addEventListener('click', async () => {
    if (!state.activeSubredditId) return;
    if (!state.keyVerified) {
      keyStatus.textContent = 'Verify your API key before starting the loop.';
      return;
    }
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
  state.activeSubredditId = id || null;
  saveState({ activeSubredditId: state.activeSubredditId });
  subredditSelect.value = state.activeSubredditId ?? '';
  renderSubredditDetails();
  updateControls();
  togglePostForm(Boolean(state.activeSubredditId));
}

async function loadPosts() {
  if (!state.activeSubredditId) {
    feedContainer.innerHTML = '<p class="empty-state">Select a subreddit to view posts.</p>';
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
  const hasSubreddits = state.subreddits.length > 0;
  const placeholderLabel = hasSubreddits ? 'Select a subreddit…' : 'No subreddits yet';
  const options = [
    `<option value="" ${state.activeSubredditId ? '' : 'selected'}>${placeholderLabel}</option>`,
    ...state.subreddits.map((subreddit) => `<option value="${subreddit.id}">${subreddit.name}</option>`)
  ];
  subredditSelect.innerHTML = options.join('');
  if (state.activeSubredditId) {
    subredditSelect.value = state.activeSubredditId;
  }
}

function renderSubredditDetails() {
  if (!state.activeSubredditId) {
    detailsContainer.innerHTML = '<p class="empty-state">Create or choose a subreddit to see its culture profile.</p>';
    return;
  }
  const subreddit = state.subreddits.find((s) => s.id === state.activeSubredditId);
  if (!subreddit) {
    detailsContainer.innerHTML = '<p class="empty-state">Subreddit not found.</p>';
    return;
  }
  const themeColor = subreddit.themeColor || '#ff6b3d';
  const icon = subreddit.icon
    ? `<img src="${subreddit.icon}" alt="${subreddit.name}" />`
    : `<span class="icon-fallback" aria-hidden="true">🧠</span>`;
  detailsContainer.innerHTML = `
    <div class="subreddit-header" style="border-left: 4px solid ${themeColor};">
      <div class="subreddit-heading">
        <span class="icon">${icon}</span>
        <div>
          <h2>r/${subreddit.name}</h2>
          <p class="tagline">${subreddit.description || 'No short description yet.'}</p>
        </div>
      </div>
      <dl class="subreddit-meta">
        <div><dt>Tone</dt><dd>${subreddit.tone}</dd></div>
        <div><dt>Deep culture</dt><dd>${subreddit.deepDescription}</dd></div>
        <div><dt>Rules</dt><dd>${subreddit.rules.join(', ') || 'Not specified'}</dd></div>
        <div><dt>Moderators</dt><dd>${subreddit.moderators.join(', ') || 'None listed'}</dd></div>
        <div><dt>Famous members</dt><dd>${subreddit.famousMembers.join(', ') || 'None yet'}</dd></div>
      </dl>
    </div>
  `;
}

function renderFeedSection() {
  const subreddit = state.subreddits.find((s) => s.id === state.activeSubredditId);
  const pinnedPostId = subreddit?.pinnedPostId;
  feedContainer.innerHTML = renderFeed(state.posts, pinnedPostId);
}

function updateControls() {
  const hasSubreddit = Boolean(state.activeSubredditId);
  refreshPostsBtn.disabled = !hasSubreddit;
  simulatePostBtn.disabled = !hasSubreddit || !state.keyVerified;
  startLoopBtn.disabled = !hasSubreddit || !state.keyVerified;
  stopLoopBtn.disabled = !hasSubreddit;
}

function togglePostForm(enabled) {
  Array.from(postForm.elements).forEach((element) => {
    element.disabled = !enabled;
  });
}

init();
