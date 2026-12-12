import { SETTINGS, loadConfig, readConfigFile, saveConfig, unsetConfig, maskValue, configPath, type Source } from './config.ts';

export interface Row {
  key: string;
  label: string;
  hint: string;
  secret: boolean;
  options?: string[];
  value: string;
  source: Source | 'unset';
  fileValue: string;
}

export interface State {
  rows: Row[];
  index: number;
  mode: 'list' | 'edit' | 'select';
  input: string;
  optIndex: number;
  message: string;
}

export type Key =
  | { name: 'up' } | { name: 'down' } | { name: 'enter' } | { name: 'escape' }
  | { name: 'backspace' } | { name: 'delete' } | { name: 'ctrl-c' } | { name: 'text'; text: string };

export type Effect = { type: 'save'; key: string; value: string } | { type: 'unset'; key: string } | { type: 'quit' };

export function buildRows(cwd: string): Row[] {
  const { config, sources } = loadConfig(cwd);
  const file = readConfigFile();
  return SETTINGS.map((s) => ({
    key: s.key, label: s.label, hint: s.hint, secret: !!s.secret, options: s.options,
    value: (config as unknown as Record<string, string | undefined>)[s.key] ?? '',
    source: sources[s.key] ?? 'unset',
    fileValue: file[s.key] ?? '',
  }));
}

export function initialState(rows: Row[]): State {
  return { rows, index: 0, mode: 'list', input: '', optIndex: 0, message: '' };
}

/** Pure keyboard logic: no terminal, no files. The runner applies the effect. */
export function reduce(state: State, key: Key): { state: State; effect?: Effect } {
  const row = state.rows[state.index];
  const n = state.rows.length;
  if (key.name === 'ctrl-c') return { state, effect: { type: 'quit' } };

  if (state.mode === 'list') {
    if (key.name === 'up') return { state: { ...state, index: (state.index + n - 1) % n, message: '' } };
    if (key.name === 'down') return { state: { ...state, index: (state.index + 1) % n, message: '' } };
    if (key.name === 'enter') {
      if (row.options) {
        const at = row.options.indexOf(row.fileValue || row.value);
        return { state: { ...state, mode: 'select', optIndex: at >= 0 ? at : 0, message: '' } };
      }
      return { state: { ...state, mode: 'edit', input: row.secret ? '' : row.fileValue, message: '' } };
    }
    if (key.name === 'delete' || (key.name === 'text' && key.text === 'd')) {
      if (!row.fileValue) return { state: { ...state, message: `${row.label} is not saved in the config file.` } };
      return { state, effect: { type: 'unset', key: row.key } };
    }
    if (key.name === 'escape' || (key.name === 'text' && key.text === 'q')) return { state, effect: { type: 'quit' } };
    return { state };
  }

  if (state.mode === 'select') {
    const opts = row.options ?? [];
    if (key.name === 'up') return { state: { ...state, optIndex: (state.optIndex + opts.length - 1) % opts.length } };
    if (key.name === 'down') return { state: { ...state, optIndex: (state.optIndex + 1) % opts.length } };
    if (key.name === 'escape') return { state: { ...state, mode: 'list', message: 'Cancelled.' } };
    if (key.name === 'enter') return { state: { ...state, mode: 'list' }, effect: { type: 'save', key: row.key, value: opts[state.optIndex] } };
    return { state };
  }

  // edit
  if (key.name === 'escape') return { state: { ...state, mode: 'list', input: '', message: 'Cancelled.' } };
  if (key.name === 'backspace') return { state: { ...state, input: state.input.slice(0, -1) } };
  if (key.name === 'text') return { state: { ...state, input: state.input + key.text } };
  if (key.name === 'enter') {
    const value = state.input.trim();
    if (!value) return { state: { ...state, mode: 'list', input: '', message: 'Unchanged.' } };
    return { state: { ...state, mode: 'list', input: '' }, effect: { type: 'save', key: row.key, value } };
  }
  return { state };
}

const ESC = '\x1b';
const paint = (color: boolean) => ({
  bold: (s: string) => (color ? `${ESC}[1m${s}${ESC}[22m` : s),
  dim: (s: string) => (color ? `${ESC}[2m${s}${ESC}[22m` : s),
  inv: (s: string) => (color ? `${ESC}[7m${s}${ESC}[27m` : s),
  green: (s: string) => (color ? `${ESC}[32m${s}${ESC}[39m` : s),
  yellow: (s: string) => (color ? `${ESC}[33m${s}${ESC}[39m` : s),
  cyan: (s: string) => (color ? `${ESC}[36m${s}${ESC}[39m` : s),
});

const SOURCE_NOTE: Record<string, string> = {
  flag: 'flag', env: 'shell env', '.env': '.env file', config: 'config file', default: 'default', unset: 'not set',
};

export function render(state: State, color = true): string {
  const c = paint(color);
  const out: string[] = [];
  out.push(c.bold('relkit config') + c.dim(`   ${configPath()}`));
  out.push('');
  const labelW = Math.max(...state.rows.map((r) => r.label.length));
  state.rows.forEach((r, i) => {
    const shown = r.value ? maskValue(r.value, r.secret) : c.dim('(not set)');
    const overridden = r.fileValue && r.source !== 'config' && r.source !== 'unset' ? c.yellow(`  overridden by ${SOURCE_NOTE[r.source]}`) : '';
    const tag = r.source === 'unset' ? '' : c.dim(`  [${SOURCE_NOTE[r.source]}]`);
    const line = `${i === state.index ? '›' : ' '} ${r.label.padEnd(labelW)}  ${shown}${overridden || tag}`;
    out.push(i === state.index && state.mode === 'list' ? c.inv(line.replace(/\x1b\[[0-9;]*m/g, '')) : line);
  });
  out.push('');
  const row = state.rows[state.index];
  if (state.mode === 'edit') {
    const typed = row.secret ? '•'.repeat(state.input.length) : state.input;
    out.push(`${c.cyan(row.label)}: ${typed}${c.inv(' ')}`);
    out.push(c.dim(row.secret ? 'Type or paste, Enter to save, Esc to cancel. Empty keeps the current value.' : 'Enter to save, Esc to cancel. Empty keeps the current value.'));
  } else if (state.mode === 'select') {
    out.push(c.cyan(row.label) + c.dim('  (↑/↓ to choose, Enter to select, Esc to cancel)'));
    (row.options ?? []).forEach((o, i) => out.push(`${i === state.optIndex ? c.green('●') : c.dim('○')} ${o}`));
  } else {
    out.push(c.dim(row.hint));
    out.push(c.dim('↑/↓ move   Enter edit   d remove from config file   q / Esc quit'));
  }
  if (state.message) out.push('', c.green(state.message));
  return out.join('\n');
}

export function parseKeys(chunk: string): Key[] {
  if (chunk === `${ESC}[A`) return [{ name: 'up' }];
  if (chunk === `${ESC}[B`) return [{ name: 'down' }];
  if (chunk === `${ESC}[3~`) return [{ name: 'delete' }];
  if (chunk === ESC) return [{ name: 'escape' }];
  if (chunk === '\x03') return [{ name: 'ctrl-c' }];
  if (chunk === '\r' || chunk === '\n') return [{ name: 'enter' }];
  if (chunk === '\x7f' || chunk === '\b') return [{ name: 'backspace' }];
  if (chunk.startsWith(ESC)) return [];
  // Typed or pasted text. A trailing Enter in a paste still counts as Enter.
  const keys: Key[] = [];
  let buf = '';
  for (const ch of chunk) {
    if (ch === '\r' || ch === '\n') { if (buf) keys.push({ name: 'text', text: buf }); buf = ''; keys.push({ name: 'enter' }); }
    else if (ch >= ' ') buf += ch;
  }
  if (buf) keys.push({ name: 'text', text: buf });
  return keys;
}

export function applyEffect(effect: Effect): string {
  if (effect.type === 'save') { saveConfig({ [effect.key]: effect.value }); return `Saved ${effect.key}.`; }
  if (effect.type === 'unset') { unsetConfig([effect.key]); return `Removed ${effect.key} from the config file.`; }
  return '';
}

export function runConfigTui(cwd: string): Promise<void> {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    let state = initialState(buildRows(cwd));
    const draw = () => stdout.write(`${ESC}[H${ESC}[2J${render(state, true)}\n`);
    const restore = () => { try { stdin.setRawMode(false); } catch { /* not a tty any more */ } stdout.write(`${ESC}[?25h${ESC}[?1049l`); };
    process.once('exit', restore);
    const finish = () => {
      process.off('exit', restore);
      stdin.pause(); stdin.off('data', onData);
      restore();
      resolve();
    };
    const onData = (buf: Buffer) => {
      for (const key of parseKeys(buf.toString('utf8'))) {
        const r = reduce(state, key);
        state = r.state;
        if (r.effect?.type === 'quit') return finish();
        if (r.effect) {
          const msg = applyEffect(r.effect);
          const keep = state.index;
          state = { ...initialState(buildRows(cwd)), index: keep, message: msg };
          const row = state.rows[keep];
          if (r.effect.type === 'save' && row.source !== 'config' && row.source !== 'unset') {
            state.message = `${msg} It is overridden by the ${SOURCE_NOTE[row.source]}, which wins.`;
          }
        }
      }
      draw();
    };
    stdout.write(`${ESC}[?1049h${ESC}[?25l`);
    stdin.setRawMode(true); stdin.resume(); stdin.on('data', onData);
    draw();
  });
}
