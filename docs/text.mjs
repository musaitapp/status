// The words of the page, the feed and the plain text page.
import { DAY_MS } from './model.mjs';

export const names = {
  web: 'Site ve randevu sayfaları',
  login: 'Giriş',
  messages: 'Mesajlar ve asistan',
  panel: 'İşletme paneli',
  ai: 'Yapay zekâ bağlantıları',
};
export const about = {
  web: 'Sayfaların açılması ve randevu bilgilerinin okunması',
  login: 'Giriş sayfası, giriş yöntemleri ve mesajla giriş',
  messages: 'Hatırlatmalar, bildirimler ve asistan yanıtları',
  panel: 'Panelin adresi ve randevu verisi',
  ai: 'ChatGPT ve Claude gibi asistanlar için bağlantı (MCP)',
};
export const labels = {
  ok: 'Çalışıyor', slow: 'Yavaş', partial: 'Kısmi aksama', outage: 'Kesinti', maintenance: 'Planlı bakım', unknown: 'Doğrulanamıyor',
};
const happened = {
  web: { partial: 'Sayfaların bir bölümü açılmadı.', outage: 'Site ve randevu sayfaları çalışmadı. Online randevu alınamadı.' },
  login: { partial: 'Giriş yöntemlerinin bir bölümü çalışmadı.', outage: 'Giriş yapılamadı.' },
  messages: {
    partial: 'Mesajların, hatırlatmaların veya asistan yanıtlarının bir bölümü aksadı.',
    outage: 'Mesajlar, hatırlatmalar ve asistan yanıtları gönderilemedi.',
  },
  panel: { partial: 'İşletme panelinin bir bölümü çalışmadı.', outage: 'İşletme paneli çalışmadı.' },
  ai: { partial: 'Yapay zekâ bağlantılarının bir bölümü çalışmadı.', outage: 'Yapay zekâ asistanları müsait hesabına bağlanamadı.' },
};
export const describe = incident => happened[incident.service][incident.state];
export const independent = 'Kontroller GitHub üzerinde, müsait\'in kendi sunucularının dışında yapılır.';

const format = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' });
// One unbroken piece on narrow screens.
export const time = value => format.format(new Date(value)).replaceAll(' ', '\u00a0');
export const date = value => dateFormat.format(new Date(value));
export const percent = value => value === null ? 'ölçüm yok' : '%' + value.toLocaleString('tr-TR');
export const seconds = ms => (ms / 1000).toLocaleString('tr-TR', { maximumFractionDigits: ms < 100 ? 2 : 1 }) + ' sn';

/** "2 gün 3 saat", "14 dakika". */
export function length(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor(minutes % 1440 / 60), minutes % 60];
  if (days) return `${days} gün${hours ? ` ${hours} saat` : ''}`;
  return hours ? `${hours} saat${rest ? ` ${rest} dakika` : ''}` : `${rest} dakika`;
}

export const ago = ms => ms < 60_000 ? 'az önce' : length(Math.min(ms, 99 * DAY_MS)) + ' önce';

/** The overall state in one sentence. */
export function headline(view) {
  if (!view) return 'Durum bilgisi alınamadı';
  if (view.stale) return 'Bilgi güncel değil';
  if (view.summary === 'ok') return 'Tüm hizmetler çalışıyor';
  const rows = view.rows.filter(row => row.state === view.summary);
  const all = rows.length === view.rows.length;
  const one = rows.length === 1 ? names[rows[0].service] : null;
  switch (view.summary) {
    case 'outage': return one ? `${one}: kesinti var` : all ? 'Tüm hizmetlerde kesinti var' : 'Birden çok hizmette kesinti var';
    case 'partial': return one ? `${one}: kısmi aksama var` : 'Birden çok hizmette kısmi aksama var';
    case 'maintenance': return 'Planlı bakım sürüyor';
    case 'slow': return one ? `${one}: çalışıyor, yavaş yanıt veriyor` : 'Hizmetler çalışıyor, bazıları yavaş yanıt veriyor';
    default: return one ? `${one}: durum doğrulanamıyor` : all ? 'Durum doğrulanamıyor' : 'Bazı hizmetlerin durumu doğrulanamıyor';
  }
}
export const staleNote = 'O zamandan beri yeni kontrol sonucu gelmedi. Hizmetlerin şu anki durumu bu sayfadan bilinemiyor.';
