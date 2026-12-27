export const services = ['web', 'login', 'ai'];
export const DAY_MS = 86_400_000;
export const HISTORY_DAYS = 90;
export const STALE_MS = 20 * 60_000;
// A visitor's clock may run a little behind.
const CLOCK_SKEW_MS = 5 * 60_000;
const states = ['ok', 'partial', 'outage', 'unknown'];

export const instant = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString() === value;
// Istanbul is UTC+3 all year.
export const dayOf = ms => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);

/** Share of the conclusive checks that passed, in percent, never rounded up to 100. */
const share = (ok, down) => ok + down ? Math.floor(ok / (ok + down) * 1000) / 10 : null;
const count = (list, match) => list.filter(match).length;

/** What the page shows at `now`, or null when the state cannot be trusted at all. */
export function present(state, now) {
  if (state?.schema !== 1 || !instant(state.checkedAt) || !Number.isFinite(now) || Date.parse(state.checkedAt) > now + CLOCK_SKEW_MS
    || ![state.checks, state.days, state.incidents].every(Array.isArray)) return null;
  const stale = now - Date.parse(state.checkedAt) > STALE_MS;
  const rows = services.map(service => {
    const stored = state.services?.[service]?.state;
    const recent = state.checks.filter(check => Date.parse(check.at) > now - DAY_MS).map(check => check[service]);
    const byDate = new Map(state.days.map(day => [day.date, day[service]]));
    const days = Array.from({ length: HISTORY_DAYS }, (_, i) => {
      const { ok = 0, down = 0 } = byDate.get(dayOf(now - (HISTORY_DAYS - 1 - i) * DAY_MS)) ?? {};
      return { ok, down, state: down ? 'down' : ok ? 'ok' : 'none' };
    });
    const total = key => days.reduce((sum, day) => sum + day[key], 0);
    return {
      service,
      state: stale || !states.includes(stored) ? 'unknown' : stored,
      day: share(count(recent, value => value === 'ok'), count(recent, value => value === 'outage' || value === 'partial')),
      quarter: share(total('ok'), total('down')),
      days,
    };
  });
  const has = value => rows.some(row => row.state === value);
  const summary = stale ? 'stale' : rows[0].state === 'outage' ? 'outage'
    : has('outage') || has('partial') ? 'partial' : has('unknown') ? 'unknown' : 'ok';
  const incidents = state.incidents.filter(incident => services.includes(incident?.service)
    && ['partial', 'outage'].includes(incident.state) && instant(incident.from) && (incident.to === null || instant(incident.to))).slice(0, 5);
  return { checkedAt: state.checkedAt, stale, summary, rows, incidents };
}
