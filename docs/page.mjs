import { present, DAY_MS, STALE_MS } from './model.mjs';
import { about, ago, date, describe, headline, labels, length, names, percent, seconds, staleNote, time } from './text.mjs';

const source = 'https://raw.githubusercontent.com/musaitapp/status/state/state.json';
const SHOWN = 5;
const el = id => document.getElementById(id);
/** An element with text, attributes and children. Text is never read as HTML. */
const make = (tag, { text, ...attributes } = {}, ...children) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};
const svg = (tag, attributes, ...children) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};
const signs = {
  ok: 'M6.5 12.5l3.7 3.7 7.3-8', slow: 'M12 7v5.2l3.2 2', partial: 'M12 6.5v6.8M12 17v.1', outage: 'M8 8l8 8M16 8l-8 8',
  maintenance: 'M9.5 8v8M14.5 8v8', unknown: 'M9.2 9.6a2.9 2.9 0 1 1 4.3 2.5c-1 .6-1.5 1-1.5 2M12 17.4v.1',
};
const sign = state => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: signs[state] }));
/** Text that has not changed is left alone, so a screen reader hears only news. */
const say = (id, text) => { if (el(id).textContent !== text) el(id).textContent = text; };

const dayText = day => `${date(day.date + 'T12:00:00Z')}: ` + (day.state === 'none' ? 'ölçüm yok' : day.state === 'planned' ? 'planlı bakım'
  : `${percent(day.share)} çalışma, ${day.ok + day.down} kontrolün ${day.down} tanesi başarısız`);

/** The response times of the last 24 hours. A gap in the measurement is a gap in the line. */
function trend(times, now) {
  const top = Math.max(1000, ...times.map(item => item.ms));
  const x = at => ((at - (now - DAY_MS)) / DAY_MS * 240).toFixed(1);
  const y = ms => (30 - ms / top * 27).toFixed(1);
  const lines = [];
  times.forEach((item, i) => {
    const joined = i && item.at - times[i - 1].at <= STALE_MS;
    if (!joined) lines.push([]);
    lines.at(-1).push(`${x(item.at)},${y(item.ms)}`);
  });
  return svg('svg', { class: 'trend', viewBox: '0 0 240 32', preserveAspectRatio: 'none', role: 'img',
    'aria-label': `Son 24 saatin yanıt süreleri: en kısa ${seconds(Math.min(...times.map(item => item.ms)))}, en uzun ${seconds(Math.max(...times.map(item => item.ms)))}.` },
  ...lines.map(points => svg('polyline', { points: (points.length > 1 ? points : [points[0], points[0]]).join(' ') })));
}

function serviceRow({ service, state, quarter, measured, days, times, median, average }, now) {
    const disrupted = days.filter(day => day.down).reverse();
  const strip = make('div', { class: 'strip', role: 'img',
    'aria-label': `Son 90 gün: ${measured} gün ölçüldü, ${disrupted.length} günde aksama görüldü.` },
  ...days.map(day => make('i', { 'data-day': day.state, title: dayText(day) })));
  const node = make('article', { 'aria-labelledby': `name-${service}` },
    make('div', { class: 'top' },
      make('div', {}, make('h3', { id: `name-${service}`, text: names[service] }), make('p', { text: about[service] })),
      make('span', { class: 'state', 'data-state': state }, sign(state), labels[state])),
    strip,
    make('div', { class: 'scale' }, make('span', { text: '90 gün önce' }),
      make('b', { text: quarter === null ? 'Henüz ölçüm yok' : `${percent(quarter)} çalışma${measured < days.length ? ` · ${measured} gün ölçüldü` : ''}` }),
      make('span', { text: 'Bugün' })));
  if (times.length) {
    node.append(make('div', { class: 'speed' },
      make('span', { text: 'Yanıt süresi, son 24 saat' }), trend(times, now),
      make('span', { class: 'value', text: seconds(median) }),
      ...(average ? [make('span', { class: 'compare', text: `30 günün ortalaması ${seconds(average)}` })] : [])));
  }
  if (disrupted.length) {
    node.append(make('details', { 'data-key': service }, make('summary', { text: `Aksama görülen günler (${disrupted.length})` }),
      make('ul', {}, ...disrupted.map(day => make('li', { text: dayText(day) })))));
  }
  return node;
}

function event({ title, state, from, to, text, notes = [] }, stale) {
  const when = `${time(from)} – ${to ? time(to) : stale ? 'bitişi bilinmiyor' : 'sürüyor'}`;
  return make('article', { class: 'event' },
    make('h3', { text: title }),
    make('p', { class: 'when' }, make('span', { class: 'state', 'data-state': to ? 'done' : state, text: to ? 'Giderildi' : labels[state] }), ` ${when}`,
      ...(to ? [` · ${length(Date.parse(to) - Date.parse(from)).replaceAll(' ', '\u00a0')}`] : [])),
    make('p', { text }),
    ...(notes.length ? [make('ul', {}, ...notes.map(note => make('li', {}, make('time', { datetime: note.at, text: time(note.at) }), ` ${note.text}`)))] : []));
}

function notice(item, now) {
  const planned = item.kind === 'maintenance';
  const running = Date.parse(item.from) <= now;
  return make('article', { class: 'notice' },
    make('h2', { text: planned ? (running ? 'Planlı bakım sürüyor' : 'Planlı bakım') : 'Duyuru' }),
    ...(planned ? [make('p', { class: 'when', text: `${time(item.from)} – ${time(item.to)} · ${item.services.map(service => names[service]).join(', ')}` })] : []),
    make('p', { text: item.text }));
}

let state, shown;
function render() {
  const now = Date.now();
  const view = present(state, now);
  say('headline', headline(view));
  const mark = view?.stale || !view ? 'unknown' : view.summary;
  if (el('mark').dataset.state !== mark || !el('mark').firstChild) {
    el('mark').dataset.state = mark;
    el('mark').replaceChildren(sign(mark));
  }
  say('time', !view ? 'Bilgi alınamadı. Bir dakika içinde tekrar denenecek.'
    : `Son kontrol ${ago(now - Date.parse(view.checkedAt))} (${time(view.checkedAt)}).${view.stale ? ' ' + staleNote : ''}`);
  for (const id of ['services', 'history']) el(id).hidden = !view;
  // Everything below depends on the state and on whether it is still current: an open detail or the focus is not lost every minute.
  const key = view && [view.checkedAt, view.stale, view.summary, view.current.map(item => item.id + (Date.parse(item.from) <= now)), state.incidents.flatMap(item => item.notes ?? []).length].join();
  if (!view || key === shown) return;
  shown = key;
  el('notices').hidden = !view.current.length;
  el('notices').replaceChildren(...view.current.map(item => notice(item, now)));
  const open = new Set([...document.querySelectorAll('details[data-key][open]')].map(node => node.dataset.key));
  el('rows').replaceChildren(...view.rows.map(row => serviceRow(row, now)));
  for (const node of document.querySelectorAll('details[data-key]')) node.open = open.has(node.dataset.key);
  const events = [
    ...view.incidents.map(item => ({ ...item, title: `${names[item.service]}: ${labels[item.state].toLocaleLowerCase('tr')}`, text: describe(item) })),
    ...view.maintenance.map(item => ({ ...item, title: `Planlı bakım: ${item.services.map(service => names[service]).join(', ')}` })),
  ].sort((a, b) => (!b.to - !a.to) || (a.from < b.from ? 1 : -1)).map(item => event(item, view.stale));
  const since = view.since ? ` Ölçüm ${date(view.since + 'T12:00:00Z')} tarihinde başladı.` : '';
  el('recent').replaceChildren(...(events.length ? events.slice(0, SHOWN) : [make('p', { class: 'none', text: 'Kayıtlı olay yok.' + since })]));
  el('older').hidden = events.length <= SHOWN;
  el('older-list').replaceChildren(...events.slice(SHOWN));
}

async function refresh() {
  if (document.hidden) return;
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(8000) });
    const next = response.ok ? await response.json() : null;
    // A cache may answer with an older copy than the one on screen.
    if (present(next, Date.now()) && !(state?.checkedAt > next.checkedAt)) state = next;
  } catch {
    // The state on screen stays and ages out by itself.
  }
  render();
}

setInterval(refresh, 60_000);
document.addEventListener('visibilitychange', refresh);
void refresh();
