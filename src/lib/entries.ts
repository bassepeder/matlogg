import { portionLabel } from './i18n';
import { fmt } from './nutrition';
import { sourceLabel, type Entry } from './types';

export function entryTitle(e: Entry): string {
  return e.name || sourceLabel('quick');
}

export function amountLabel(e: Entry): string {
  if (e.source === 'quick') return e.name ? sourceLabel('quick') : '';
  if (e.unitLabel && e.quantity != null) return `${fmt(e.quantity)} ${portionLabel(e.unitLabel)} · ${fmt(e.grams)} g`;
  return `${fmt(e.grams)} g`;
}

export function groupEntries(list: Entry[]): (Entry | Entry[])[] {
  const out: (Entry | Entry[])[] = [];
  const groups = new Map<string, Entry[]>();
  for (const e of list) {
    if (!e.group) {
      out.push(e);
      continue;
    }
    const g = groups.get(e.group);
    if (g) g.push(e);
    else {
      const fresh = [e];
      groups.set(e.group, fresh);
      out.push(fresh);
    }
  }
  return out;
}
