import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';

import { todayISO } from './dates';
import { DEFAULT_SETTINGS, getSettings } from './db';
import { loadedMatvaretabellen, loadMatvaretabellen, type MvtTable } from './matvaretabellen';
import { mealsOf, type Meal, type Settings } from './types';

let lastSettings: Settings | undefined;

export function useSettingsState(): Settings | undefined {
  const s = useLiveQuery(getSettings, []);
  if (s) lastSettings = s;
  return s ?? lastSettings;
}

export function useSettings(): Settings {
  return useSettingsState() ?? DEFAULT_SETTINGS;
}

export function useMeals(): Meal[] {
  return mealsOf(useSettings());
}

// Changes at midnight, and when the app comes back after being in the background.
export function useToday(): string {
  const [today, setToday] = useState(todayISO);
  useEffect(() => {
    const check = () => setToday(todayISO());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}

// a second tap before the first save is done would save twice
export function useOnce(): (work: () => Promise<unknown>) => Promise<void> {
  const busy = useRef(false);
  return async (work) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
    } finally {
      busy.current = false;
    }
  };
}

export function useMatvaretabellen(): { table?: MvtTable; error?: string } {
  const [state, setState] = useState<{ table?: MvtTable; error?: string }>(() => ({ table: loadedMatvaretabellen() }));
  useEffect(() => {
    let alive = true;
    loadMatvaretabellen().then(
      (table) => alive && setState({ table }),
      (e: Error) => alive && setState({ error: e.message }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

export function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}
