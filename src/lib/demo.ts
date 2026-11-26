// Demo mode runs on its own database with sharing and backup turned off. Entering and
// leaving it reloads the page, because the database is chosen once at start-up.

const FLAG = 'matlogg.demo';
export const DEMO_DB = 'matlogg-demo';

const demo = (() => {
  try {
    return globalThis.localStorage?.getItem(FLAG) === '1';
  } catch {
    return false;
  }
})();

export function isDemo(): boolean {
  return demo;
}

function restart() {
  location.hash = '#/';
  location.reload();
}

export function enterDemo() {
  try {
    localStorage.setItem(FLAG, '1');
    // The selected person belongs to the real data, so clear it.
    sessionStorage.removeItem('matlogg.person');
  } catch {
    return; // without storage there is no way to remember the mode across the reload
  }
  restart();
}

export async function exitDemo(drop: () => Promise<void>) {
  try {
    localStorage.removeItem(FLAG);
    sessionStorage.removeItem('matlogg.person');
  } catch {}
  await drop().catch(() => {});
  restart();
}
