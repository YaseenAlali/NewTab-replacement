import { useEffect, useState } from 'preact/hooks';
import { getTonight } from '../lib/nasApi.js';
import { tonightModel, hhmm, savedAtText } from '../lib/nasCommands.js';
import { loadFresh, saveFresh } from '../lib/store.js';

// This week's episodes of shows you watch, from the calendar the last Sonarr run saved, plus the next
// curator show. Posters are TVDB artwork URLs saved in the calendar, so they load from TVDB's CDN,
// not from the NAS.

// Open by default, so every new tab would hit the NAS: reuse the last result for CACHE_MS instead.
// Refresh always fetches.
const CACHE_KEY = 'tonightCache';
const CACHE_MS = 15 * 60 * 1000;

const ago = (ms) => {
  const h = Math.round(Math.abs(ms) / 3600000);
  return h < 1 ? `${Math.max(1, Math.round(Math.abs(ms) / 60000))}m` : h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};

// Downloaded / not aired yet / aired but no file yet.
const statusOf = (e, now) => {
  if (e.hasFile) return { text: 'ready', cls: 'ready' };
  const diff = e.at - now;
  return diff > 0 ? { text: `in ${ago(diff)}`, cls: 'later' } : { text: 'waiting', cls: 'waiting' };
};

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// TVDB serves a ~70 KB "_t" thumbnail next to each ~220 KB poster; try it first, then the full one.
const thumbOf = (src) => (src && /artworks\.thetvdb\.com\/.*\.jpg$/.test(src) ? src.replace(/\.jpg$/, '_t.jpg') : src);

const Poster = ({ src, name }) => {
  const [attempt, setAttempt] = useState(0); // 0 = thumbnail, 1 = full poster, 2 = give up
  if (!src || attempt > 1) return <div class="poster placeholder">{initials(name)}</div>;
  return (
    <img
      class="poster"
      src={attempt === 0 ? thumbOf(src) : src}
      alt=""
      loading="lazy"
      referrerpolicy="no-referrer"
      onError={() => setAttempt((a) => (a === 0 && thumbOf(src) !== src ? 1 : 2))}
    />
  );
};

const EpisodeCard = ({ e, now, showDay }) => {
  const st = statusOf(e, now);
  const when = showDay ? `${e.at.toLocaleDateString([], { weekday: 'short' })} ${hhmm(e.at)}` : hhmm(e.at);
  return (
    <div class="episode">
      <Poster src={e.poster} name={e.series} />
      <div class="episode-text">
        <div class="ellipsis episode-series" title={e.series}>{e.series}</div>
        <div class="ellipsis muted" title={e.title || ''}>S{e.season}E{e.episode}{e.title ? ` · ${e.title}` : ''}</div>
        <div class="episode-meta">
          <span class="mono">{when}</span>
          <span class={`badge ${st.cls}`}>{st.text}</span>
        </div>
      </div>
    </div>
  );
};

export const TonightPanel = () => {
  const [data, setData] = useState(() => loadFresh(CACHE_KEY, CACHE_MS));
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!data);
  const [all, setAll] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await getTonight();
      setData(fresh);
      saveFresh(CACHE_KEY, fresh);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!data) refresh();
  }, []);

  const now = new Date();
  const m = data ? tonightModel(data, { all, week: true, now }) : null;
  const groups = m?.groups.filter((g) => g.eps.length || g.label !== 'Later this week') || [];

  return (
    <div class="panel">
      <div class="panel-head">
        <h4>Tonight</h4>
        <label class="muted check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.currentTarget.checked)} /> all shows
        </label>
        <button type="button" class="btn small" onClick={refresh} disabled={loading}>{loading ? '...' : 'Refresh'}</button>
      </div>

      {loading && <div class="muted">Loading...</div>}
      {!loading && error && <div class="error">{error}</div>}
      {!loading && m?.error && <div class="error">calendar: {m.error}</div>}

      {!loading && m && !m.error && (
        <div class="tonight-groups">
          {groups.map((g) => (
            <div key={g.label}>
              <div class="group-label">{g.label}</div>
              {g.eps.length ? (
                <div class="episodes">
                  {g.eps.map((e) => (
                    <EpisodeCard key={`${e.series}-${e.season}-${e.episode}`} e={e} now={now} showDay={g.label === 'Later this week'} />
                  ))}
                </div>
              ) : (
                <div class="muted">{all ? 'nothing airing' : 'nothing you watch'}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && m && (
        <div class="panel-foot">
          {m.pending && (
            <div>
              {m.pending.length ? (
                <>Next curator show: <b>{m.pending[0].title}</b>{m.pending.length > 1 ? ` (+${m.pending.length - 1} more)` : ''}</>
              ) : (
                'Curator queue empty'
              )}
            </div>
          )}
          {!m.error && m.hidden > 0 && !all && <div class="muted">{m.hidden} episode(s) of other shows hidden this week</div>}
          {m.savedAt && <div class="muted">as of the last Sonarr run, {savedAtText(m.savedAt)}</div>}
        </div>
      )}
    </div>
  );
};
