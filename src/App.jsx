import { useLayoutEffect, useState } from 'preact/hooks';
import { load, save, useStored } from './lib/store.js';
import { shortcuts } from './data/shortcuts.json';
import { Clock } from './components/Clock.jsx';
import { GoldValue } from './components/Gold.jsx';
import { Terminal } from './components/Terminal.jsx';
import { SideMenu } from './components/SideMenu.jsx';
import { STYLES, StylePicker, randomStyle } from './components/StylePicker.jsx';

// A picked style is remembered (selectedImageId); otherwise every new tab gets a random one.
const initialStyle = () => STYLES.find((s) => s.id === Number(load('selectedImageId', null))) || randomStyle();

export const App = () => {
  const [style, setStyle] = useState(initialStyle);
  const [picking, setPicking] = useState(false);
  const [grams, setGrams] = useStored('goldGrams', 0);

  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--main', style.main.trim());
    root.setProperty('--secondary', style.secondary.trim());
  }, [style]);

  const pick = (s) => {
    setStyle(s);
    save('selectedImageId', s.id);
  };
  const random = () => {
    setStyle(randomStyle());
    localStorage.removeItem('selectedImageId');
  };

  return (
    <div class="page">
      <SideMenu onStyle={() => setPicking(true)} grams={grams} setGrams={setGrams} />
      <main class="main">
        <header class="topline">
          <Clock />
          <GoldValue grams={grams} />
        </header>
        <Terminal />
        <div class="stage">
          <img class="picture" src={style.src} alt={style.alias} />
          <nav class="shortcuts">
            <ul>
              {shortcuts.map((s) => (
                <li key={s.name}><a href={s.url}>{s.name}</a></li>
              ))}
            </ul>
          </nav>
        </div>
      </main>
      {picking && <StylePicker current={style} onPick={pick} onRandom={random} onClose={() => setPicking(false)} />}
    </div>
  );
};
