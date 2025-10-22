# 🌐 Subreddit Simulator

Craft thriving subreddit cultures powered by modular OpenRouter AI settings. This project delivers a VPS-friendly stack with a responsive UI, secure key proxying, and a tick-based simulation engine.

## ✨ Features
- **OpenRouter onboarding** — in-app key verification with encrypted session storage.
- **Modular AI controls** — edit every parameter live via `/config/ai.json` or the settings panel.
- **Dynamic subreddit builder** — define tone, deep description, rules, moderators, and famous members.
- **Autonomous culture loop** — fire single simulations or continuous loops with exponential-backoff AI requests.
- **Persistent JSON datastore** — subreddits, posts, and comments stored under `data/`.
- **Manual community tools** — add posts, comments, and moderate (pin, lock, unlock).

## 🗂️ Project Layout
```
/config/ai.json          ← AI settings defaults (safe pacing + dolphin model)
/data/*.json             ← Lightweight JSON persistence
/frontend/*.js, *.css    ← Client UI modules (ES modules)
/public/index.html       ← Entry point served by Express
/server/**/*.ts          ← Express backend + simulation engine
```

## 🚀 Getting Started
1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Build TypeScript**
   ```bash
   npm run build
   ```
3. **Run the server**
   ```bash
   npm start
   ```
   The simulator listens on [http://localhost:3000](http://localhost:3000).

### Development mode
Use live TypeScript execution:
```bash
npm run dev
```

## ⚙️ Configuration
- Edit `config/ai.json` or use the in-app AI Settings panel. Sensible defaults ship with the lightweight `cognitivecomputations/dolphin-mistral-24b-venice-edition:free` model, conservative retry logic, and two-to-five minute simulation intervals so you can test safely before tuning.
- Provide `SESSION_SECRET` in production to secure session cookies and encryption.

## 🔐 OpenRouter API Flow
1. Enter your API key on first load.
2. Backend validates the key via `cognitivecomputations/dolphin-mistral-24b-venice-edition:free` with a 1-token ping.
3. Key is encrypted server-side and stored in the session (never written to disk).
4. Simulation calls proxy through the backend with exponential backoff and culture-aware local fallbacks if OpenRouter is unavailable.

## 🛠️ Simulation Loop
- Manual trigger: **Simulate Post** button sends a single request.
- Continuous loop: **Start Loop** / **Stop Loop** buttons manage per-subreddit timers respecting `minIntervalMs`/`maxIntervalMs`.
- Generated content persists to `data/posts.json` and renders instantly in the feed.

## 📦 VPS Deployment
```bash
git clone https://github.com/you/subreddit-sim-web.git
cd subreddit-sim-web
npm install
npm run build
node dist/server/server.js
```
Configure Nginx as a reverse proxy:
```nginx
server {
  server_name yourdomain.com;
  location / {
    proxy_pass http://localhost:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

## 🧭 Operational Notes
- Ensure Node.js 18+ for native `fetch` support.
- Provide `config/ai.json` with realistic numeric values before enabling the loop.
- Data persists across restarts in the `data/` directory; back it up for production.

Enjoy cultivating vibrant AI-driven subreddit cultures! 🌱
