import type { RowHelpRewrite } from '../ui/model-help';
import type { createAi, InferenceSource, PracticeRecapResult, PracticeRecaps, TwinSummary } from '../ai';
import type { Copy, Language } from '../i18n';
import { practiceRecapMessages } from '../i18n/practice-recap';
import { button, element } from '../ui/dom';
import { openDialog } from '../ui/overlays';
import { originalWords } from '../ui/pin-value';
import './recap-view.css';

export interface PracticeRecapRequest {
  lineIds: readonly string[];
  displayLines: readonly string[];
  reason: 'reveal' | 'rewind';
}

interface Options {
  copy: Copy;
  lang: Language;
  getName?: () => string;
  eligibility?: () => { field: HTMLElement; eligible(): boolean; save(): Promise<void> };
  ai: Pick<ReturnType<typeof createAi>, 'deviceAvailable' | 'status' | 'refresh' | 'createPracticeRecaps'>;
  getCurrentSummary: () => TwinSummary | null;
  onSource: (source: InferenceSource | 'rules') => void;
}

export function practiceRecapDisclosure(lang: Language, sentText: string, sentInstruction: string): HTMLDetailsElement {
  const t = practiceRecapMessages[lang];
  const disclosure = element('details', 'practice-recap-sent');
  const input = element('pre', 'payload', sentText);
  const instructions = element('pre', 'payload', sentInstruction);
  input.lang = instructions.lang = 'en';
  disclosure.append(element('summary', '', t.whatWasSent), element('p', '', t.fictionalInput), input,
    element('p', '', t.systemInstructions), instructions);
  return disclosure;
}

export function practiceRecapBridge({ copy, lang, getName, eligibility, ai, getCurrentSummary, onSource }: Options) {
  const t = practiceRecapMessages[lang];
  const listenerName = () => getName?.().trim() || 'Sam';
  const introControls = element('div', 'practice-recap-intro');
  const state = element('p', 'quiet');
  state.setAttribute('role', 'status');
  introControls.append(state);

  let disposed = false;
  let introStarted = false;
  let agreed = false;
  let agreement: HTMLDialogElement | undefined;
  let runner: PracticeRecaps | undefined;
  let recapVersion = 0;
  const sections = new WeakMap<HTMLElement, HTMLElement>();

  function setAgreement(value: boolean): void {
    agreed = value;
    recapVersion += 1;
    runner?.close();
    runner = undefined;
    state.textContent = agreed ? t.agreed : '';
    introControls.replaceChildren(state);
    if (agreed) introControls.append(button(t.revoke, () => {
      setAgreement(false);
      state.tabIndex = -1;
      state.focus();
    }, 'button link-button'));
  }

  async function offerAgreement(): Promise<void> {
    if (getCurrentSummary() === null) return;
    if (await ai.deviceAvailable('en')) {
      if (!disposed) state.textContent = t.deviceReady;
      return;
    }
    if (disposed || !introControls.isConnected || !ai.status().cloudConfigured) return;
    const gate = ai.status().cloudBlock === 'confirmation' ? eligibility?.() : undefined;
    if (!gate) {
      await ai.refresh();
      if (disposed || !introControls.isConnected || !ai.status().cloudAllowed) return;
      if (await ai.deviceAvailable('en')) {
        if (!disposed) state.textContent = t.deviceReady;
        return;
      }
    }
    if (disposed || !introControls.isConnected || !ai.status().online) return;

    const parent = introControls.closest('main') ?? introControls.parentElement;
    if (!parent) return;
    agreement = openDialog(parent, t.agreementTitle, (sheet) => {
      const actions = element('div', 'button-row');
      const decline = button(t.decline, () => sheet.close());
      decline.setAttribute('autofocus', '');
      const accept = button(t.agree, async () => {
        if (gate) {
          if (!gate.eligible()) return;
          accept.disabled = true;
          await gate.save();
          await ai.refresh();
        }
        if (!disposed && sheet.open && ai.status().cloudAllowed) setAgreement(true);
        if (sheet.open) sheet.close();
      }, 'button button-dark');
      if (gate) {
        accept.disabled = !gate.eligible();
        gate.field.addEventListener('change', () => { accept.disabled = !gate.eligible(); });
      }
      actions.append(decline, accept);
      sheet.append(element('p', '', t.agreementData), element('p', '', t.agreementGoogle));
      if (gate) sheet.append(gate.field);
      sheet.append(actions);
    });
    agreement.addEventListener('close', () => { agreement = undefined; }, { once: true });
  }

  function introExtras(container: HTMLElement): void {
    if (disposed) return;
    container.append(introControls);
    if (introStarted) return;
    introStarted = true;
    void offerAgreement().catch(() => {});
  }

  function badge(source: InferenceSource): HTMLSpanElement {
    const node = element('span', 'source-badge', source === 'on_device' ? t.deviceSource : t.cloudSource);
    node.dataset.source = source;
    return node;
  }

  function accepted(result: PracticeRecapResult, originals: readonly string[]): HTMLElement | null {
    if (!result.lines.length || (result.source === 'in_cloud' && (!agreed || !result.sentText || !result.sentInstruction))) return null;
    const section = element('section', 'practice-ai-recap');
    const description = result.source === 'on_device' ? t.rewritten : t.fictionalRecap;
    section.append(element('h3', '', description));
    const lines = element('ol', 'practice-ai-lines');
    for (const line of result.lines) {
      const original = originals[line.source];
      if (original === undefined) return null;
      const row = element('li');
      const text = line.text.replaceAll('{name}', listenerName);
      const provenance = element('p', 'practice-ai-provenance');
      provenance.append(badge(result.source));
      const rewritten = element('p', '', text);
      rewritten.lang = 'en';
      row.append(rewritten, provenance, originalWords(copy, [original], 'en'));
      lines.append(row);
    }
    section.append(lines);
    if (result.glosses.length) {
      const glosses = element('dl', 'practice-ai-glosses');
      for (const { term, plain } of result.glosses) {
        const item = element('div');
        const definition = element('dd');
        definition.append(element('span', '', plain), ' ', badge(result.source));
        definition.lang = 'en';
        item.append(element('dt', '', term), definition);
        glosses.append(item);
      }
      section.append(element('h4', '', t.glosses), glosses);
    }
    if (result.source === 'in_cloud' && result.sentText && result.sentInstruction) {
      section.append(practiceRecapDisclosure(lang, result.sentText, result.sentInstruction));
    }
    return section;
  }

  function onRecap(container: HTMLElement, { lineIds, displayLines }: PracticeRecapRequest, signal: AbortSignal): void {
    if (disposed || signal.aborted) return;
    const version = ++recapVersion;
    sections.get(container)?.remove();
    sections.delete(container);
    onSource('rules');
    if (!lineIds.length || lineIds.length !== displayLines.length || getCurrentSummary() === null) return;
    const originals = [...displayLines];
    runner ??= ai.createPracticeRecaps(getCurrentSummary, agreed);
    void runner.recap(lineIds, undefined, signal).then((result) => {
      if (!result || disposed || signal.aborted || !container.isConnected || version !== recapVersion) return;
      const section = accepted(result, originals);
      if (!section) return;
      container.append(section);
      sections.set(container, section);
      onSource(result.source);
    }).catch(() => {});
  }

  async function rewriteLine(id: string, signal?: AbortSignal): Promise<RowHelpRewrite | null> {
    if (disposed || signal?.aborted) return null;
    runner ??= ai.createPracticeRecaps(getCurrentSummary, agreed);
    const version = recapVersion;
    const result = await runner.recap([id], undefined, signal);
    if (!result || disposed || signal?.aborted || version !== recapVersion ||
        (result.source === 'in_cloud' && (!agreed || !result.sentText || !result.sentInstruction))) return null;
    const line = result.lines.find(({ source }) => source === 0);
    return line ? { text: line.text.replaceAll('{name}', listenerName), source: result.source,
      ...(result.sentText && result.sentInstruction ? { sentText: result.sentText, sentInstruction: result.sentInstruction } : {}) } : null;
  }

  function onDestroy(): void {
    if (disposed) return;
    disposed = true;
    recapVersion += 1;
    runner?.close();
    if (agreement?.open) agreement.close();
  }

  return { introExtras, onRecap, onDestroy, rewriteLine };
}
