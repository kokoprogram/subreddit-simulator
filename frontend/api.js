const headers = {
  'Content-Type': 'application/json'
};

async function handleResponse(res) {
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return res.json();
}

export async function testApiKey(apiKey) {
  const res = await fetch('/api/test-key', {
    method: 'POST',
    headers,
    body: JSON.stringify({ apiKey })
  });
  return handleResponse(res);
}

export async function fetchConfig() {
  const res = await fetch('/api/config');
  return handleResponse(res);
}

export async function saveConfig(config) {
  const res = await fetch('/api/config', {
    method: 'POST',
    headers,
    body: JSON.stringify(config)
  });
  return handleResponse(res);
}

export async function fetchSubreddits() {
  const res = await fetch('/api/subreddits');
  return handleResponse(res);
}

export async function createSubreddit(payload) {
  const res = await fetch('/api/subreddits', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });
  return handleResponse(res);
}

export async function updateSubreddit(id, payload) {
  const res = await fetch(`/api/subreddits/${id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload)
  });
  return handleResponse(res);
}

export async function deleteSubreddit(id) {
  const res = await fetch(`/api/subreddits/${id}`, {
    method: 'DELETE'
  });
  return handleResponse(res);
}

export async function fetchPosts(id) {
  const res = await fetch(`/api/subreddits/${id}/posts`);
  return handleResponse(res);
}

export async function createPost(id, payload) {
  const res = await fetch(`/api/subreddits/${id}/posts`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });
  return handleResponse(res);
}

export async function commentOnPost(postId, payload) {
  const res = await fetch(`/api/posts/${postId}/comments`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });
  return handleResponse(res);
}

export async function moderatePost(postId, action) {
  const res = await fetch(`/api/posts/${postId}/moderate`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action })
  });
  return handleResponse(res);
}

export async function simulatePost(subredditId) {
  const res = await fetch(`/api/subreddits/${subredditId}/simulate`, {
    method: 'POST'
  });
  return handleResponse(res);
}

export async function startSimulationLoop(subredditId) {
  const res = await fetch(`/api/subreddits/${subredditId}/simulation/start`, {
    method: 'POST'
  });
  return handleResponse(res);
}

export async function stopSimulationLoop(subredditId) {
  const res = await fetch(`/api/subreddits/${subredditId}/simulation/stop`, {
    method: 'POST'
  });
  return handleResponse(res);
}
