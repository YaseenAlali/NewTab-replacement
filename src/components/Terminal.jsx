import { useRef, useState } from 'preact/hooks';
import { parseNasCommand } from '../lib/nasCommands.js';
import { parseNoteCommand } from '../lib/noteCommands.js';
import { suggest, urlFor } from '../lib/commands.js';

// Prompt + autocomplete + output. URL commands navigate; NAS and note commands print below.
// Tab completes the first suggestion, Enter runs. Start/stop asks y/n before anything is sent.
export const Terminal = () => {
  const [text, setText] = useState('');
  const [output, setOutput] = useState([]);
  const [confirm, setConfirm] = useState(null); // { question, run }
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const suggestions = confirm ? [] : suggest(text);

  const runNas = async (echo, run) => {
    setBusy(true);
    setOutput([echo, '...']);
    try {
      setOutput([echo, ...(await run())]);
    } catch (e) {
      setOutput([echo, `error: ${e.message}`]);
    } finally {
      setBusy(false);
    }
  };

  const execute = () => {
    const cmd = text.trim();
    setText('');
    if (confirm) {
      setConfirm(null);
      if (/^y(es)?$/i.test(cmd)) runNas(`${confirm.question} y`, confirm.run);
      else setOutput([`${confirm.question} ${cmd || 'n'}`, 'cancelled']);
      return;
    }
    if (!cmd) return;
    if (cmd.toLowerCase() === 'clear') return setOutput([]);
    const words = cmd.split(/\s+/);
    const nas = parseNoteCommand(words) ?? parseNasCommand(words);
    if (nas) {
      if (busy) setOutput((prev) => [...prev, 'busy: wait for the previous command']);
      else if (nas.lines) setOutput([`$ ${cmd}`, ...nas.lines]);
      else if (nas.confirm) {
        setConfirm({ question: nas.confirm, run: nas.run });
        setOutput([nas.confirm]);
      } else runNas(`$ ${cmd}`, nas.run);
      return;
    }
    const url = urlFor(cmd);
    if (url) window.location.href = url;
    else setOutput([`$ ${cmd}`, 'unknown command (try: nas, note)']);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (suggestions.length) setText(suggestions[0]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      execute();
    }
  };

  const pick = (s) => {
    setText(s);
    input.current?.focus();
  };

  return (
    <section class="terminal">
      <div class="terminal-row">
        <label class="prompt-line">
          <span class="prompt">Cow@SkoomaDen:~$</span>
          <input
            ref={input}
            class="prompt-input"
            value={text}
            onInput={(e) => setText(e.currentTarget.value)}
            onKeyDown={onKeyDown}
            spellcheck={false}
            autocomplete="off"
            autofocus
            placeholder={confirm ? 'y/n' : ''}
          />
        </label>
        {/* always shown, like the original's box; empty until something matches */}
        <ul class="suggestions">
          {suggestions.map((s) => (
            <li key={s}>
              <button type="button" onClick={() => pick(s)}>{s}</button>
            </li>
          ))}
        </ul>
      </div>
      {output.length > 0 && <pre class="terminal-output">{output.join('\n')}</pre>}
    </section>
  );
};
