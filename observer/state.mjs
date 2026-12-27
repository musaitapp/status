import { services, instant, dayOf, inMaintenance, DAY_MS, HISTORY_DAYS, SLOW_MS, STALE_MS } from '../docs/model.mjs';

export const MAX_CHECKS = 600;
export const MAX_INCIDENTS = 50;
const FAILURES_TO_CONFIRM = 2;
const failing = verdict => verdict === 'partial' || verdict === 'outage';

/** The stored state, or null when there is none that can be continued. */
export function load(text) {
  try {
    const state = JSON.parse(text);
    return state.schema === 1 && instant(state.checkedAt) && state.services && typeof state.services === 'object'
      && [state.checks, state.days, state.incidents].every(Array.isArray) ? state : null;
  } catch {
    return null;
  }
}

/** Whether a component has failed exactly once: a second check decides. */
export const undecided = state => services.some(service => state.services[service].failures === 1);

/** Adds one round. A failure is published as unknown until the next check confirms it. `ms`: response time per component. */
export function record(previous, checkedAt, verdicts, ms = {}) {
  if (!instant(checkedAt) || (previous && previous.checkedAt >= checkedAt)) throw Error('Out of order');
  const now = Date.parse(checkedAt);
  const current = {};
  let incidents = previous?.incidents ?? [];
  const notices = (previous?.notices ?? []).filter(notice => Date.parse(notice.to) > now - HISTORY_DAYS * DAY_MS);
  // After a pause of the checks a single old failure no longer counts as "in a row".
  const paused = previous && now - Date.parse(previous.checkedAt) > STALE_MS;
  for (const service of services) {
    const verdict = verdicts[service];
    const stored = previous?.services[service];
    const before = !stored || (paused && stored.failures < FAILURES_TO_CONFIRM) ? { failures: 0, failingSince: null } : stored;
    const open = incidents.find(incident => incident.service === service && !incident.to);
    if (verdict === 'ok') {
      const slowChecks = ms[service] > SLOW_MS ? (stored?.slowChecks ?? 0) + 1 : 0;
      current[service] = { state: 'ok', failures: 0, failingSince: null, ...(slowChecks && { slowChecks }) };
      incidents = incidents.map(incident => incident === open ? { ...incident, to: checkedAt } : incident);
    } else if (failing(verdict)) {
      const planned = inMaintenance(notices, service, now);
      const failures = before.failures + 1;
      // A failure that outlives its maintenance is an incident from the first check after it.
      const failingSince = planned ? null : before.failingSince ?? checkedAt;
      const confirmed = failures >= FAILURES_TO_CONFIRM;
      current[service] = { state: confirmed ? verdict : 'unknown', failures, failingSince };
      if (confirmed && !open && !planned) incidents = [{ service, state: verdict, from: failingSince, to: null }, ...incidents];
      else if (confirmed && open && verdict === 'outage') {
        incidents = incidents.map(incident => incident === open ? { ...incident, state: verdict } : incident);
      }
    } else {
      // No evidence either way: neither a recovery nor another failure.
      current[service] = { state: 'unknown', failures: before.failures, failingSince: before.failingSince };
    }
  }

  const today = dayOf(now);
  const oldest = dayOf(now - (HISTORY_DAYS - 1) * DAY_MS);
  const days = (previous?.days ?? []).filter(day => day.date >= oldest && day.date !== today);
  const day = structuredClone(previous?.days.find(item => item.date === today) ?? { date: today });
  const times = {};
  for (const service of services) {
    const total = day[service] ??= { ok: 0, down: 0 };
    if (current[service].state === 'ok') {
      total.ok++;
      if (Number.isFinite(ms[service])) {
        times[service] = Math.round(ms[service]);
        total.ms = (total.ms ?? 0) + times[service];
        total.timed = (total.timed ?? 0) + 1;
      }
    } else if (failing(current[service].state)) {
      if (inMaintenance(notices, service, now)) total.planned = (total.planned ?? 0) + 1;
      else total.down++;
    }
  }
  return {
    schema: 1,
    checkedAt,
    services: current,
    checks: [
      ...(previous?.checks ?? []).filter(check => Date.parse(check.at) > now - DAY_MS),
      { at: checkedAt, ...Object.fromEntries(services.map(service => [service, current[service].state])), ...(Object.keys(times).length && { ms: times }) },
    ].slice(-MAX_CHECKS),
    days: [...days, day],
    incidents: incidents.filter(incident => !incident.to || dayOf(Date.parse(incident.to)) >= oldest).slice(0, MAX_INCIDENTS),
    notices,
  };
}
