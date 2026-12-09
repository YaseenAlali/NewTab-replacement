// controlSite on the NAS, reached through this page's own server (/nas → http://192.168.1.2:8080), so no
// CORS is involved. Every call here is user-triggered: nothing fetches on a timer.
const NAS = '/nas';
const TIMEOUT_MS = 8000;

export const NAS_SERVICES = [
  { key: 'jellyfin', label: 'Jellyfin' },
  { key: 'sonarr', label: 'Sonarr' },
  { key: 'qbittorrent', label: 'qBittorrent' },
];

export const isNasService = (s) => NAS_SERVICES.some(({ key }) => key === s);

const call = async (path, method = 'GET', timeoutMs = TIMEOUT_MS) => {
  let res;
  try {
    res = await fetch(NAS + path, { method, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'NAS did not answer in time' : 'NAS unreachable');
  }
  const body = await res.json().catch(() => null);
  // 502 = the local server couldn't reach controlSite.
  if (res.status === 502) throw new Error('NAS unreachable');
  if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
  return body;
};

// -> true | false
export const getServiceActive = async (service) => (await call(`/api/service/${service}/status`)).active;

// Starting a package can take a while; the response is the state after controlSite's re-check.
export const setServiceActive = async (service, start) =>
  (await call(`/api/service/${service}/${start ? 'start' : 'stop'}`, 'POST', 60000)).active;

// -> { services: {jellyfin: bool|null, ...}, stats: {...}|null, disk: {...}|null }
export const getNasSummary = async () => {
  const settle = (p) => p.then((v) => v, () => null);
  const [stats, disk, ...states] = await Promise.all([
    settle(call('/api/system/stats')),
    settle(call('/api/system/disk')),
    ...NAS_SERVICES.map(({ key }) => settle(getServiceActive(key))),
  ]);
  if (!stats && !disk && states.every((s) => s === null)) throw new Error('NAS unreachable');
  const services = Object.fromEntries(NAS_SERVICES.map(({ key }, i) => [key, states[i]]));
  return { services, stats, disk };
};

export const queueAnime = (title) => call(`/api/curator/queue?q=${encodeURIComponent(title)}`, 'POST', 30000);

export const getPending = () => call('/api/curator/pending', 'GET', 30000);

// Saved by the daily Sonarr run; Sonarr itself doesn't need to be up. -> { calendar|null, calendarError, pending|null }
export const getTonight = async () => {
  const [cal, pending] = await Promise.allSettled([
    call('/api/sonarr/calendar').then((c) => {
      if (!c || !Array.isArray(c.episodes)) throw new Error('controlSite on the NAS is too old (deploy it)');
      return c;
    }),
    getPending(),
  ]);
  if (cal.status === 'rejected' && pending.status === 'rejected') throw cal.reason;
  return {
    calendar: cal.status === 'fulfilled' ? cal.value : null,
    calendarError: cal.status === 'rejected' ? cal.reason.message : null,
    pending: pending.status === 'fulfilled' ? pending.value : null,
  };
};
