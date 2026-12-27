import { services, instant, dayOf, DAY_MS, HISTORY_DAYS } from '../docs/model.mjs';

export const MAX_CHECKS = 600;
export const MAX_INCIDENTS = 20;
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

/** Adds one round. A failure is published as unknown until the next check confirms it. */
export function record(previous, checkedAt, verdicts) {
  if (!instant(checkedAt) || (previous && previous.checkedAt >= checkedAt)) throw Error('Out of order');
  const now = Date.parse(checkedAt);
  const current = {};
  let incidents = previous?.incidents ?? [];
  for (const service of services) {
    const verdict = verdicts[service];
    const before = previous?.services[service] ?? { failures: 0, failingSince: null };
    const open = incidents.find(incident => incident.service === service && !incident.to);
    if (verdict === 'ok') {
      current[service] = { state: 'ok', failures: 0, failingSince: null };
      incidents = incidents.map(incident => incident === open ? { ...incident, to: checkedAt } : incident);
    } else if (failing(verdict)) {
      const failures = before.failures + 1;
      const failingSince = before.failingSince ?? checkedAt;
      const confirmed = failures >= FAILURES_TO_CONFIRM;
      current[service] = { state: confirmed ? verdict : 'unknown', failures, failingSince };
      if (confirmed && !open) incidents = [{ service, state: verdict, from: failingSince, to: null }, ...incidents];
      else if (confirmed && verdict === 'outage') {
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
  for (const service of services) {
    day[service] ??= { ok: 0, down: 0 };
    if (current[service].state === 'ok') day[service].ok++;
    else if (failing(current[service].state)) day[service].down++;
  }
  return {
    schema: 1,
    checkedAt,
    services: current,
    checks: [
      ...(previous?.checks ?? []).filter(check => Date.parse(check.at) > now - DAY_MS),
      { at: checkedAt, ...Object.fromEntries(services.map(service => [service, current[service].state])) },
    ].slice(-MAX_CHECKS),
    days: [...days, day],
    incidents: incidents.filter(incident => !incident.to || dayOf(Date.parse(incident.to)) >= oldest).slice(0, MAX_INCIDENTS),
  };
}
