import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';

import App from './App';
import { startAutoBackup } from './lib/autobackup';
import { startClaudeSync } from './lib/claude';
import { pruneUnusedFoods } from './lib/db';
import { isDemo } from './lib/demo';
import { seedDemo } from './lib/demoData';
import { startFriendSync } from './lib/friends';
import { initKeyboardAvoidance } from './lib/keyboard';
import { initRouter } from './lib/router';
import { applyTheme, watchSystemTheme } from './lib/theme';

import './styles.css';

applyTheme();
watchSystemTheme();
initRouter();
initKeyboardAvoidance();
registerSW({ immediate: true });

navigator.storage?.persisted?.().then((p) => !p && navigator.storage.persist?.());

setTimeout(() => pruneUnusedFoods().catch(() => {}), 5000);

void startFriendSync();
void startAutoBackup();
void startClaudeSync();

const ready = isDemo() ? seedDemo().catch(() => {}) : Promise.resolve();
void ready.then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
