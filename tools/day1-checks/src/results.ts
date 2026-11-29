// Result store and summary table. Everything is rendered with textContent (never innerHTML).

export type Status = 'pass' | 'fail' | 'warn' | 'pending';

export interface CheckDef {
  id: string;
  label: string;
}

export const CHECKS: CheckDef[] = [
  { id: 'speech_local', label: 'On-device speech recognition (20 minutes)' },
  { id: 'tab_audio', label: 'On-device recognition of tab audio' },
  { id: 'nano_json', label: 'Structured output from Nano with Japanese fixtures' },
  { id: 'appcheck', label: 'App Check without billing' },
  { id: 'free_model', label: 'Free-tier model (10 calls)' },
  { id: 'prefer_fallback', label: 'PREFER_ON_DEVICE fallback' },
  { id: 'only_device_leak', label: 'ONLY_ON_DEVICE fallback test' },
  { id: 'csp', label: 'CSP violations' },
];

const STATUS_TEXT: Record<Status, string> = {
  pass: 'Pass',
  fail: 'Fail',
  warn: 'Warning',
  pending: 'Pending',
};

interface Entry {
  status: Status;
  detail: string;
  at?: string;
}

const results = new Map<string, Entry>(CHECKS.map((c) => [c.id, { status: 'pending', detail: '' }]));
const extras: Record<string, unknown> = {};

export function setResult(id: string, status: Status, detail: string): void {
  results.set(id, { status, detail, at: new Date().toISOString() });
  renderSummary();
}

export function getResult(id: string): Entry | undefined {
  return results.get(id);
}

/** Attach non-sensitive data (counts, sources, timings) to the copied JSON. */
export function setExtra(key: string, value: unknown): void {
  extras[key] = value;
}

export function renderSummary(): void {
  const tbody = document.querySelector('#summary tbody');
  if (!tbody) return;
  tbody.replaceChildren(
    ...CHECKS.map((c) => {
      const e = results.get(c.id) ?? { status: 'pending' as Status, detail: '' };
      const tr = document.createElement('tr');
      const tdLabel = document.createElement('td');
      tdLabel.textContent = c.label;
      const tdStatus = document.createElement('td');
      tdStatus.textContent = STATUS_TEXT[e.status];
      tdStatus.className = `st-${e.status}`;
      const tdDetail = document.createElement('td');
      tdDetail.textContent = e.detail;
      tr.append(tdLabel, tdStatus, tdDetail);
      return tr;
    }),
  );
}

export function snapshot(env: unknown): string {
  const out = {
    generatedAt: new Date().toISOString(),
    env,
    results: Object.fromEntries(CHECKS.map((c) => [c.id, results.get(c.id)])),
    ...extras,
  };
  return JSON.stringify(out, null, 2);
}
