// node observer/note.mjs <directory>: a written note, a planned maintenance or an announcement, taken from the
// environment (KIND, TEXT, SERVICES, FROM, UNTIL, ID) and added to the directory's state.json.
import { pathToFileURL } from 'node:url';
import { DAY_MS, services } from '../docs/model.mjs';
import { readState, writeState } from './files.mjs';

/** An ISO instant with a zone, or "2026-12-29 03:00" in Istanbul's time. */
function moment(value, name) {
  const local = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(value);
  if (!local && !/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(value)) throw Error(`${name}: write it as "2026-12-29 03:00" (Istanbul).`);
  const ms = Date.parse(local ? value.replace(' ', 'T') + ':00+03:00' : value);
  if (!Number.isFinite(ms)) throw Error(`${name}: not a date.`);
  return ms;
}

export function annotate(state, { kind, text = '', services: chosen = '', from = '', until = '', id = '' }, now) {
  if (!state) throw Error('There is no state yet.');
  const at = new Date(now).toISOString();
  const notices = state.notices ?? [];
  if (kind === 'remove') {
    const next = {
      ...state,
      notices: notices.filter(notice => notice.id !== id),
      incidents: state.incidents.map(incident => incident.notes?.some(note => note.at === id)
        ? { ...incident, notes: incident.notes.filter(note => note.at !== id) } : incident),
    };
    if (JSON.stringify(next) === JSON.stringify({ ...state, notices })) throw Error('Nothing has this id.');
    return next;
  }
  const words = text.replace(/\s+/g, ' ').trim();
  if (words.length < 3 || words.length > 500) throw Error('text: 3 to 500 characters.');
  if (/@|(?:\d[ ()-]*){9,}/.test(words)) throw Error('text: it is public; no addresses or phone numbers.');
  const affected = chosen.split(',').map(item => item.trim()).filter(Boolean);
  if (affected.some(service => !services.includes(service))) throw Error(`services: ${services.join(', ')}`);
  if (kind === 'incident') {
    if (affected.length !== 1) throw Error('services: exactly one for a note on an incident.');
    // The list starts with the newest; an open incident comes before any other.
    const target = state.incidents.find(item => item.service === affected[0] && !item.to) ?? state.incidents.find(item => item.service === affected[0]);
    if (!target) throw Error('This component has no incident.');
    return { ...state, incidents: state.incidents.map(item => item === target ? { ...item, notes: [...item.notes ?? [], { at, text: words }] } : item) };
  }
  if (!['maintenance', 'notice'].includes(kind)) throw Error('kind: incident, maintenance, notice or remove.');
  if (kind === 'maintenance' && (!affected.length || !until)) throw Error('maintenance: services and until are needed.');
  // Never in the past: an outage that already happened cannot be declared planned.
  const start = Math.max(now, from ? moment(from, 'from') : now);
  const end = until ? moment(until, 'until') : start + DAY_MS;
  if (end <= start) throw Error('until: must be later than now and than from.');
  if (kind === 'maintenance' && end - start > DAY_MS) throw Error('maintenance: at most 24 hours.');
  return { ...state, notices: [...notices, { id: at, kind, services: affected, from: new Date(start).toISOString(), to: new Date(end).toISOString(), text: words }] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { KIND: kind, TEXT: text, SERVICES: chosen, FROM: from, UNTIL: until, ID: id } = process.env;
  const now = Date.now();
  await writeState(process.argv[2], annotate(await readState(process.argv[2]), { kind, text, services: chosen, from, until, id }, now));
  console.log(`Written. id: ${new Date(now).toISOString()}`);
}
