import { useEffect, useState } from 'preact/hooks';
import { loadFresh, saveFresh } from '../lib/store.js';

const KARAT = 21;
const CACHE_KEY = 'goldCache';
const CACHE_MS = 9 * 60 * 60 * 1000; // same 9 h as the server

// 24k price per gram in JOD. The local server holds the API key and its own 9 h cache;
// this copy means a new tab doesn't even ask the local server.
const pricePerGram24k = async () => {
  const cached = loadFresh(CACHE_KEY, CACHE_MS);
  if (cached) return cached;
  const res = await fetch('/api/gold', { signal: AbortSignal.timeout(10000) });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.per_gram_24k) throw new Error(body?.error || `HTTP ${res.status}`);
  saveFresh(CACHE_KEY, body.per_gram_24k);
  return body.per_gram_24k;
};

// Value of `grams` of 21k gold, next to the clock.
export const GoldValue = ({ grams }) => {
  const [perGram, setPerGram] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    pricePerGram24k().then(setPerGram, (e) => setError(e.message));
  }, []);
  if (error) return <span class="gold muted" title={error}>gold: n/a</span>;
  if (perGram === null) return <span class="gold muted">gold: ...</span>;
  return <span class="gold" title={`${KARAT}k, ${(perGram * KARAT / 24).toFixed(2)} JOD/g`}>{(perGram * KARAT / 24 * grams).toFixed(2)} JOD</span>;
};

// Side-menu panel: how many grams to value.
export const GoldPanel = ({ grams, setGrams }) => {
  const set = (e) => setGrams(Math.max(0, Math.min(500, Number(e.currentTarget.value) || 0)));
  return (
    <div class="panel">
      <div class="panel-head"><h4>Gold grams</h4></div>
      <div class="gold-grams">
        <input type="range" min="0" max="500" value={grams} onInput={set} />
        <input type="number" min="0" max="500" value={grams} onInput={set} /> g
      </div>
    </div>
  );
};
