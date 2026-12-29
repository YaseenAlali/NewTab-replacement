// Scratchpad commands: `note <text>`, `notes`, `note done <n>`. Stored by the local newtab server in
// ~/Documents/notes.txt (never the NAS). Same result shape as parseNasCommand: null, { lines } or { run }.
const USAGE = ['note <text>      save a note', 'notes            list them', 'note done <n>    remove note n'];

const call = async (path, body) => {
  const res = await fetch(path, {
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(5000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  if (!Array.isArray(data)) throw new Error('the newtab server has no notes support yet (update it)');
  return data;
};

const numbered = (notes) => (notes.length ? notes.map((n, i) => `${i + 1}. ${n}`) : ['no notes']);

// What `notes` last showed. `note done n` refers to that list, so a note added or removed elsewhere in
// between gives an error instead of removing the wrong one.
let shown = null;

export const parseNoteCommand = (words) => {
  const [cmd = '', ...rest] = words;
  const name = cmd.toLowerCase();
  if (name === 'notes' && !rest.length) return { run: async () => numbered((shown = await call('/api/notes'))) };
  if (name !== 'note') return null;
  if (!rest.length) return { lines: USAGE };
  if (rest[0].toLowerCase() === 'done' && rest.length <= 2) {
    const n = Number(rest[1]);
    if (!Number.isInteger(n) || n < 1) return { lines: ['usage: note done <number from notes>'] };
    return {
      run: async () => {
        const list = shown ?? (await call('/api/notes'));
        if (n > list.length) return [`there is no note ${n}`];
        const text = list[n - 1];
        try {
          shown = await call('/api/notes/done', { n, text });
        } catch (e) {
          shown = null;
          throw e;
        }
        return [`removed: ${text}`, ...numbered(shown)];
      },
    };
  }
  return {
    run: async () => {
      const list = (shown = await call('/api/notes', { text: rest.join(' ') }));
      return [`saved as note ${list.length}`];
    },
  };
};
