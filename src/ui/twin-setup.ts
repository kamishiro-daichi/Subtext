import { lookupTermById, type TermEntry } from '../dict';
import type { Copy, Language } from '../i18n';
import { glance } from '../i18n/glance';
import { twinMessages } from '../i18n/twin';
import type { TwinEvent, TwinFeature, TwinState } from '../twin';
import { button, element } from './dom';
import { openDialog } from './overlays';
import './twin-setup.css';

type Calibration = Extract<TwinEvent, { type: 'calibrate' }>;
type LearningSettings = Extract<TwinEvent, { type: 'settings' }>;

const sources = {
  en: ['en:029', 'en:033', 'en:055', 'en:027', 'en:016', 'en:036', 'en:006', 'en:043', 'en:050'],
  ja: ['ja:029', 'ja:033', 'ja:071', 'ja:018', 'ja:036', 'ja:044', 'ja:006', 'ja:043', 'ja:050'],
} as const;

const setupFeatures = [
  'number', 'name', 'deadline', 'condition', 'correction', 'unknown_word', 'long_sentence',
] as const satisfies readonly TwinFeature[];

export function calibrationTerms(language: Language): TermEntry[] {
  return sources[language].flatMap((id) => lookupTermById(id)?.entry ?? []);
}

export interface CalibrationDraft {
  open: boolean;
  event: Calibration;
}

export function twinSetup(uiLanguage: Language, initialLanguage: Language, draft?: CalibrationDraft) {
  const copy = twinMessages[uiLanguage];
  const section = element('div', 'twin-setup');
  section.append(element('p', 'setup-help', copy.setupNotice));
  const details = element('details', 'twin-calibration');
  details.open = draft?.open ?? false;
  details.append(element('summary', '', copy.calibrationTitle));
  const wordCheck = element('fieldset', 'twin-word-check');
  const prior = element('fieldset', 'twin-prior');
  prior.append(element('legend', '', copy.priorTitle));
  const chosen = new Map<string, boolean>(draft?.event.words.map(({ id, known }) => [id, known]));
  const priorFeatures = new Set(draft?.event.priorFeatures);
  let conversationLanguage = initialLanguage;

  for (const feature of setupFeatures) {
    const label = element('label', 'check-row');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = priorFeatures.has(feature);
    input.addEventListener('change', () => {
      if (input.checked) priorFeatures.add(feature);
      else priorFeatures.delete(feature);
    });
    label.append(input, element('span', '', copy.featureLabels[feature]));
    prior.append(label);
  }

  function renderWords(): void {
    wordCheck.replaceChildren(element('legend', '', copy.wordCheckTitle));
    for (const term of calibrationTerms(conversationLanguage)) {
      const group = element('fieldset', 'twin-word-question');
      const name = element('legend', '', term.term);
      name.lang = conversationLanguage;
      group.append(name);
      for (const known of [true, false]) {
        const label = element('label', 'check-row');
        const input = element('input');
        input.type = 'radio';
        input.name = 'twin-word-' + term.id;
        input.checked = chosen.get(term.id) === known;
        input.addEventListener('change', () => {
          if (input.checked) chosen.set(term.id, known);
        });
        label.append(input, element('span', '', known ? copy.knownAnswer : copy.unsureAnswer));
        group.append(label);
      }
      wordCheck.append(group);
    }
  }
  renderWords();
  details.append(wordCheck, prior);
  section.append(details);

  return {
    section,
    setLanguage(language: Language): void {
      if (language === conversationLanguage) return;
      conversationLanguage = language;
      renderWords();
    },
    read(): CalibrationDraft {
      const words = calibrationTerms(conversationLanguage).flatMap(({ id, level }) => {
        const known = chosen.get(id);
        return known === undefined ? [] : [{ id, level, known }];
      });
      return { open: details.open, event: { type: 'calibrate', words, priorFeatures: [...priorFeatures] } };
    },
  };
}

export function profileWordCheck(lang: Language, spoken: Language, twin: TwinState, change: (event: Calibration) => Promise<void>): HTMLElement {
  const { section, read } = twinSetup(lang, spoken, {
    open: false,
    event: { type: 'calibrate', words: [], priorFeatures: setupFeatures.filter((feature) => twin.features[feature].prior) },
  });
  const details = section.querySelector('details')!;
  const summary = details.querySelector('summary')!;
  summary.textContent = glance[lang].check;
  summary.dataset.twinFocus = 'word-check';
  const submit = button(glance[lang].done, async () => {
    submit.disabled = true;
    await change(read().event);
    details.open = false;
    submit.disabled = false;
    details.querySelector('summary')?.focus();
  });
  details.append(submit);
  return details;
}

interface TwinSettingsOptions {
  lang: Language;
  copy: Copy;
  state: Pick<TwinState, 'enabled' | 'paused'>;
  change(event: LearningSettings): Promise<void>;
  openProfile?(opener: HTMLElement): void;
}

export function twinSettings({ lang, copy, state, change, openProfile }: TwinSettingsOptions): HTMLElement {
  const labels = twinMessages[lang];
  const section = element('fieldset', 'settings-section twin-settings');
  section.append(element('legend', '', labels.listeningTwin));
  const status = element('p', 'quiet');
  status.setAttribute('role', 'status');
  status.hidden = true;
  const enabled = control(labels.learn, state.enabled);
  const paused = control(labels.pause, state.paused);
  paused.input.disabled = !enabled.input.checked;

  async function update(input: HTMLInputElement, event: LearningSettings): Promise<void> {
    enabled.input.disabled = paused.input.disabled = true;
    status.hidden = true;
    try {
      await change(event);
    } catch {
      input.checked = !input.checked;
      status.textContent = labels.saveFailed;
      status.hidden = false;
    } finally {
      enabled.input.disabled = false;
      paused.input.disabled = !enabled.input.checked;
    }
  }

  enabled.input.addEventListener('change', () => void update(enabled.input, { type: 'settings', enabled: enabled.input.checked }));
  paused.input.addEventListener('change', () => void update(paused.input, { type: 'settings', paused: paused.input.checked }));
  const profile = element('a', 'link-button', labels.howYouListen);
  profile.href = '#how-you-listen';
  profile.addEventListener('click', (event) => {
    if (openProfile && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    event.preventDefault();
    if (openProfile) {
      openProfile(profile);
      return;
    }
    openDialog(section, labels.howYouListen, (dialog) => {
      dialog.append(element('p', '', labels.setupNotice), button(copy.close, () => dialog.close()));
    }, profile);
  });
  section.append(enabled.label, paused.label, profile, status);
  return section;
}

function control(text: string, checked: boolean) {
  const label = element('label', 'check-row');
  const input = element('input');
  input.type = 'checkbox';
  input.checked = checked;
  label.append(input, element('span', '', text));
  return { label, input };
}
