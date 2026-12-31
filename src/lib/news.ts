import type { IconName } from '../components/Icon';
import { db } from './db';
import { isDemo } from './demo';
import type { Lang } from './i18n';
import news from './news.json';

type Text = Record<Lang, string>;

export interface NewsItem {
  id: number;
  date: string;
  icon: IconName;
  title: Text;
  text: Text;
  link?: { path: string; text: Text };
}

// Newest first. Entries in the same update share an id.
export const NEWS = news as NewsItem[];

const SEEN_KEY = 'matlogg.newsSeen';
// The last one from before there was a sheet.
const OLD_NEWS = 1;

export function markNewsSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, String(NEWS[0].id));
  } catch {}
}

export async function unseenNews(): Promise<NewsItem[]> {
  if (isDemo()) return [];
  let seen: string | null;
  try {
    seen = localStorage.getItem(SEEN_KEY);
  } catch {
    return [];
  }
  // Everything is new to someone who just started.
  if (seen == null && !(await db.entries.count()) && !(await db.body.count())) {
    markNewsSeen();
    return [];
  }
  return NEWS.filter((n) => n.id > Number(seen ?? OLD_NEWS));
}
