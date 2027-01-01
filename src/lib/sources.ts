import type { Settings, SourceId } from './types';

const ALL: SourceId[] = ['mvt', 'vetduat', 'kassal', 'off'];

export const SOURCE_NAMES: Record<SourceId, string> = {
  mvt: 'Matvaretabellen',
  vetduat: 'VetDuAt',
  kassal: 'Kassalapp',
  off: 'Open Food Facts',
};

// A source that is new since the order was saved goes last.
export function sourcesOf({ sources = [] }: Pick<Settings, 'sources'>): NonNullable<Settings['sources']> {
  const saved = sources.filter((s) => ALL.includes(s.id));
  return [...saved, ...ALL.filter((id) => !saved.some((s) => s.id === id)).map((id) => ({ id }))];
}

export const shownSources = (settings: Pick<Settings, 'sources'>): SourceId[] =>
  sourcesOf(settings).flatMap((s) => (s.hidden ? [] : [s.id]));
