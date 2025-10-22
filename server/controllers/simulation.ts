import EventEmitter from 'events';
import { store, PostRecord, SubredditRecord } from '../utils/fileStore.js';
import { requestSubredditContent, persistGeneratedPost, getDecryptedApiKey, readAiConfig } from './openrouter.js';
import type { Request } from 'express';

class SimulationEngine extends EventEmitter {
  private timers = new Map<string, NodeJS.Timeout>();

  constructor() {
    super();
  }

  public async start(req: Request, subreddit: SubredditRecord): Promise<void> {
    await this.stop(subreddit.id);
    const config = await readAiConfig();

    const minInterval = Number(config.minIntervalMs);
    const maxInterval = Number(config.maxIntervalMs);

    if (!minInterval || !maxInterval || minInterval <= 0 || maxInterval < minInterval) {
      return;
    }

    const scheduleNext = async () => {
      const delay = this.getRandomInterval(minInterval, maxInterval);
      const timer = setTimeout(async () => {
        try {
          await this.generatePost(req, subreddit);
        } catch (error) {
          this.emit('simulation:error', error as Error, subreddit);
        } finally {
          scheduleNext();
        }
      }, delay);
      this.timers.set(subreddit.id, timer);
    };

    scheduleNext();
  }

  public async stop(subredditId: string): Promise<void> {
    const timer = this.timers.get(subredditId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(subredditId);
    }
  }

  public async triggerOnce(req: Request, subreddit: SubredditRecord): Promise<PostRecord | null> {
    try {
      await this.stop(subreddit.id);
      return await this.generatePost(req, subreddit);
    } catch (error) {
      this.emit('simulation:error', error as Error, subreddit);
      return null;
    }
  }

  private getRandomInterval(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  private async generatePost(req: Request, subreddit: SubredditRecord): Promise<PostRecord | null> {
    const config = await readAiConfig();
    const sessionSecret = process.env.SESSION_SECRET || 'subreddit-sim-secret';
    const apiKey = getDecryptedApiKey(req as any, sessionSecret);
    if (!apiKey) {
      throw new Error('No API key configured for this session.');
    }

    const enableComments = config.enableComments.trim().toLowerCase() === 'true';

    const generated = await requestSubredditContent({
      apiKey,
      prompt: {
        name: subreddit.name,
        deepDescription: subreddit.deepDescription,
        tone: subreddit.tone,
        rules: subreddit.rules,
        moderators: subreddit.moderators,
        famousMembers: subreddit.famousMembers,
        enableComments
      },
      config
    });

    if (!generated) {
      return null;
    }

    if (!enableComments) {
      generated.comments = [];
    }

    const post = await persistGeneratedPost(subreddit.id, generated);
    this.emit('post:generated', post);
    return post;
  }
}

export const simulationEngine = new SimulationEngine();
