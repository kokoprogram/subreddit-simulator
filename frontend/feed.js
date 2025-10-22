function renderComments(comments) {
  if (!comments || comments.length === 0) {
    return '';
  }
  return `
    <div class="comments">
      ${comments
        .map(
          (comment) => `
            <div class="comment">
              <strong>${comment.username}</strong> · <span>${comment.upvotes} ▲</span>
              <div>${comment.body}</div>
            </div>
          `
        )
        .join('')}
    </div>
  `;
}

export function renderPostCard(post, pinnedPostId) {
  const pinnedBadge = pinnedPostId === post.id ? '<span class="badge">📌 Pinned</span>' : '';
  const lockedBadge = post.locked ? '<span class="badge">🔒 Locked</span>' : '';
  return `
    <article class="post-card" data-post-id="${post.id}">
      <header>
        <h3 class="title">${post.title}</h3>
        <div class="meta">${post.author} · ${new Date(post.createdAt).toLocaleString()} · ${post.upvotes} ▲ ${pinnedBadge} ${lockedBadge}</div>
      </header>
      <p>${post.body}</p>
      <footer>
        <button class="moderate" data-action="pin">Pin</button>
        <button class="moderate" data-action="lock">Lock</button>
        <button class="moderate" data-action="unlock">Unlock</button>
        <form class="comment-form">
          <input type="text" name="username" placeholder="Username" />
          <input type="text" name="body" placeholder="Add a comment" required />
          <button type="submit">Comment</button>
        </form>
        ${renderComments(post.comments)}
      </footer>
    </article>
  `;
}

export function renderFeed(posts, pinnedPostId) {
  if (!posts || posts.length === 0) {
    return '<p class="empty-state">No posts yet. Simulate or create one!</p>';
  }
  return posts
    .sort((a, b) => new Date(b.createdAt).valueOf() - new Date(a.createdAt).valueOf())
    .map((post) => renderPostCard(post, pinnedPostId))
    .join('');
}
