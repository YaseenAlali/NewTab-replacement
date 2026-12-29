import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let file;
let parse;
beforeEach(async () => {
  file = [];
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn(async (path, o = {}) => {
    const body = o.body && JSON.parse(o.body);
    if (path === '/api/notes' && body) file = [...file, `2026-12-19 ${body.text}`];
    if (path === '/api/notes/done') {
      if (file[body.n - 1] !== body.text) return { ok: false, status: 409, json: async () => ({ error: 'changed' }) };
      file = file.filter((_, i) => i !== body.n - 1);
    }
    return { ok: true, status: 200, json: async () => [...file] };
  }));
  ({ parseNoteCommand: parse } = await import('./noteCommands.js'));
});
afterEach(() => vi.unstubAllGlobals());
const run = (text) => parse(text.split(' ')).run();

describe('note commands', () => {
  it('leaves other commands alone', () => {
    expect(parse(['nas', 'status'])).toBe(null);
    expect(parse(['notebook'])).toBe(null);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('adds, lists and removes', async () => {
    expect(await run('notes')).toEqual(['no notes']);
    expect(await run('note buy cable')).toEqual(['saved as note 1']);
    await run('note call bank');
    expect(await run('notes')).toEqual(['1. 2026-12-19 buy cable', '2. 2026-12-19 call bank']);
    expect(await run('note done 1')).toEqual(['removed: 2026-12-19 buy cable', '1. 2026-12-19 call bank']);
  });
  it('sends JSON', async () => {
    await run('note x');
    expect(fetch.mock.calls[0][1].headers['Content-Type']).toBe('application/json');
  });
  it('refuses to remove when the list changed since it was shown', async () => {
    await run('note a');
    await run('note b');
    file = ['2026-12-19 new', ...file];
    await expect(run('note done 2')).rejects.toThrow('changed');
    expect(file).toHaveLength(3);
  });
  it('explains bad input and keeps "done" usable in a note', async () => {
    expect(parse(['note']).lines).toHaveLength(3);
    expect(parse(['note', 'done', 'x']).lines[0]).toMatch(/usage/);
    expect(await run('note done 5')).toEqual(['there is no note 5']);
    expect(await run('note done with the report')).toEqual(['saved as note 1']);
  });
  it('says so when the running server is too old (it answers with the page)', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new Error('html'); } });
    await expect(run('notes')).rejects.toThrow(/update it/);
  });
});
