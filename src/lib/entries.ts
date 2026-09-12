import { portionLabel } from './i18n';
import { fmt } from './nutrition';
import { sourceLabel, type Entry } from './types';

export function entryTitle(e: Entry): string {
  return e.name || sourceLabel('quick');
}

export function quantityLabel(a: Pick<Entry, 'unitLabel' | 'quantity' | 'grams'>): string {
  if (a.unitLabel && a.quantity != null)
    return `${fmt(a.quantity)} ${portionLabel(a.unitLabel, a.quantity)} · ${fmt(a.grams)} g`;
  return `${fmt(a.grams)} g`;
}

export function amountLabel(e: Entry): string {
  if (e.source === 'quick') return e.name ? sourceLabel('quick') : '';
  return quantityLabel(e);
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
