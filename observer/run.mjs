// node observer/run.mjs <directory>: one check of the public addresses, added to the directory's state.json.
import { pathToFileURL } from 'node:url';
import { observe } from './checks.mjs';
import { readState, writeState } from './files.mjs';
import { record, undecided } from './state.mjs';

const RECHECK_MS = 60_000;

/** A new failure is checked again after a minute, so an outage is published by the run that finds it. */
export async function run(previous, { fetch, env, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), log = console.log }) {
  const round = async state => {
    const at = new Date(now()).toISOString();
    const { verdicts, ms, failed, online } = await observe(fetch, env);
    log(at, JSON.stringify(verdicts), online ? '' : 'observer offline', ...failed.map(row => `${row.name}=${row.failure}`));
    return record(state, at, verdicts, ms);
  };
  const state = await round(previous);
  if (!undecided(state)) return state;
  await wait(RECHECK_MS);
  return round(state);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.argv[2];
  if (!directory) throw Error('Usage: node observer/run.mjs <directory>');
  await writeState(directory, await run(await readState(directory), { fetch, env: process.env }));
}
