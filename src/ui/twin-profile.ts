import { glance } from '../i18n/glance';
import { lookupTermById } from '../dict';
import type { Copy, Language } from '../i18n';
import { twinMessages } from '../i18n/twin';
import { memoryMessages } from '../i18n/memory';
import { twinProfileMessages } from '../i18n/twin-profile';
import { posteriorFor } from '../model/listener';
import { DIMENSIONS, type Dimension } from '../model/loads';
import { listenerStatements, type ListenerStatement, type ListenerStatementAction, type StatementDirection } from '../model/statements';
import {
  predictUnknown, twinSelfCheck,
  type TwinEvent, type TwinState, type WordState,
} from '../twin';
import { button, element } from './dom';
import { profileWordCheck } from './twin-setup';
import { confirmDialog } from './overlays';
import './twin-profile.css';

type Persona = 'Alex' | 'Mika';

function interpolate(template: string, values: Record<string, string>): string {
  return template.replace(/\{([a-z]+)\}/gu, (token, key: string) => values[key] ?? token);
}

export function describeListenerStatement(statement: ListenerStatement, lang: Language) {
  const copy = twinProfileMessages[lang];
  const count = new Intl.NumberFormat(lang);
  const values = { feature: copy.dimensionPhrase[statement.dimension] };
  const { directMisses, successes } = statement.evidence;
  if (statement.kind === 'strength') return {
    heading: copy.strengthHeading,
    text: interpolate(copy.strengthStatement, values),
    evidence: interpolate(copy.strengthEvidence, { count: count.format(successes) }),
  };
  const early = statement.kind === 'early';
  const evidence = directMisses === 0 ? copy.rewindEvidence : directMisses === 1 ? copy.oneReport
    : interpolate(copy.directEvidence, { count: count.format(directMisses) });
  return {
    heading: early ? copy.earlyHeading : copy.firmHeading,
    text: interpolate(early ? copy.earlyMixed : copy.firmStatement, values),
    evidence,
  };
}

interface TwinProfileOptions {
  lang: Language;
  copy: Copy;
  state(): TwinState;
  change(event: TwinEvent): Promise<void>;
  deleteTwin(): Promise<void>;
  openGrowth?(): void;
  spoken?: Language;
  persona?: Persona;
  embedded?: boolean;
}

const states = ['unknown', 'learning', 'known'] as const;

export function twinProfile({ lang, copy, state, change, deleteTwin, openGrowth, spoken, persona, embedded = false }: TwinProfileOptions): HTMLElement {
  const messages = twinProfileMessages[lang];
  const common = twinMessages[lang];
  const profile = element(embedded ? 'section' : 'main', 'twin');
  const header = element('header', 'twin-head');
  if (!embedded) header.append(element('h1', '', common.howYouListen));
  else profile.setAttribute('aria-label', common.howYouListen);
  const about = element('details', 'more');
  about.append(element('summary', '', glance[lang].how), element('p', '', persona ? messages.fictional : messages.intro));
  const evidenceList = element('dl', 'profile-evidence');
  about.append(evidenceList);
  header.append(about);
  function basis(subject: string, evidence: string): void {
    evidenceList.append(element('dt', '', subject), element('dd', '', evidence));
  }
  const content = element('div');
  const notice = element('p', 'twin-status');
  notice.hidden = true;
  notice.setAttribute('role', 'status');
  profile.append(header, content, notice);
  let busy = false;

  function status(message: string): void {
    notice.hidden = false;
    notice.textContent = message;
  }

  async function commit(action: () => Promise<void>, restore?: string): Promise<void> {
    if (busy || persona) return;
    busy = true;
    notice.hidden = true;
    profile.setAttribute('aria-busy', 'true');
    try {
      await action();
      paint();
      if (profile.isConnected && restore) {
        const target = [...profile.querySelectorAll<HTMLElement>('[data-twin-focus]')]
          .find((node) => node.dataset.twinFocus === restore);
        (target ?? profile.querySelector<HTMLElement>('.twin-section h2'))?.focus({ preventScroll: true });
      }
    } catch {
      paint();
      status(common.saveFailed);
    } finally {
      busy = false;
      profile.removeAttribute('aria-busy');
    }
  }

  function section(title: string) {
    const node = element('section', 'twin-section');
    const heading = element('h2', '', title);
    heading.tabIndex = -1;
    node.append(heading);
    return node;
  }

  function renderStatements(twin: TwinState): HTMLElement {
    const group = section(messages.statements);
    const posterior = posteriorFor(twin);
    if (persona) {
      for (const dimension of DIMENSIONS) {
        if (posterior.means[dimension] <= 0) continue;
        const row = element('div', 'statement');
        const feature = messages.dimensionPhrase[dimension];
        const sentence = interpolate(messages.personaStatement, { persona, feature });
        row.append(element('p', '', sentence));
        basis(sentence, messages.fromDemo);
        group.append(row);
      }
      return group;
    }

    const statements = listenerStatements(posterior);
    for (const statement of statements) {
      const row = element('div', 'statement');
      const { heading, text, evidence } = describeListenerStatement(statement, lang);
      row.dataset.statement = statement.kind;
      const direction = statement.kind === 'strength' ? 'strength' : 'weakness';
      const actions = element('div', 'statement-actions');
      actions.append(
        statementButton(statement.dimension, direction, 'confirm', statement.confirmed),
        statementButton(statement.dimension, direction, 'suppress'),
        statementButton(statement.dimension, direction, 'forget'),
      );
      row.append(element('small', '', heading), element('p', '', text), actions);
      basis(text, evidence);
      group.append(row);
    }

    for (const dimension of DIMENSIONS) {
      const feature = messages.dimensionPhrase[dimension];
      for (const direction of ['weakness', 'strength'] as const) {
        if (posterior.feedback[dimension][direction] !== -1) continue;
        const row = element('div', 'statement');
        const text = direction === 'strength' ? messages.strengthSuppressed : messages.disabledStatement;
        row.append(element('p', '', interpolate(text, { feature })), statementButton(dimension, direction, 'forget'));
        group.append(row);
      }
      if (posterior.setup[dimension] && posterior.feedback[dimension].weakness !== -1 &&
          !statements.some((statement) => statement.dimension === dimension && statement.kind !== 'strength')) {
        const row = element('div', 'statement');
        const actions = element('div', 'statement-actions');
        actions.append(statementButton(dimension, 'weakness', 'suppress'), statementButton(dimension, 'weakness', 'forget'));
        const sentence = interpolate(messages.setupStatement, { feature });
        row.append(element('p', '', sentence), actions);
        basis(sentence, messages.fromSetup);
        group.append(row);
      }
    }
    if (!group.querySelector('.statement')) group.append(element('p', 'quiet', messages.noStatements));
    return group;
  }

  function statementButton(
    dimension: Dimension, direction: StatementDirection, action: ListenerStatementAction, confirmed = false,
  ) {
    const focus = [dimension, direction, action].join('-');
    const control = button(messages[action], () => commit(() => change({ type: 'listener-statement', dimension, direction, action }), focus),
      'button');
    control.dataset.twinFocus = focus;
    if (action === 'confirm') control.setAttribute('aria-pressed', String(confirmed));
    return control;
  }

  function renderWords(twin: TwinState): HTMLElement {
    const group = section(messages.words);
    const lists = element('div', 'wordlists');
    const number = new Intl.NumberFormat(lang);
    const words = Object.entries(twin.words).flatMap(([id, info]) => {
      const definition = lookupTermById(id);
      if (!definition || !info) return [];
      const status = info.state ?? (predictUnknown(twin, id, definition.entry.level) ? 'unknown' : undefined);
      return status ? [{ ...definition, info, status }] : [];
    }).sort((left, right) => left.entry.term.localeCompare(right.entry.term, lang));

    for (const wordState of states) {
      const column = element('div');
      column.append(element('h3', '', messages.wordLabels[wordState]));
      const list = element('ul');
      for (const { entry, language, info } of words.filter(({ status }) => status === wordState)) {
        const row = element('li', 'twin-word');
        const term = element('span', '', entry.term);
        term.lang = language;
        row.append(term);
        basis(entry.term, persona ? messages.fromDemo : info.source
          ? interpolate(messages.wordSources[info.source], { count: number.format(info.seenSessions.length) })
          : messages.newWordSource);
        if (!persona) row.append(wordStateControl(entry.id, entry.term, wordState));
        list.append(row);
      }
      column.append(list.childElementCount ? list : element('p', 'quiet', messages.noWords));
      lists.append(column);
    }
    group.append(lists);
    return group;
  }

  function wordStateControl(id: string, term: string, current: WordState) {
    const details = element('details', 'twin-word-edit');
    const summary = element('summary', '', messages.editWord);
    const label = interpolate(messages.wordChange, { word: term });
    summary.dataset.twinFocus = id;
    summary.setAttribute('aria-label', label);
    const select = element('select', 'twin-word-state');
    select.setAttribute('aria-label', label);
    for (const wordState of states) {
      const option = element('option', '', messages.wordLabels[wordState]);
      option.value = wordState;
      select.append(option);
    }
    select.value = current;
    select.addEventListener('change', () => {
      const wordState = states.find((option) => option === select.value);
      if (wordState) void commit(() => change({ type: 'word-correction', termId: id, state: wordState }), id);
    });
    details.append(summary, select);
    return details;
  }

  function renderSelfCheck(twin: TwinState): HTMLElement | undefined {
    const check = twinSelfCheck(twin);
    if (persona || !check) return undefined;
    const group = section(messages.selfCheck);
    const format = new Intl.NumberFormat(lang);
    const figures = {
      flagged: format.format(check.flaggedLines), asked: format.format(check.askedLines), overlap: format.format(check.flaggedAsked),
    };
    const sentences = [messages.precision, messages.recall];
    for (const sentence of sentences) {
      const line = element('p');
      for (const part of sentence.split(/(\{[a-z]+\})/gu)) {
        const token = part.match(/^\{([a-z]+)\}$/u)?.[1] as keyof typeof figures | undefined;
        line.append(token ? element('strong', 'figure', figures[token]) : part);
      }
      group.append(line);
    }
    return group;
  }

  function renderControls(twin: TwinState): HTMLElement {
    const controls = element('div', 'twin-controls');
    const label = element('label', 'check-row');
    const pause = element('input');
    pause.type = 'checkbox';
    pause.checked = twin.paused;
    pause.disabled = !twin.enabled;
    pause.dataset.twinFocus = 'pause';
    label.append(pause, element('span', '', common.pause));
    pause.addEventListener('change', () => void commit(() => change({ type: 'settings', paused: pause.checked }), 'pause'));
    const exportControl = button(messages.export, () => {
      try {
        downloadTwin(profile, state());
      } catch {
        status(messages.exportFailed);
      }
    });
    const remove = button(messages.delete, async () => {
      if (!await confirmDialog(profile, {
        title: messages.delete, message: messages.confirmDelete, confirmLabel: messages.delete, cancelLabel: copy.cancel,
      }, remove)) return;
      await commit(async () => {
        await deleteTwin();
        status(messages.deleted);
      }, 'delete');
    }, 'button link-button');
    remove.dataset.twinFocus = 'delete';
    controls.append(label, exportControl, remove);
    if (openGrowth) controls.append(button(memoryMessages[lang].title, openGrowth, 'button link-button'));
    return controls;
  }

  function paint(): void {
    const twin = state();
    evidenceList.replaceChildren();
    content.replaceChildren(renderStatements(twin), renderWords(twin));
    const check = renderSelfCheck(twin);
    about.querySelector('.twin-section')?.remove();
    if (check) about.append(check);
    if (!persona) {
      content.append(renderControls(twin));
      if (spoken && twin.enabled && !twin.paused) {
        content.append(profileWordCheck(lang, spoken, twin, (event) => commit(() => change(event), 'word-check')));
      }
    }
  }
  paint();
  return profile;
}

function downloadTwin(container: HTMLElement, twin: TwinState): void {
  const data = new Blob([JSON.stringify(twin, null, 2) + '\n'], { type: 'application/json' });
  const href = URL.createObjectURL(data);
  const link = element('a');
  link.href = href;
  link.download = 'subtext-listening-twin.json';
  link.hidden = true;
  container.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 0);
  }
}
