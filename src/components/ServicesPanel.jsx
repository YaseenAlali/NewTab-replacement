import { useEffect, useState } from 'preact/hooks';
import { NAS_SERVICES, getNasSummary, setServiceActive } from '../lib/nasApi.js';

// NAS summary. Fetches once when the panel is opened and on Refresh; never on a timer.
export const ServicesPanel = () => {
  const [summary, setSummary] = useState(null); // { services, stats, disk }
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await getNasSummary());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const toggle = async (key, label) => {
    const active = summary?.services[key];
    if (active === null || active === undefined || busy) return;
    if (!window.confirm(`${active ? 'Stop' : 'Start'} ${label} on the NAS?`)) return;
    setBusy(key);
    try {
      const now = await setServiceActive(key, !active);
      setSummary((prev) => ({ ...prev, services: { ...prev.services, [key]: now } }));
    } catch (e) {
      setError(`${label}: ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  const { services = {}, stats, disk } = summary || {};

  return (
    <div class="panel">
      <div class="panel-head">
        <h4>NAS</h4>
        <button type="button" class="btn small" onClick={refresh} disabled={loading}>{loading ? '...' : 'Refresh'}</button>
      </div>
      <div class="services">
        {NAS_SERVICES.map(({ key, label }) => {
          const active = services[key];
          const unknown = active === null || active === undefined;
          const waiting = loading || busy === key;
          const state = waiting ? 'loading' : unknown ? 'unknown' : active ? 'running' : 'stopped';
          return (
            <div key={key} class="service">
              <span>{label}</span>
              <button
                type="button"
                class={`service-btn ${state}`}
                disabled={waiting || unknown || !!busy}
                title={waiting || unknown ? '' : `Click to ${active ? 'stop' : 'start'}`}
                onClick={() => toggle(key, label)}
              >
                {state}
              </button>
            </div>
          );
        })}
      </div>
      {!loading && summary && (
        <div class="mono muted">
          <div>{stats ? `CPU ${stats.cpu}% · RAM ${stats.ram_used_mb}/${stats.ram_total_mb} MB (${stats.ram_percent}%)` : 'CPU/RAM unavailable'}</div>
          <div>{disk ? `Disk ${disk.used_percent}% used · ${disk.formatted}` : 'Disk unavailable'}</div>
        </div>
      )}
      {error && <div class="error">{error}</div>}
    </div>
  );
};
