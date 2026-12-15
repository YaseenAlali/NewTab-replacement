import { useEffect } from 'preact/hooks';
import { images as STYLES } from '../data/styles.json';

export { STYLES };
export const randomStyle = () => STYLES[Math.floor(Math.random() * STYLES.length)];

// Modal grid of the picture styles. Esc or a click on the backdrop closes it.
export const StylePicker = ({ current, onPick, onRandom, onClose }) => {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal" role="dialog" aria-label="Select style">
        <h3>Select style</h3>
        <div class="style-grid">
          {STYLES.map((s) => (
            <button
              type="button"
              key={s.id}
              class={`style-tile${s.id === current.id ? ' selected' : ''}`}
              onClick={() => onPick(s)}
            >
              <img src={s.poster} alt="" loading="lazy" />
              <span>{s.alias}</span>
            </button>
          ))}
        </div>
        <div class="modal-actions">
          <button type="button" class="btn" onClick={onRandom}>Randomize</button>
          <button type="button" class="btn danger" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
};
