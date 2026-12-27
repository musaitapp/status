import { ask, assess, confident, redirectsTo } from './evidence.mjs';

// The whole allowlist: public addresses only, GET only.
const app = 'https://musait.app';
const mcp = 'https://mcp.musait.app';
// Asked only when a probe failed: if neither answers, the observer itself is offline and nothing is concluded.
export const controls = ['https://example.com/', 'https://www.gstatic.com/generate_204'];

const refused = response => response.status >= 500 ? ['server'] : ['invalid'];
const page = async response => response.status !== 200 ? refused(response)
  : [(await response.text()).includes('müsait') ? 'none' : 'invalid'];
const json = accept => async response => response.status !== 200 ? refused(response)
  : [accept(await response.json()) ? 'none' : 'invalid'];
const production = (body, service) => body.service === service && body.target === 'prod';

/** The app answers 503 with this body when it runs but cannot reach its database. */
async function appHealth(response) {
  if (response.status === 503 && response.headers.get('content-type')?.includes('application/json')) {
    const body = await response.json();
    return [production(body, 'musait-app') && body.status === 'degraded' ? 'data' : 'server'];
  }
  return json(body => production(body, 'musait-app') && body.status === 'ok')(response);
}

export const checks = {
  web: [[app + '/', page], [app + '/api/health', appHealth]],
  login: [
    [app + '/login', page],
    [app + '/profil', async response => response.status >= 500 ? ['server']
      : [redirectsTo(response, app + '/profil', '/login') ? 'none' : 'invalid']],
  ],
  ai: [
    [mcp + '/health', json(body => production(body, 'musait-mcp') && body.ok === true)],
    [mcp + '/.well-known/oauth-protected-resource',
      json(body => body.resource === mcp + '/mcp' && body.authorization_servers?.includes(app) === true)],
  ],
};

const options = { timeoutMs: 10_000, headers: { 'user-agent': 'musait-status' } };

/** One round: a verdict per component, and the failed probes for the run's log. */
export async function observe(fetch) {
  const rows = await Promise.all(Object.entries(checks).flatMap(([service, probes]) => probes.map(async ([url, read]) => {
    const [failure] = await ask(fetch, url, read, options);
    return { service, url, failure, confidence: confident(failure) ? 'high' : 'low' };
  })));
  const failed = rows.filter(row => row.failure !== 'none');
  const online = !failed.length || (await Promise.all(controls.map(url =>
    ask(fetch, url, response => [response.ok ? 'none' : 'invalid'], options)))).some(([failure]) => failure === 'none');
  return {
    verdicts: Object.fromEntries(Object.keys(checks).map(service =>
      [service, assess(rows.filter(row => row.service === service).map(row => ({ ...row, control: online })))])),
    failed: failed.map(({ url, failure }) => ({ url, failure })),
    online,
  };
}
