// How one GET is read and how the results of one component's probes become one verdict.
const credible = new Set(['none', 'server', 'transport', 'timeout', 'data']);
export const confident = failure => credible.has(failure);

/** One GET without credentials or redirects. `read(response)` answers [failure, ...details]; 'none' is a pass. */
export async function ask(fetch, url, read, { timeoutMs = 3000, headers } = {}) {
  try {
    const response = await fetch(url, {
      method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store', headers, signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 429) return ['rate_limited'];
    if ([401, 403, 407, 451].includes(response.status)) return ['blocked'];
    return await read(response);
  } catch (error) {
    if (error instanceof SyntaxError) return ['invalid'];
    if (['AbortError', 'TimeoutError'].includes(error.name)) return ['timeout'];
    if (['ENOTFOUND', 'EAI_AGAIN'].includes(error.cause?.code)) return ['dns'];
    return ['transport'];
  }
}

export const redirectsTo = (response, url, path) => {
  if (![302, 303, 307, 308].includes(response.status)) return false;
  const location = new URL(response.headers.get('location') ?? '', url);
  return location.origin === new URL(url).origin && location.pathname === path;
};

/** A blocked, malformed or uncontrolled answer proves nothing: the component is unknown, not down. */
export function assess(rows) {
  if (rows.some(row => !row?.control || row.confidence !== 'high')) return 'unknown';
  if (rows.every(row => row.failure === 'none')) return 'ok';
  if (rows.some(row => row.failure === 'data') || rows.every(row => ['server', 'transport', 'timeout'].includes(row.failure))) return 'outage';
  return 'partial';
}
