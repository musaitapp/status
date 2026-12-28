// The three files of the `state` branch: the state, its feed and its plain text page.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { present } from '../docs/model.mjs';
import { about, describe, headline, independent, labels, length, names, percent, time } from '../docs/text.mjs';
import { load } from './state.mjs';

const site = 'https://durum.musait.app/';
export const feedAddress = 'https://raw.githubusercontent.com/musaitapp/status/state/feed.xml';

export async function readState(directory) {
  const text = await readFile(join(directory, 'state.json'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const state = load(text);
  if (text && !state) console.log('The stored state cannot be read. A new history starts.');
  return state;
}

export async function writeState(directory, state) {
  await writeFile(join(directory, 'state.json'), JSON.stringify(state) + '\n');
  await writeFile(join(directory, 'feed.xml'), feed(state));
  await writeFile(join(directory, 'README.md'), plain(state));
}

const list = keys => keys.map(service => names[service]).join(', ');
const period = ({ from, to }) => to ? `${time(from)} - ${time(to)} (${length(Date.parse(to) - Date.parse(from))})` : `${time(from)}, sürüyor`;
const xml = value => value.replace(/[&<>"]/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]);
const markdown = value => value.replace(/[\\`*_{}[\]()<>#|~]/g, '\\$&');

/**
 * Atom: one entry per incident and per announcement. An entry changes when it ends or gets a note.
 * The ids keep the page's first address: with a new id a reader would show every old entry again.
 */
export function feed(state) {
  const entries = [
    ...state.incidents.map(incident => ({
      id: `incident/${incident.service}/${incident.from}`,
      title: `${names[incident.service]}: ${labels[incident.state].toLocaleLowerCase('tr')}${incident.to ? ' (giderildi)' : ''}`,
      published: incident.from,
      updated: [incident.from, incident.to, ...(incident.notes ?? []).map(note => note.at)].filter(Boolean).sort().at(-1),
      text: [describe(incident), period(incident), ...(incident.notes ?? []).map(note => `${time(note.at)}: ${note.text}`)].join('\n'),
    })),
    ...(state.notices ?? []).map(notice => ({
      id: `notice/${notice.id}`,
      title: notice.kind === 'maintenance' ? `Planlı bakım: ${list(notice.services)}` : 'Duyuru',
      published: notice.id, updated: notice.id,
      text: notice.kind === 'maintenance' ? `${notice.text}\n${period(notice)}` : notice.text,
    })),
  ].sort((a, b) => a.updated < b.updated ? 1 : -1);
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="tr">
  <id>tag:status.musait.app,2026:feed</id>
  <title>müsait hizmet durumu</title>
  <updated>${entries[0]?.updated ?? state.checkedAt}</updated>
  <author><name>müsait</name></author>
  <link rel="self" type="application/atom+xml" href="${feedAddress}"/>
  <link rel="alternate" type="text/html" href="${site}"/>
${entries.map(entry => `  <entry>
    <id>tag:status.musait.app,2026:${xml(entry.id)}</id>
    <title>${xml(entry.title)}</title>
    <published>${entry.published}</published>
    <updated>${entry.updated}</updated>
    <link rel="alternate" type="text/html" href="${site}"/>
    <content type="text">${xml(entry.text)}</content>
  </entry>
`).join('')}</feed>
`;
}

/** The same status as text. GitHub shows it at an address that does not need the DNS of musait.app. */
export function plain(state) {
  const view = present(state, Date.parse(state.checkedAt));
  const notes = item => (item.notes ?? []).map(note => `\n  - ${time(note.at)}: ${markdown(note.text)}`).join('');
  return `# müsait hizmet durumu

**${headline(view)}**

Son kontrol: ${time(state.checkedAt)} (İstanbul). Bu saat 20 dakikadan eskiyse bilgi güncel değildir.
${view.current.map(notice => `\n> ${notice.kind === 'maintenance' ? `Planlı bakım, ${list(notice.services)}, ${period(notice)}: ` : ''}${markdown(notice.text)}\n`).join('')}
| Hizmet | Durum | Son 90 gün |
|---|---|---|
${view.rows.map(row => `| **${names[row.service]}**<br>${about[row.service]} | ${labels[row.state]} | ${percent(row.quarter)}${row.measured ? ` (${row.measured} gün ölçüldü)` : ''} |`).join('\n')}

## Olaylar

${view.incidents.slice(0, 10).map(incident => `- **${names[incident.service]}**, ${period(incident)}: ${describe(incident)}${notes(incident)}`).join('\n') || 'Son 90 günde kayıtlı olay yok.'}

${independent} Bu sayfa, <${site}> adresi açılmadığında da GitHub üzerinden okunabilir.
`;
}
