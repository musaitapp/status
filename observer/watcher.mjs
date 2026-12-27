// node observer/watcher.mjs: exits with 1 when müsait's own watcher (WATCH_URL) is silent. Nothing to do without WATCH_URL.
// Its GET /health answers JSON with `lastRunAt` (ISO time or milliseconds) and, optionally, `lastAlert.ok` (false: the
// last alert could not be delivered).
import { pathToFileURL } from 'node:url';
import { reachable } from './checks.mjs';

const SILENT_MS = 10 * 60_000;
const ATTEMPTS = 3;

/** null when the watcher works, or when this side is offline; otherwise the reason. */
export async function silence(address, { fetch, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  let reason;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (attempt > 1) await wait(30_000);
    try {
      const response = await fetch(address, { method: 'GET', redirect: 'manual', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10_000) });
      // It may answer an unhealthy state with an error status: the body decides.
      const body = await response.json();
      const last = typeof body.lastRunAt === 'number' ? body.lastRunAt : Date.parse(body.lastRunAt);
      reason = !Number.isFinite(last) ? 'no_last_run' : now() - last > SILENT_MS ? 'silent' : body.lastAlert?.ok === false ? 'alert_failed' : null;
    } catch {
      reason = 'unreachable';
    }
    if (!reason) return null;
  }
  return reason === 'unreachable' && !await reachable(fetch) ? null : reason;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.env.WATCH_URL) {
  const reason = await silence(process.env.WATCH_URL, { fetch });
  if (reason) {
    console.log(`::error::The watcher does not work: ${reason}`);
    process.exitCode = 1;
  }
}
