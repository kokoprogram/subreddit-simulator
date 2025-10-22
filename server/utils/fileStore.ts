import { promises as fs } from 'fs';
import path from 'path';

const baseDir = path.resolve(process.cwd(), 'data');

async function readJson<T>(fileName: string, fallback: T): Promise<T> {
  try {
    const filePath = path.join(baseDir, fileName);
    const data = await fs.readFile(filePath, 'utf8');
    return JSON.parse(data) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return fallback;
    }
    throw error;
  }
}

async function writeJson<T>(fileName: string, data: T): Promise<void> {
  const filePath = path.join(baseDir, fileName);
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export const store = {
  async getSubreddits() {
    return readJson<SubredditRecord[]>('subreddits.json', []);
  },
  async saveSubreddits(subreddits: SubredditRecord[]) {
    await writeJson('subreddits.json', subreddits);
  },
  async getPosts() {
    return readJson<PostRecord[]>('posts.json', []);
  },
  async savePosts(posts: PostRecord[]) {
    await writeJson('posts.json', posts);
  }
};

export interface SubredditRecord {
  id: string;
  name: string;
  icon: string;
  themeColor: string;
  tone: string;
  description: string;
  deepDescription: string;
  rules: string[];
  moderators: string[];
  famousMembers: string[];
  createdAt: string;
  growthSeed: number;
  pinnedPostId?: string;
}

export interface CommentRecord {
  id: string;
  postId: string;
  body: string;
  username: string;
  upvotes: number;
  createdAt: string;
}

export interface PostRecord {
  id: string;
  subredditId: string;
  title: string;
  body: string;
  author: string;
  upvotes: number;
  createdAt: string;
  locked: boolean;
  comments: CommentRecord[];
}
