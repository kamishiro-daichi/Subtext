// Check 3: Gemini Nano (Chrome's Prompt API) returning the pin schema for Japanese sentences.
// Uses the Prompt API directly so it can run before Firebase is configured.

import { PIN_JSON_SCHEMA, SYSTEM_PROMPT, TEST_SENTENCES, evaluate } from './pins';
import { setExtra, setResult } from './results';
import { byId, errorText, setText } from './ui';

export const LM_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en', 'ja'] }],
  expectedOutputs: [{ type: 'text', languages: ['ja'] }],
};

function lm(): any {
  return (window as any).LanguageModel;
}

export async function nanoAvailability(): Promise<string> {
  const LM = lm();
  if (!LM) return 'no-language-model-api';
  try {
    return String(await LM.availability(LM_OPTIONS));
  } catch (err) {
    return `error: ${errorText(err)}`;
  }
}

export async function checkNano(): Promise<void> {
  const a = await nanoAvailability();
  setText('nano-state', `LanguageModel.availability(ja) = ${a}`);
  setExtra('nanoAvailability', a);
  if (a === 'unavailable' || a.startsWith('no-') || a.startsWith('error')) {
    setResult('nano_json', 'fail', `Nano unavailable in this environment (${a})`);
  }
}

export async function runNano(): Promise<void> {
  const LM = lm();
  if (!LM) {
    setResult('nano_json', 'fail', 'LanguageModel is unavailable. Use Chrome 148 or later on desktop.');
    return;
  }
  setText('nano-state', 'Creating a session. The first run may download the model…');
  let base: any;
  try {
    base = await LM.create({
      ...LM_OPTIONS,
      initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
      monitor(m: any) {
        m.addEventListener('downloadprogress', (e: any) => {
          setText('nano-state', `Downloading model ${Math.round(e.loaded * 100)}%`);
        });
      },
    });
  } catch (err) {
    setText('nano-state', `Session creation failed: ${errorText(err)}`);
    setResult('nano_json', 'fail', `create() failed: ${errorText(err)}`);
    return;
  }

  const tbody = byId('nano-table').querySelector('tbody')!;
  tbody.replaceChildren();
  const rows: Array<Record<string, unknown>> = [];
  let valid = 0;
  let grounded = 0;

  for (const [i, s] of TEST_SENTENCES.entries()) {
    setText('nano-state', `Processing ${i + 1}/10…`);
    // A fresh clone per sentence so earlier answers do not bias later ones.
    const session = typeof base.clone === 'function' ? await base.clone() : base;
    const t0 = performance.now();
    let raw = '';
    let error = '';
    try {
      raw = await session.prompt(s.text, { responseConstraint: PIN_JSON_SCHEMA });
    } catch (err) {
      error = errorText(err);
    }
    const ms = Math.round(performance.now() - t0);
    if (session !== base) session.destroy?.();
    const ev = evaluate(raw, s.text);
    if (ev.validJson) valid++;
    if (ev.grounded) grounded++;
    rows.push({ n: i + 1, validJson: ev.validJson, grounded: ev.grounded, kinds: ev.kinds, expected: s.expected, ms, error });

    const tr = document.createElement('tr');
    for (const cell of [
      String(i + 1),
      ev.validJson ? '○' : '×',
      ev.grounded ? '○' : '×',
      error ? `Error: ${error}` : ev.kinds.join(', ') || '(none)',
      s.expected.join(', ') || '(none)',
      String(ms),
    ]) {
      const td = document.createElement('td');
      td.textContent = cell;
      tr.append(td);
    }
    tbody.append(tr);
  }
  base.destroy?.();

  setExtra('nano', { valid, grounded, rows });
  const detail = `Valid JSON ${valid}/10, evidence in the original ${grounded}/10`;
  setText('nano-state', detail);
  setResult('nano_json', valid >= 8 ? 'pass' : 'fail', detail);
}
