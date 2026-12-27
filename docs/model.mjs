export const services = ['web', 'login', 'messages', 'panel', 'ai'];
export const DAY_MS = 86_400_000;
export const HISTORY_DAYS = 90;
export const STALE_MS = 20 * 60_000;
// A check that works but takes longer than this is slow; two in a row are shown.
export const SLOW_MS = 4000;
const SLOW_CHECKS = 2;
// A day with more than a tenth of its checks failed is a day of a long disruption.
const LONG_SHARE = 0.1;
// A visitor's clock may run a little behind.
const CLOCK_SKEW_MS = 5 * 60_000;
const states = ['ok', 'partial', 'outage', 'unknown'];

export const instant = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString() === value;
// Istanbul is UTC+3 all year.
export const dayOf = ms => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);

/** Whether an announced maintenance of this component runs at `ms`. */
export const inMaintenance = (notices, service, ms) => (notices ?? []).some(notice => notice.kind === 'maintenance'
  && notice.services.includes(service) && Date.parse(notice.from) <= ms && ms < Date.parse(notice.to));

/** Share of the conclusive checks that passed, in percent, never rounded up to 100. */
const share = (ok, down) => ok + down ? Math.floor(ok / (ok + down) * 1000) / 10 : null;
const count = (list, match) => list.filter(match).length;
const median = list => list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : null;

const dayState = ({ ok, down, planned }) => down ? (down / (ok + down) > LONG_SHARE ? 'long' : 'down')
  : planned ? 'planned' : ok ? 'ok' : 'none';

/** What the page shows at `now`, or null when the state cannot be trusted at all. */
export function present(state, now) {
  if (state?.schema !== 1 || !instant(state.checkedAt) || !Number.isFinite(now) || Date.parse(state.checkedAt) > now + CLOCK_SKEW_MS
    || ![state.checks, state.days, state.incidents].every(Array.isArray)) return null;
  const stale = now - Date.parse(state.checkedAt) > STALE_MS;
  const notices = (Array.isArray(state.notices) ? state.notices : []).filter(notice => instant(notice?.from) && instant(notice.to)
    && Array.isArray(notice.services) && typeof notice.text === 'string');
  const recent = state.checks.filter(check => Date.parse(check.at) > now - DAY_MS);
  const byDate = new Map(state.days.map(day => [day.date, day]));
  const rows = services.map(service => {
    const stored = state.services?.[service];
    const results = recent.map(check => check[service]);
    const days = Array.from({ length: HISTORY_DAYS }, (_, i) => {
      const date = dayOf(now - (HISTORY_DAYS - 1 - i) * DAY_MS);
      const { ok = 0, down = 0, planned = 0, ms = 0, timed = 0 } = byDate.get(date)?.[service] ?? {};
      return { date, ok, down, planned, ms, timed, share: share(ok, down), state: dayState({ ok, down, planned }) };
    });
    const total = (key, list = days) => list.reduce((sum, day) => sum + day[key], 0);
    const shown = stale || !states.includes(stored?.state) ? 'unknown'
      : ['partial', 'outage'].includes(stored.state) && inMaintenance(notices, service, now) ? 'maintenance'
      : stored.state === 'ok' && stored.slowChecks >= SLOW_CHECKS ? 'slow' : stored.state;
    const times = recent.filter(check => Number.isFinite(check.ms?.[service])).map(check => ({ at: Date.parse(check.at), ms: check.ms[service] }));
    const month = days.slice(-30);
    return {
      service,
      state: shown,
      day: share(count(results, value => value === 'ok'), count(results, value => value === 'outage' || value === 'partial')),
      quarter: share(total('ok'), total('down')),
      measured: count(days, day => day.ok + day.down > 0),
      days,
      times,
      median: median(times.map(item => item.ms)),
      average: total('timed', month) ? Math.round(total('ms', month) / total('timed', month)) : null,
    };
  });
  const has = value => rows.some(row => row.state === value);
  const summary = stale ? 'stale' : has('outage') ? 'outage' : has('partial') ? 'partial'
    : has('unknown') ? 'unknown' : has('maintenance') ? 'maintenance' : has('slow') ? 'slow' : 'ok';
  const incidents = state.incidents.filter(incident => services.includes(incident?.service)
    && ['partial', 'outage'].includes(incident.state) && instant(incident.from) && (incident.to === null || instant(incident.to)));
  return {
    checkedAt: state.checkedAt, stale, summary, rows, incidents,
    since: state.days.map(day => day.date).sort()[0] ?? null,
    current: notices.filter(notice => Date.parse(notice.to) > now),
    maintenance: notices.filter(notice => notice.kind === 'maintenance' && Date.parse(notice.to) <= now),
  };
}
