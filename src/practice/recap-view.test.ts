// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import type { CloudBlock, PracticeRecapResult, PracticeRecaps } from '../ai';
import { buildTwinSummary } from '../ai/recap';
import { messages } from '../i18n';
import { practiceRecapMessages } from '../i18n/practice-recap';
import { practiceRecapBridge } from './recap-view';

const copy = messages.en;
const text = practiceRecapMessages.en;
const summary = buildTwinSummary({ language: 'en', unknownTerms: [], missFeatures: ['number'] });
const request = { lineIds: ['r1-5'], displayLines: ['Fictional Alias, could you check the report?'], reason: 'reveal' } as const;
const cloudResult: PracticeRecapResult = {
  source: 'in_cloud', lines: [{ source: 0, text: '{name}, could you check the report?' }], glosses: [],
  sentText: JSON.stringify({ lines: ['{name}, could you check the report?'] }),
  sentInstruction: 'Rewrite the fictional text in plain words.',
};

afterEach(() => { document.body.replaceChildren(); });

function mount({ device = false, configured = true, cloud = true, twinEnabled = true, unconfirmed = false } = {}) {
  const main = document.body.appendChild(document.createElement('main'));
  const panel = main.appendChild(document.createElement('section'));
  const rules = main.appendChild(document.createElement('section'));
  rules.textContent = 'Rules ordering';
  const recap = main.appendChild(document.createElement('section'));
  const runner = { recap: vi.fn<PracticeRecaps['recap']>(async () => null), close: vi.fn() };
  const gate = document.createElement('fieldset');
  const eligible = vi.fn(() => false);
  const save = vi.fn(async () => { unconfirmed = false; });
  const ai = {
    deviceAvailable: vi.fn(async () => device),
    status: vi.fn(() => ({
      configured, cloudConfigured: configured, cloudAllowed: cloud && !unconfirmed, quotaLimited: false, online: true, cloudBlock: unconfirmed ? 'confirmation' as CloudBlock : null,
    })),
    refresh: vi.fn(async () => {}),
    createPracticeRecaps: vi.fn((_summary: () => typeof summary | null, _agreed: boolean): PracticeRecaps => runner),
  };
  const onSource = vi.fn();
  const bridge = practiceRecapBridge({ copy, lang: 'en', getName: () => 'Fictional Alias', ai, eligibility: () => ({ field: gate, eligible, save }), getCurrentSummary: () => twinEnabled ? summary : null, onSource });
  const find = (name: string) => [...main.querySelectorAll('button')].find((button) => button.textContent === name);
  return { main, panel, rules, recap, ai, onSource, runner, bridge, find, gate, eligible, save };
}

async function offer(ui: ReturnType<typeof mount>): Promise<HTMLDialogElement> {
  ui.bridge.introExtras(ui.panel);
  await vi.waitFor(() => expect(ui.main.querySelector('dialog')?.open).toBe(true));
  return ui.main.querySelector('dialog')!;
}

it('keeps the keyless intro rules only and does not offer cloud agreement', async () => {
  const ui = mount({ configured: false, cloud: false });
  ui.bridge.introExtras(ui.panel);
  await vi.waitFor(() => expect(ui.ai.deviceAvailable).toHaveBeenCalledWith('en'));
  expect(ui.panel.textContent).toBe('');
  expect(ui.main.querySelector('dialog')).toBeNull();
  expect(ui.ai.refresh).not.toHaveBeenCalled();
});

it('keeps practice on rules without an agreement sheet or recap when the twin is disabled', () => {
  const ui = mount({ twinEnabled: false });
  ui.bridge.introExtras(ui.panel);
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  expect(ui.main.querySelector('dialog')).toBeNull();
  expect(ui.ai.deviceAvailable).not.toHaveBeenCalled();
  expect(ui.ai.createPracticeRecaps).not.toHaveBeenCalled();
  expect(ui.ai.refresh).not.toHaveBeenCalled();
});

it('shows device readiness directly and does not offer cloud when Nano is available', async () => {
  const ui = mount({ device: true });
  ui.bridge.introExtras(ui.panel);
  await vi.waitFor(() => expect(ui.panel.textContent).toContain(text.deviceReady));
  expect(ui.main.querySelector('dialog')).toBeNull();
  expect(ui.ai.refresh).not.toHaveBeenCalled();
});

it('does not open an agreement when cloud is configured but the gate is closed', async () => {
  const ui = mount({ cloud: false });
  ui.bridge.introExtras(ui.panel);
  await vi.waitFor(() => expect(ui.ai.refresh).toHaveBeenCalledOnce());
  expect(ui.main.querySelector('dialog')).toBeNull();
  expect(ui.panel.textContent).toBe('');
});

it('offers the gate-passed sheet once per practice with a safe initial focus and offers it in a new practice', async () => {
  const ui = mount();
  const dialog = await offer(ui);
  expect(dialog.textContent).toContain(text.agreementData);
  expect(dialog.textContent).toContain(text.agreementGoogle);
  expect(document.activeElement).toBe(ui.find(text.decline));
  ui.find(text.decline)!.click();
  await vi.waitFor(() => expect(ui.main.querySelector('dialog')).toBeNull());
  const nextPanel = ui.main.appendChild(document.createElement('section'));
  ui.bridge.introExtras(nextPanel);
  expect(nextPanel.textContent).toBe('');
  expect(ui.main.querySelector('dialog')).toBeNull();
  expect(ui.ai.refresh).toHaveBeenCalledOnce();
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  expect(ui.ai.createPracticeRecaps).toHaveBeenCalledWith(expect.any(Function), false);
  ui.bridge.onDestroy();
  const fresh = mount();
  expect((await offer(fresh)).open).toBe(true);
  fresh.bridge.onDestroy();
});

it('requires both eligibility answers and affirmative practice consent before the first Remote Config request', async () => {
  const ui = mount({ unconfirmed: true });
  const sheet = await offer(ui);
  const accept = ui.find(text.agree)!;
  expect(sheet.contains(ui.gate)).toBe(true);
  expect(accept.disabled).toBe(true);
  expect(ui.ai.refresh).not.toHaveBeenCalled();
  ui.eligible.mockReturnValue(true);
  ui.gate.dispatchEvent(new Event('change'));
  expect(accept.disabled).toBe(false);
  expect(ui.ai.refresh).not.toHaveBeenCalled();
  accept.click();
  await vi.waitFor(() => expect(ui.panel.textContent).toContain(text.agreed));
  expect(ui.save).toHaveBeenCalledOnce();
  expect(ui.ai.refresh).toHaveBeenCalledOnce();
});

it('passes only the line IDs, renders verified cloud provenance and keeps the exact sent text', async () => {
  const ui = mount();
  await offer(ui);
  ui.find(text.agree)!.click();
  expect(ui.panel.textContent).toContain(text.agreed);
  ui.runner.recap.mockResolvedValueOnce(cloudResult);
  const signal = new AbortController().signal;
  ui.recap.append(ui.rules);
  ui.bridge.onRecap(ui.recap, request, signal);
  await vi.waitFor(() => expect(ui.onSource).toHaveBeenLastCalledWith('in_cloud'));
  expect(ui.ai.createPracticeRecaps).toHaveBeenCalledWith(expect.any(Function), true);
  expect(ui.runner.recap).toHaveBeenCalledExactlyOnceWith(request.lineIds, undefined, signal);
  expect(ui.recap.firstElementChild).toBe(ui.rules);
  expect(ui.rules.textContent).toBe('Rules ordering');
  expect(ui.recap.textContent).toContain('Fictional Alias, could you check the report?');
  expect(ui.recap.textContent).toContain(copy.originalWords);
  expect(ui.recap.querySelector('.practice-ai-provenance')?.textContent).toBe(text.cloudSource);
  expect(ui.recap.querySelector('.source-badge')?.textContent).toBe(text.cloudSource);
  expect(ui.recap.querySelector('h3')?.textContent).toBe(text.fictionalRecap);
  const sent = ui.recap.querySelector('.practice-recap-sent');
  expect(sent?.querySelector('summary')?.textContent).toBe(text.whatWasSent);
  expect([...sent!.querySelectorAll('pre')].map((part) => part.textContent))
    .toEqual([cloudResult.sentText, cloudResult.sentInstruction]);
  expect(sent?.querySelector('pre')?.textContent).not.toContain('Fictional Alias');
});

it('revokes this practice agreement and ignores a stale response', async () => {
  const ui = mount();
  await offer(ui);
  ui.find(text.agree)!.click();
  let resolve: (result: PracticeRecapResult) => void = () => {};
  ui.runner.recap.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  ui.find(text.revoke)!.click();
  expect(ui.runner.close).toHaveBeenCalledOnce();
  expect(ui.panel.textContent).toBe('');
  resolve(cloudResult);
  await Promise.resolve();
  expect(ui.recap.children).toHaveLength(0);
  expect(ui.onSource).toHaveBeenLastCalledWith('rules');
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  expect(ui.ai.createPracticeRecaps).toHaveBeenLastCalledWith(expect.any(Function), false);
});

it('closes agreement and prevents updates across a destroyed practice', async () => {
  const ui = mount();
  const dialog = await offer(ui);
  ui.bridge.onDestroy();
  expect(dialog.open).toBe(false);
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  expect(ui.ai.createPracticeRecaps).not.toHaveBeenCalled();
});

it('keeps rules visible and hides cloud output without an exact disclosure even with agreement', async () => {
  const ui = mount();
  await offer(ui);
  ui.find(text.agree)!.click();
  ui.runner.recap.mockResolvedValueOnce({ ...cloudResult, sentText: undefined });
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  await Promise.resolve();
  expect(ui.onSource).toHaveBeenLastCalledWith('rules');
  expect(ui.recap.children).toHaveLength(0);
  expect(ui.rules.textContent).toBe('Rules ordering');
});

it('does not label a result as cloud without agreement and renders a verified device result', async () => {
  const ui = mount({ device: true });
  ui.runner.recap.mockResolvedValueOnce(cloudResult).mockResolvedValueOnce({
    source: 'on_device', lines: cloudResult.lines, glosses: [],
  });
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  await Promise.resolve();
  expect(ui.onSource).toHaveBeenLastCalledWith('rules');
  expect(ui.recap.children).toHaveLength(0);
  ui.bridge.onRecap(ui.recap, request, new AbortController().signal);
  await vi.waitFor(() => expect(ui.onSource).toHaveBeenLastCalledWith('on_device'));
  expect(ui.recap.querySelector('.source-badge')?.textContent).toBe(text.deviceSource);
  expect(ui.recap.querySelector('.practice-recap-sent')).toBeNull();
});
