import { NAS_SERVICES, isNasService, getNasSummary, setServiceActive, queueAnime, getPending, getTonight } from './nasApi.js';

const HELP = [
  'nas status                 services, CPU/RAM, disk',
  'nas start|stop <service>   jellyfin | sonarr | qbittorrent (asks y/n)',
  'queue <anime title>        put a show first in the curator queue',
  'pending                    the curator queue, in add order',
  'tonight [all]              today/tomorrow episodes of shows you watch (all: every show) + next curator show',
  'clear                      clear this output',
];

const onOff = (v) => (v === null || v === undefined ? '?' : v ? 'running' : 'stopped');

export const summaryLines = ({ services, stats, disk }) => [
  ...NAS_SERVICES.map(({ key, label }) => `${label.padEnd(12)} ${onOff(services[key])}`),
  stats ? `CPU ${stats.cpu}%   RAM ${stats.ram_used_mb}/${stats.ram_total_mb} MB (${stats.ram_percent}%)` : 'CPU/RAM      ?',
  disk ? `Disk ${disk.used_percent}% used, ${disk.formatted}` : 'Disk         ?',
];

const dayKey = (d) => d.toLocaleDateString('en-CA'); // local YYYY-MM-DD
export const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
export const savedAtText = (d) => d.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

// Calendar the last Sonarr run saved -> episodes grouped by local day: Today, Tomorrow, then the rest of the
// week (week only in the panel). By default only shows you watch (played in Jellyfin lately, or newly added);
// calendars saved before that flag existed have no `watching` field, so everything counts.
export const tonightModel = ({ calendar, calendarError, pending }, { all = false, week = false, now = new Date() } = {}) => {
  const m = { error: calendar ? null : calendarError, groups: [], hidden: 0, savedAt: null, pending };
  if (!calendar) return m;
  const day = (n) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const monitored = (calendar.episodes || []).filter((e) => e.monitored);
  const eps = monitored
    .filter((e) => all || e.watching !== false)
    .map((e) => ({ ...e, at: new Date(e.air) }))
    .sort((a, b) => a.at - b.at);
  m.hidden = monitored.length - eps.length;
  m.savedAt = new Date(calendar.saved_at);
  const today = day(0);
  const tomorrow = day(1);
  m.groups.push({ label: 'Today', eps: eps.filter((e) => dayKey(e.at) === today) });
  m.groups.push({ label: 'Tomorrow', eps: eps.filter((e) => dayKey(e.at) === tomorrow) });
  if (week) m.groups.push({ label: 'Later this week', eps: eps.filter((e) => dayKey(e.at) > tomorrow) });
  return m;
};

const pendingLine = (pending) =>
  pending.length
    ? `Next curator show: ${pending[0].title}${pending.length > 1 ? ` (+${pending.length - 1} more)` : ''}`
    : 'Curator queue empty';

// Text version for the terminal: today and tomorrow.
export const tonightLines = (data, { all = false, now } = {}) => {
  const m = tonightModel(data, { all, now });
  const lines = [];
  if (m.error) {
    lines.push(`calendar: ${m.error}`);
  } else if (m.savedAt) {
    m.groups.forEach(({ label, eps }) => {
      lines.push(`${label}${eps.length ? '' : all ? ': nothing airing' : ': nothing you watch'}`);
      eps.forEach((e) => lines.push(`  ${hhmm(e.at)}  ${e.series} S${e.season}E${e.episode}${e.hasFile ? '  ✓' : ''}`));
    });
    if (m.hidden) lines.push(`(${m.hidden} episode(s) of shows you don't watch hidden this week)`);
    lines.push(`(as of the last Sonarr run, ${savedAtText(m.savedAt)})`);
  }
  if (m.pending) lines.push(pendingLine(m.pending));
  return lines;
};

export { pendingLine };

// Words of a NAS command -> null if it isn't one, else { lines } or { confirm, run } or { run }
// (run() resolves to lines). Only `start|stop` change anything, and those always go through a y/n confirm.
export const parseNasCommand = (words) => {
  const [cmd = '', ...rest] = words;
  const arg = rest.join(' ').trim();
  switch (cmd.toLowerCase()) {
    case 'nas': {
      const [sub = 'help', svc] = rest.map((w) => w.toLowerCase());
      if (sub === 'status') return { run: async () => summaryLines(await getNasSummary()) };
      if (sub === 'start' || sub === 'stop') {
        if (!isNasService(svc)) return { lines: [`usage: nas ${sub} jellyfin|sonarr|qbittorrent`] };
        const start = sub === 'start';
        return {
          confirm: `${start ? 'Start' : 'Stop'} ${svc} on the NAS? (y/n)`,
          run: async () => {
            const active = await setServiceActive(svc, start);
            return [`${svc}: ${onOff(active)}${active === start ? '' : ' (still changing, check again with nas status)'}`];
          },
        };
      }
      return { lines: HELP };
    }
    case 'queue':
      if (!arg) return { lines: ['usage: queue <anime title>'] };
      return {
        run: async () => {
          const r = await queueAnime(arg);
          return [
            `${r.title} (${r.format || '?'}, ${r.year || '?'}): ${r.message || (r.queued ? 'queued' : 'not queued')}`,
            r.position ? `position ${r.position} in the queue, added in the next 6-9 PM window` : '',
          ].filter(Boolean);
        },
      };
    case 'tonight':
      return { run: async () => tonightLines(await getTonight(), { all: arg.toLowerCase() === 'all' }) };
    case 'pending':
      return {
        run: async () => {
          const list = await getPending();
          if (!list.length) return ['curator queue is empty'];
          return list.map(
            (e, i) => `${i + 1}. ${e.title}${e.priority ? '  [hand-picked]' : ''}${e.attempts ? `  (${e.attempts} tries)` : ''}`
          );
        },
      };
    default:
      return null;
  }
};
