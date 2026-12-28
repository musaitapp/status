import { present, HISTORY_DAYS } from './model.mjs';
import { about, ago, date, describe, headline, labels, length, names, percent, seconds, staleNote, time } from './text.mjs';

const source = 'https://raw.githubusercontent.com/musaitapp/status/state/state.json';
const SHOWN = 3;
// As many days as fit in readable bars.
const wide = matchMedia('(min-width: 40rem)');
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

const badge = (state, text = labels[state]) => make('span', { class: 'state', 'data-state': state }, sign(state), text);
const dayText = day => `${date(day.date + 'T12:00:00Z')}: ` + (day.state === 'none' ? 'ölçüm yok' : day.state === 'planned' ? 'planlı bakım'
  : `${percent(day.share)} çalışma`);

/** The last days as bars with their two ends named. */
const strip = days => [
  make('div', { class: 'strip', role: 'img', 'aria-label': `Son ${days.length} gün: ${sum(days)}` },
    ...days.map(day => make('i', { 'data-day': day.state, title: day.title }))),
  make('div', { class: 'scale', 'aria-hidden': 'true' }, make('span', { text: `${days.length} gün önce` }), make('span', { text: 'Bugün' })),
];
function sum(days) {
  const measured = days.filter(day => day.state !== 'none').length;
  const disrupted = days.filter(day => ['down', 'long'].includes(day.state)).length;
  if (!measured) return 'Henüz ölçüm yok';
  return (disrupted ? `${disrupted} günde aksama` : 'Aksama yok') + (measured < days.length ? ` · ${measured} gün ölçüldü` : '');
}
/** All services in one strip: each day shows its worst service. */
const severity = ['none', 'ok', 'planned', 'down', 'long'];
const together = rows => rows[0].days.map(({ date: day }, i) => {
  const state = severity[Math.max(...rows.map(row => severity.indexOf(row.days[i].state)))];
  const words = { none: 'ölçüm yok', ok: 'aksama yok', planned: 'planlı bakım', down: 'aksama', long: 'uzun aksama' };
  return { state, title: `${date(day + 'T12:00:00Z')}: ${words[state]}` };
});

const row = (key, summary, body) => make('details', { class: 'row', 'data-key': key },
  make('summary', {}, ...summary, svg('svg', { class: 'arrow', viewBox: '0 0 14 14', 'aria-hidden': 'true' }, svg('path', { d: 'M2 4.5l5 5 5-5' }))),
  make('div', { class: 'body' }, ...body));

function serviceRow({ service, state, quarter, days, median }, span) {
  const shown = days.slice(-span).map(day => ({ ...day, title: dayText(day) }));
  const disrupted = shown.filter(day => day.down).reverse();
  const fact = (name, value) => make('div', {}, make('dt', { text: name }), make('dd', { text: value }));
  return row(service, [make('span', { class: 'name', text: names[service] }), badge(state)], [
    make('p', { text: about[service] }),
    ...strip(shown),
    make('dl', {}, ...(quarter === null ? [] : [fact(`Çalışma oranı (${HISTORY_DAYS} gün)`, percent(quarter))]),
      ...(median === null ? [] : [fact('Yanıt süresi', seconds(median))])),
    ...(disrupted.length ? [make('p', { text: 'Aksama görülen günler' }), make('ul', { class: 'notes' },
      ...disrupted.slice(0, 5).map(day => make('li', { text: day.title })),
      ...(disrupted.length > 5 ? [make('li', { text: `ve ${disrupted.length - 5} gün daha` })] : []))] : []),
  ]);
}

const noteList = (notes = []) => notes.length ? [make('ul', { class: 'notes' },
  ...notes.map(note => make('li', {}, make('time', { datetime: note.at, text: time(note.at) }), ` ${note.text}`)))] : [];
const listed = item => item.services.map(service => names[service]).join(', ');

const openIncident = (item, stale) => make('article', { class: 'item' },
  make('div', { class: 'top' }, make('h2', { text: names[item.service] }), badge(item.state)),
  make('p', { text: describe(item) }),
  make('p', { class: 'when', text: `Başlangıç: ${time(item.from)}${stale ? ' · bitişi bilinmiyor' : ''}` }),
  ...noteList(item.notes));

function notice(item, now) {
  const planned = item.kind === 'maintenance';
  return make('article', { class: 'item' },
    make('div', { class: 'top' }, make('h2', { text: planned ? 'Planlı bakım' : 'Duyuru' }),
      ...(planned ? [badge('maintenance', Date.parse(item.from) <= now ? 'Sürüyor' : 'Yaklaşan')] : [])),
    make('p', { text: item.text }),
    ...(planned ? [make('p', { class: 'when', text: `${time(item.from)} – ${time(item.to)}` }), make('p', { class: 'when', text: listed(item) })] : []));
}

const pastRow = item => row(`${item.service ?? 'maintenance'}/${item.from}`, [make('span', {},
  make('span', { class: 'name', text: item.service ? `${names[item.service]}: ${labels[item.state].toLocaleLowerCase('tr')}` : 'Planlı bakım' }),
  make('div', { class: 'when', text: `${time(item.from)} · ${length(Date.parse(item.to) - Date.parse(item.from))}` }))],
item.service ? [make('p', { text: describe(item) }), ...noteList(item.notes)] : [make('p', { text: item.text }), make('p', { text: listed(item) })]);

let state, shown;
function render() {
  const now = Date.now();
  const view = present(state, now);
  const mark = view?.stale || !view ? 'unknown' : view.summary;
  say('headline', headline(view));
  if (el('mark').dataset.state !== mark) {
    el('mark').dataset.state = mark;
    el('mark').replaceChildren(sign(mark));
  }
  say('time', !view ? 'Bir dakika içinde tekrar denenecek.'
    : `Son kontrol ${ago(now - Date.parse(view.checkedAt))}${view.stale ? ` (${time(view.checkedAt)}). ${staleNote}` : ''}`);
  document.querySelector('main').setAttribute('aria-busy', 'false');
  el('unread').hidden = Boolean(view);
  for (const id of ['services', 'history']) el(id).hidden = !view;
  if (!view) return;
  // Everything below depends on the state, on whether it is still current and on the width: it is not rebuilt every minute.
  const span = wide.matches ? HISTORY_DAYS : 30;
  const key = [span, view.checkedAt, view.stale, view.summary, view.current.map(item => item.id + (Date.parse(item.from) <= now)), state.incidents.flatMap(item => item.notes ?? []).length].join();
  if (key === shown) return;
  shown = key;
  // What was open stays open, and the keyboard stays where it was.
  const open = new Set([...document.querySelectorAll('details[data-key][open]')].map(node => node.dataset.key));
  const focused = document.activeElement?.closest('details[data-key]')?.dataset.key;

  const running = item => item.kind === 'maintenance' && Date.parse(item.from) <= now;
  const current = [
    ...view.incidents.filter(item => !item.to).map(item => openIncident(item, view.stale)),
    ...view.current.sort((a, b) => running(b) - running(a)).map(item => notice(item, now)),
  ];
  el('current').hidden = !current.length;
  el('current').replaceChildren(...current);
  el('services').replaceChildren(...view.rows.map(item => serviceRow(item, span)));
  const days = together(view.rows).slice(-span);
  el('total').textContent = sum(days);
  el('days').replaceChildren(...strip(days));
  const past = [...view.incidents.filter(item => item.to), ...view.maintenance].sort((a, b) => a.from < b.from ? 1 : -1).map(pastRow);
  el('past').replaceChildren(...(past.length ? past.slice(0, SHOWN) : [make('p', { class: 'none', text: 'Geçmiş olay yok.' })]),
    ...(past.length > SHOWN ? [row('older', [make('span', { class: 'name', text: `Daha eski olaylar (${past.length - SHOWN})` })], past.slice(SHOWN))] : []));

  for (const node of document.querySelectorAll('details[data-key]')) {
    node.open = open.has(node.dataset.key);
    if (node.dataset.key === focused) node.firstChild.focus({ preventScroll: true });
  }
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

say('headline', 'Durum kontrol ediliyor');
setInterval(refresh, 60_000);
wide.addEventListener('change', () => state && render());
document.addEventListener('visibilitychange', refresh);
void refresh();
