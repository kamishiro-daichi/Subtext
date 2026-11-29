import { prepareCloudReview, type AiResult, type CloudBlock, type CloudReview } from '../ai';
import { findTermSpans } from '../dict';
import type { Copy, Language } from '../i18n';
import { tryVerifiedRewrite, verifyRewrite } from '../intent';
import type { RuleContext } from '../rules';
import { pasteSamples } from '../i18n/paste-sample';
import { button, element } from './dom';
import { messagePins } from './message-analysis';
import { openDialog } from './overlays';
import { appendPinValue, kindLabel, presentPin, sourceLabel } from './pin-value';
import './paste.css';

interface PasteOptions {
  copy: Copy;
  lang: Language;
  uiLanguage: Language;
  context: RuleContext;
  bullets: boolean;
  annotateHardWords: boolean;
  ownDevice: (text: string) => Promise<AiResult | null>;
  ownCloud: (review: CloudReview) => Promise<AiResult | null>;
  deviceAvailable: () => Promise<boolean>;
  cloudBlock: () => Promise<CloudBlock | null>;
  openSettings: () => void;
  onSource: (source: string) => void;
  onTerm: (term: string, opener: HTMLButtonElement) => void;
}

export function pasteView(options: PasteOptions): HTMLElement {
  const { copy, lang } = options;
  const main = element('main', 'page narrow-page paste-view');
  const title = element('h1', '', copy.readMessage);
  const form = element('form', 'plain-form');
  const label = element('label', 'field-label', copy.messageLabel);
  const draft = element('textarea');
  draft.id = 'paste-message';
  draft.rows = 7;
  draft.maxLength = 6000;
  draft.required = true;
  label.htmlFor = draft.id;
  const own = element('input');
  own.type = 'checkbox';
  own.id = 'paste-own';
  const ownLabel = element('label', 'check-row');
  ownLabel.htmlFor = own.id;
  ownLabel.append(own, element('span', '', copy.ownText));
  const controls = element('div', 'button-row');
  const read = element('button', 'button', copy.readAction);
  read.type = 'submit';
  const rewrite = button(copy.rewriteAction, () => void rewriteLocal(), 'button primary');
  rewrite.disabled = true;
  // A fictional message, so a first visit shows the result without pasting anything private.
  const sample = button(copy.pasteSample, () => {
    draft.value = pasteSamples[lang];
    own.checked = false;
    invalidate();
    showRules(draft.value);
  }, 'link-button paste-sample');
  controls.append(read, rewrite, sample);
  form.append(label, draft, ownLabel, controls);

  const original = element('section', 'analysis-result');
  const result = element('section', 'analysis-result');
  const rewriteResult = element('section', 'analysis-result');
  const status = element('p', 'status');
  status.setAttribute('role', 'status');
  status.hidden = true;
  main.append(title, form, original, result, rewriteResult, status);
  let generation = 0;
  let busy = false;

  function setStatus(message: string): void {
    status.textContent = message;
    status.hidden = !message;
  }

  function controlsForDraft(): void {
    rewrite.disabled = busy || !own.checked || !draft.value.trim();
  }

  function invalidate(): void {
    generation++;
    busy = false;
    original.replaceChildren();
    result.replaceChildren();
    rewriteResult.replaceChildren();
    setStatus('');
    options.onSource('rules');
    controlsForDraft();
  }
  draft.addEventListener('input', invalidate);
  own.addEventListener('change', invalidate);

  function appendTermText(preview: HTMLElement, text: string): void {
    preview.lang = lang;
    let offset = 0;
    for (const { entry, start, end } of findTermSpans(text, lang)) {
      const trigger = button(text.slice(start, end), () => options.onTerm(entry.term, trigger), 'term term-inline');
      trigger.setAttribute('aria-haspopup', 'dialog');
      preview.append(text.slice(offset, start), trigger);
      offset = end;
    }
    preview.append(text.slice(offset));
  }

  function showRules(text: string): void {
    const context = { ...options.context, now: options.context.now ?? new Date() };
    const preview = element('p', 'pasted-original');
    appendTermText(preview, text);
    original.replaceChildren(element('h2', '', copy.originalWords), preview);

    const pins = messagePins(text, lang, context);
    const list = element('ul', 'analysis-list');
    for (const [index, pin] of pins.entries()) {
      const row = element('li');
      const content = element('div');
      const value = presentPin({ ...pin, id: String(index), at: context.now.getTime() }, lang);
      appendPinValue(content, value, copy, options.uiLanguage, { language: lang });
      row.append(element('strong', '', kindLabel(copy, pin.kind)), content);
      list.append(row);
    }
    result.replaceChildren(
      element('h2', '', copy.messageIntents),
      pins.length ? list : element('p', 'quiet', copy.noPins),
    );
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (draft.value.trim()) showRules(draft.value);
  });

  function showRewrite(lines: readonly string[], source: string): void {
    const notes = element(options.bullets ? 'ul' : 'div', 'rewrite-lines');
    for (const line of lines) {
      const row = element(options.bullets ? 'li' : 'p');
      if (options.annotateHardWords) appendTermText(row, line);
      else row.textContent = line;
      notes.append(row);
    }
    rewriteResult.replaceChildren(
      element('h2', '', copy.rewriteResult),
      element('p', 'ai-detail', `${copy.aiAdjusted} (${sourceLabel(copy, source)})`),
      notes,
    );
    options.onSource(source);
    setStatus(copy.intentPass);
  }

  function stillCurrent(version: number, text: string): boolean {
    return version === generation && main.isConnected && own.checked && draft.value === text;
  }

  async function rewriteLocal(): Promise<void> {
    if (busy || !own.checked || !draft.value.trim()) return;
    const current = ++generation;
    const text = draft.value;
    busy = true;
    controlsForDraft();
    showRules(text);
    rewriteResult.replaceChildren();
    options.onSource('rules');
    setStatus(copy.rewriteChecking);
    const context = { ...options.context, now: options.context.now ?? new Date() };
    const tried = await tryVerifiedRewrite(
      text, lang, () => stillCurrent(current, text) ? options.ownDevice(text) : Promise.resolve(null), context,
    );
    if (!stillCurrent(current, text)) return;
    if (tried.status === 'pass') {
      busy = false;
      controlsForDraft();
      showRewrite(tried.lines, tried.result.source);
      return;
    }
    const [deviceAvailable, cloudBlock] = await Promise.all([options.deviceAvailable(), options.cloudBlock()]);
    if (!stillCurrent(current, text)) return;
    busy = false;
    controlsForDraft();
    setStatus(tried.status === 'fail' ? copy.intentFail : deviceAvailable ? copy.rewriteDeviceUnavailable : copy.rewriteDeviceUnsupported);
    const review = cloudBlock === null ? prepareCloudReview(text) : null;
    if (review) {
      const trigger = button(copy.reviewCloud, () => consent(review, current, text, trigger));
      trigger.setAttribute('aria-haspopup', 'dialog');
      rewriteResult.append(trigger);
    } else if (cloudBlock) {
      showCloudBlock(cloudBlock);
    } else {
      rewriteResult.append(element('p', 'quiet', copy.cloudReviewUnavailable));
    }
  }

  function showCloudBlock(block: CloudBlock): void {
    const messages: Record<CloudBlock, string> = {
      offline: copy.rewriteOffline, quota: copy.rewriteQuota,
      confirmation: copy.rewriteCloudUnconfirmed, disabled: copy.rewriteCloudDisabled,
    };
    rewriteResult.replaceChildren(element('p', 'quiet', messages[block]));
    if (block === 'confirmation') rewriteResult.append(button(copy.settings, options.openSettings));
  }

  function consent(review: CloudReview, version: number, text: string, opener: HTMLButtonElement): void {
    if (!stillCurrent(version, text)) return;
    const dialog = openDialog(main, copy.consentTitle, (sheet) => {
      const sample = element('pre', 'payload', review.text);
      const attest = element('input');
      attest.type = 'checkbox';
      attest.id = 'consent-attest';
      const attestation = element('label', 'check-row');
      attestation.htmlFor = attest.id;
      attestation.append(attest, element('span', '', copy.consentAttest));
      const actions = element('div', 'button-row');
      const send = button(copy.consentSend, async () => {
        if (!attest.checked || !stillCurrent(version, text)) return;
        sheet.close();
        rewriteResult.replaceChildren();
        busy = true;
        controlsForDraft();
        setStatus(copy.rewriteChecking);
        const response = await options.ownCloud(review);
        if (!stillCurrent(version, text)) return;
        if (response) {
          const lines = verifyRewrite(response.text, review.text, lang, { ...options.context, now: options.context.now ?? new Date() });
          if (lines) showRewrite(lines, response.source);
          else setStatus(copy.intentFail);
        } else {
          const block = await options.cloudBlock();
          if (!stillCurrent(version, text)) return;
          setStatus(block ? '' : copy.cloudCallUnavailable);
          if (block) showCloudBlock(block);
        }
        busy = false;
        controlsForDraft();
      }, 'button primary');
      send.disabled = true;
      attest.addEventListener('change', () => { send.disabled = !attest.checked; });
      actions.append(button(copy.cancel, () => sheet.close()), send);
      sheet.append(element('p', '', copy.consentTerms), sample, attestation, actions);
    }, opener);
    dialog.classList.add('consent-sheet');
  }

  return main;
}
