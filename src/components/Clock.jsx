import { useEffect, useState } from 'preact/hooks';

const FORMAT = {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: true,
};
const now = () => new Date().toLocaleString('en-US', FORMAT);

// The only timer on the page; it touches nothing but the DOM.
export const Clock = () => {
  const [time, setTime] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setTime(now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <span class="clock">{time}</span>;
};
