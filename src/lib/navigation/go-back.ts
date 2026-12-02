/**
 * In-app "Back" that never does nothing.
 *
 * router.back() is a no-op when the page was opened directly (a WhatsApp or
 * notification link, a new tab, the first screen of the mobile app), which made
 * Back buttons look broken. goBack() only steps back when this tab has moved
 * within DTPS; otherwise it opens the page's parent instead.
 */
const DEPTH_KEY = 'dtps:in-app-depth';
let depth = 0;
let lastPath: string | null = null;
let poppedSinceLastPath = false;

function readDepth() {
  try { return Math.max(0, Number(window.sessionStorage.getItem(DEPTH_KEY)) || 0); } catch { return depth; }
}
function writeDepth(value: number) {
  depth = Math.max(0, value);
  try { window.sessionStorage.setItem(DEPTH_KEY, String(depth)); } catch { /* private mode: keep it in memory */ }
}

/** Called by NavigationHistoryTracker on every route change. */
export function recordRouteChange(path: string) {
  if (typeof window === 'undefined') return;
  if (lastPath === null) {
    // First route of this page load: a reload keeps the tab's history, a fresh tab starts at 0.
    lastPath = path;
    writeDepth(readDepth());
    return;
  }
  if (path === lastPath) return;
  writeDepth(poppedSinceLastPath ? depth - 1 : depth + 1);
  poppedSinceLastPath = false;
  lastPath = path;
}

/** Browser back/forward moved through history rather than opening a new page. */
export function recordHistoryPop() {
  poppedSinceLastPath = true;
}

export function canGoBackInApp() {
  if (typeof window === 'undefined') return false;
  return readDepth() > 0 && window.history.length > 1;
}

export function goBack(router: { back: () => void; push: (href: string) => void }, fallback: string) {
  if (canGoBackInApp()) router.back();
  else router.push(fallback);
}

/** Test helper. */
export function resetNavigationHistory() {
  depth = 0;
  lastPath = null;
  poppedSinceLastPath = false;
  try { window.sessionStorage.removeItem(DEPTH_KEY); } catch { /* ignore */ }
}
