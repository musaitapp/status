import { ask, assess, confident, redirectsTo } from './evidence.mjs';

// The whole allowlist: plain GETs of public addresses. Two addresses come from the repository's
// secrets, so that they are neither in this repository nor in its public logs.
const app = 'https://musait.app';
const mcp = 'https://mcp.musait.app';
// Asked only when a probe failed: if neither answers, the observer itself is offline and nothing is concluded.
export const controls = ['https://example.com/', 'https://www.gstatic.com/generate_204'];

const refused = response => response.status >= 500 ? ['server'] : ['invalid'];
const page = async response => response.status !== 200 ? refused(response)
  : [(await response.text()).includes('müsait') ? 'none' : 'invalid'];
const json = accept => async response => response.status !== 200 ? refused(response)
  : [accept(await response.json()) ? 'none' : 'invalid'];
const isJson = response => response.headers.get('content-type')?.includes('application/json');
const production = (body, service) => body.service === service && body.target === 'prod';

/** The app answers 503 with this body when it runs but cannot reach its database. */
async function appHealth(response) {
  if (response.status === 503 && isJson(response)) {
    const body = await response.json();
    return [production(body, 'musait-app') && body.status === 'degraded' ? 'data' : 'server'];
  }
  return json(body => production(body, 'musait-app') && body.status === 'ok')(response);
}

/** A business page that could not be read is still answered with 200 and says so. */
async function bookingPage(response) {
  if (response.status !== 200) return refused(response);
  const text = await response.text();
  return [text.includes('İşletme bilgileri yüklenemedi') ? 'server' : text.includes('müsait') ? 'none' : 'invalid'];
}

/** What the sign-in page itself asks: which methods work now. 503 means that nobody can sign in. */
async function signInMethods(response) {
  if (response.status === 503 && isJson(response)) return ['data'];
  if (response.status !== 200) return refused(response);
  const channels = Object.values((await response.json())?.data?.channels ?? {});
  if (!channels.length) return ['invalid'];
  return [channels.some(channel => channel.adminEnabled && !channel.available) ? 'server' : 'none'];
}

const worker = body => production(body, 'musait-worker') && body.ready !== undefined;

export const probes = ({ BOOKING_PAGE, WORKER_URL } = {}) => ({
  home: [app + '/', page],
  booking: [/^https:\/\/musait\.app\/b\/[\w-]+$/.test(BOOKING_PAGE) ? BOOKING_PAGE : null, bookingPage],
  app: [app + '/api/health', appHealth],
  signIn: [app + '/login', page],
  signInMethods: [app + '/api/auth/v3/outbound-otp/channels', signInMethods],
  // `started`: the message service runs. `ready`: sign-in by message, notifications and the assistant work too.
  started: [URL.canParse(WORKER_URL) ? new URL('/health', WORKER_URL).href : null, json(worker)],
  ready: [URL.canParse(WORKER_URL) ? new URL('/ready', WORKER_URL).href : null, json(body => worker(body) && body.ready === true)],
  panel: [app + '/isletme', async response => response.status >= 500 ? ['server']
    : [redirectsTo(response, app + '/isletme', '/login') ? 'none' : 'invalid']],
  mcp: [mcp + '/health', json(body => production(body, 'musait-mcp') && body.ok === true)],
  mcpMetadata: [mcp + '/.well-known/oauth-protected-resource',
    json(body => body.resource === mcp + '/mcp' && body.authorization_servers?.includes(app) === true)],
  mcpSignIn: [app + '/.well-known/oauth-authorization-server', json(body => body.issuer === app)],
});
export const needs = {
  web: ['home', 'booking', 'app'],
  login: ['signIn', 'signInMethods', 'ready'],
  messages: ['started', 'ready'],
  panel: ['panel', 'app'],
  ai: ['mcp', 'mcpMetadata', 'mcpSignIn'],
};

const options = { timeoutMs: 10_000, headers: { 'user-agent': 'musait-status' } };

export const reachable = async fetch => (await Promise.all(controls.map(url =>
  ask(fetch, url, response => [response.ok ? 'none' : 'invalid'], options)))).some(([failure]) => failure === 'none');

/** One round: a verdict and the slowest answer per component, and the failed probes for the run's log. */
export async function observe(fetch, env = {}, clock = () => performance.now()) {
  const results = Object.fromEntries(await Promise.all(Object.entries(probes(env)).map(async ([name, [url, read]]) => {
    if (!url) return [name, { failure: 'address_missing', ms: 0 }];
    const start = clock();
    const [failure] = await ask(fetch, url, read, options);
    return [name, { failure, ms: clock() - start }];
  })));
  const failed = Object.entries(results).filter(([, { failure }]) => failure !== 'none').map(([name, { failure }]) => ({ name, failure }));
  const online = !failed.length || await reachable(fetch);
  const verdicts = {}, ms = {};
  for (const [service, names] of Object.entries(needs)) {
    verdicts[service] = assess(names.map(name => {
      // While the controls answer, a name that does not resolve is our own failure: visitors see it too.
      const failure = results[name].failure === 'dns' ? 'transport' : results[name].failure;
      return { failure, confidence: confident(failure) ? 'high' : 'low', control: online };
    }));
    if (verdicts[service] === 'ok') ms[service] = Math.max(...names.map(name => results[name].ms));
  }
  return { verdicts, ms, failed, online };
}
