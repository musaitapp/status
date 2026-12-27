// node observer/run.mjs <state file>: one check of the public addresses, added to the state file.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { observe } from './checks.mjs';
import { load, record, undecided } from './state.mjs';

const RECHECK_MS = 60_000;

/** A new failure is checked again after a minute, so an outage is published by the run that finds it. */
export async function run(previous, { fetch, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), log = console.log }) {
  const round = async state => {
    const at = new Date(now()).toISOString();
    const { verdicts, failed, online } = await observe(fetch);
    log(at, JSON.stringify(verdicts), online ? '' : 'observer offline', ...failed.map(row => `${row.url}=${row.failure}`));
    return record(state, at, verdicts);
  };
  const state = await round(previous);
  if (!undecided(state)) return state;
  await wait(RECHECK_MS);
  return round(state);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) throw Error('Usage: node observer/run.mjs <state file>');
  const text = await readFile(file, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const previous = load(text);
  if (text && !previous) console.log('The stored state cannot be read. A new history starts.');
  await writeFile(file, JSON.stringify(await run(previous, { fetch })) + '\n');
}
