import { useState } from 'preact/hooks';
import { useStored } from '../lib/store.js';
import { GoldPanel } from './Gold.jsx';
import { ServicesPanel } from './ServicesPanel.jsx';
import { TonightPanel } from './TonightPanel.jsx';

// Left column. The arrow folds the whole menu; each entry toggles its panel below the list.
// The menu remembers being folded; Tonight starts closed in every tab (not saved). Services only fetches while open.
export const SideMenu = ({ onStyle, grams, setGrams }) => {
  const [open, setOpen] = useStored('extraOptionsOpen', true);
  const [tonight, setTonight] = useState(false);
  const [services, setServices] = useState(false);
  const [gold, setGold] = useState(false);

  const items = [
    { label: 'Style', on: false, toggle: onStyle },
    { label: 'Gold', on: gold, toggle: () => setGold((v) => !v) },
    { label: 'Services', on: services, toggle: () => setServices((v) => !v) },
    { label: 'Tonight', on: tonight, toggle: () => setTonight((v) => !v) },
  ];

  return (
    <aside class="side">
      <button
        type="button"
        class={`arrow${open ? ' open' : ''}`}
        aria-label={open ? 'Hide menu' : 'Show menu'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      />
      {open && (
        <>
          <ul class="menu">
            {items.map((it) => (
              <li key={it.label}>
                <button type="button" class={it.on ? 'on' : ''} onClick={it.toggle}>{it.label}</button>
              </li>
            ))}
          </ul>
          <div class="panels">
            {gold && <GoldPanel grams={grams} setGrams={setGrams} />}
            {services && <ServicesPanel />}
            {tonight && <TonightPanel />}
          </div>
        </>
      )}
    </aside>
  );
};
