import { describe, expect, it, vi } from 'vitest';

vi.mock('./nasApi.js', async (orig) => ({
  ...(await orig()),
  setServiceActive: vi.fn(async (_svc, start) => start),
}));

const { tonightModel, tonightLines, parseNasCommand } = await import('./nasCommands.js');
const { suggest, urlFor } = await import('./commands.js');

const now = new Date(2026, 11, 9, 12, 0); // local noon, 9 Dec 2026
const at = (dayOffset, h) => new Date(2026, 11, 9 + dayOffset, h, 0).toISOString();
const ep = (series, dayOffset, extra = {}) => ({
  series, season: 1, episode: 1, air: at(dayOffset, 20), monitored: true, hasFile: false, watching: true, ...extra,
});
const data = (episodes, pending = []) => ({
  calendar: { saved_at: at(-1, 20), episodes }, calendarError: null, pending,
});

describe('tonightModel', () => {
  it('groups by local day and hides unwatched and unmonitored shows', () => {
    const m = tonightModel(
      data([
        ep('A', 0),
        ep('B', 1),
        ep('C', 3),
        ep('D', 0, { watching: false }),
        ep('E', 0, { monitored: false }),
      ]),
      { week: true, now }
    );
    expect(m.groups.map((g) => [g.label, g.eps.map((e) => e.series)])).toEqual([
      ['Today', ['A']],
      ['Tomorrow', ['B']],
      ['Later this week', ['C']],
    ]);
    expect(m.hidden).toBe(1);
  });

  it('all shows includes unwatched; old calendars without the flag count as watched', () => {
    const m = tonightModel(data([ep('D', 0, { watching: false }), ep('F', 0, { watching: undefined })]), { all: true, now });
    expect(m.groups[0].eps.map((e) => e.series)).toEqual(['D', 'F']);
    const m2 = tonightModel(data([ep('F', 0, { watching: undefined })]), { now });
    expect(m2.groups[0].eps).toHaveLength(1);
  });

  it('reports the calendar error when there is no calendar', () => {
    const m = tonightModel({ calendar: null, calendarError: 'boom', pending: [] }, { now });
    expect(m.error).toBe('boom');
    expect(tonightLines({ calendar: null, calendarError: 'boom', pending: [] }, { now })).toEqual([
      'calendar: boom',
      'Curator queue empty',
    ]);
  });

  it('terminal lines mark downloaded episodes and name the next curator show', () => {
    const lines = tonightLines(data([ep('A', 0, { hasFile: true })], [{ title: 'X' }, { title: 'Y' }]), { now });
    expect(lines[0]).toBe('Today');
    expect(lines[1]).toMatch(/A S1E1 {2}✓$/);
    expect(lines.at(-1)).toBe('Next curator show: X (+1 more)');
  });
});

describe('parseNasCommand', () => {
  it('ignores non-NAS words', () => {
    expect(parseNasCommand(['youtube', 'cats'])).toBeNull();
  });

  it('start/stop always asks first, and rejects unknown services', async () => {
    expect(parseNasCommand(['nas', 'stop', 'plex']).lines[0]).toMatch(/usage/);
    const c = parseNasCommand(['nas', 'Stop', 'Sonarr']);
    expect(c.confirm).toBe('Stop sonarr on the NAS? (y/n)');
    expect(c.run).toBeTypeOf('function');
    expect(await c.run()).toEqual(['sonarr: stopped']);
  });

  it('bare nas prints help; queue needs a title', () => {
    expect(parseNasCommand(['nas']).lines.length).toBeGreaterThan(3);
    expect(parseNasCommand(['queue']).lines).toEqual(['usage: queue <anime title>']);
    expect(parseNasCommand(['queue', 'Frieren']).run).toBeTypeOf('function');
  });
});

describe('URL commands', () => {
  it('suggests by prefix', () => {
    expect(suggest('you')).toEqual(['youtube']);
    expect(suggest('  ')).toEqual([]);
    expect(suggest('NAS STA')).toEqual(['nas status', 'nas start jellyfin', 'nas start sonarr', 'nas start qbittorrent']);
  });

  it('builds search URLs with encoded words, else the home page', () => {
    expect(urlFor('google a&b c')).toBe('https://www.google.com/search?q=a%26b+c');
    expect(urlFor('youtube')).toBe('https://www.youtube.com');
    expect(urlFor('gmail extra words')).toBe('https://mail.google.com/mail');
    expect(urlFor('nope')).toBeNull();
    expect(urlFor('nas status')).toBeNull();
  });
});
