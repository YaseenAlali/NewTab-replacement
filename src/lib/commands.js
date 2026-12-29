import { commands } from '../data/commands.json';

// Search commands: `<cmd> <words...>` goes to the site's search; without words, to its home page.
const SEARCH = {
  youtube: (q) => `https://www.youtube.com/results?search_query=${q}`,
  google: (q) => `https://www.google.com/search?q=${q}`,
  torrent: (q) => `https://www.1377x.to/search/${q}/1/`,
  anime: (q) => `https://nyaa.si/?f=0&c=0_0&q=${q}`,
};

// Commands whose first word starts with what's typed (case-insensitive). Empty input -> none.
export const suggest = (text) => {
  const t = text.trim().toLowerCase();
  if (!t) return [];
  return commands.filter((c) => c.command.toLowerCase().startsWith(t)).map((c) => c.command);
};

// Text -> URL to open, or null if it isn't a URL command.
export const urlFor = (text) => {
  const [first = '', ...rest] = text.trim().split(/\s+/);
  const c = commands.find((x) => !x.nas && x.command.toLowerCase() === first.toLowerCase());
  if (!c) return null;
  const words = rest.filter(Boolean);
  if (words.length && c.canHaveArguments && SEARCH[c.command]) {
    return SEARCH[c.command](words.map(encodeURIComponent).join('+'));
  }
  return c.url;
};
