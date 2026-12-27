import { present } from './model.mjs';

const source = 'https://raw.githubusercontent.com/musaitapp/status/state/state.json';
const names = { web: 'Site ve randevu', login: 'Giriş ve paneller', ai: 'Yapay zekâ bağlantısı (MCP)' };
const labels = { ok: '✓ Çalışıyor', partial: '◐ Kısmi aksama', outage: '× Kesinti', unknown: '? Doğrulanamıyor' };
const headlines = { ...labels, ok: '✓ İzlenen hizmetler çalışıyor', unknown: '? Durum doğrulanamıyor', stale: '? Bilgi güncel değil' };
const format = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const time = value => format.format(new Date(value));
const percent = value => value === null ? 'ölçüm yok' : '%' + value.toLocaleString('tr-TR');
const el = id => document.getElementById(id);
const make = (tag, text = '', data = {}) => {
  const node = document.createElement(tag);
  node.textContent = text;
  Object.assign(node.dataset, data);
  return node;
};

function serviceRow({ service, state, day, quarter, days }) {
  const row = make('div');
  row.className = 'row';
  const strip = make('div');
  strip.className = 'strip';
  strip.setAttribute('role', 'img');
  const measured = days.filter(item => item.state !== 'none').length;
  strip.setAttribute('aria-label', `Son 90 gün: ${measured} gün ölçüldü, ${days.filter(item => item.state === 'down').length} günde aksama görüldü.`);
  strip.append(...days.map(item => make('i', '', { day: item.state })));
  const share = make('div', `Son 24 saat: ${percent(day)} · Son 90 gün: ${percent(quarter)}`);
  share.className = 'share';
  row.append(make('span', names[service]), make('b', labels[state], { state }), strip, share);
  return row;
}

let state;
function render() {
  const view = present(state, Date.now());
  el('headline').textContent = headlines[view?.summary ?? 'unknown'];
  el('time').textContent = !view ? 'Güncel durum bilgisi alınamadı.'
    : `Son kontrol: ${time(view.checkedAt)} (İstanbul).` + (view.stale ? ' Yeni kontrol sonucu bekleniyor.' : '');
  el('rows').replaceChildren(...(view?.rows ?? []).map(serviceRow));
  el('legend').hidden = el('history').hidden = !view;
  el('recent').replaceChildren(...(view?.incidents ?? []).map(({ service, state: worst, from, to }) =>
    make('div', `${time(from)} – ${to ? time(to) : view.stale ? 'bilinmiyor' : 'sürüyor'} · ${names[service]} · ${labels[worst].replace(' ', '\u00a0')}`)));
  if (!el('recent').childElementCount) el('recent').textContent = 'Kayıtlı olay yok.';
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
