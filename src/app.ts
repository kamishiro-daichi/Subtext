import { waterline } from './ui/waterline';
import { nextBacklog, posteriorFor } from './model/listener';
import { ListenerHistory, type ListenerFrame } from './model/history';
import { listenerStatements } from './model/statements';
import { lineLoads } from './model/loads';
import { createAi } from './ai';
import { translationControls } from './ui/translation';
import { translationMessages } from './i18n/translation';
import { practiceScripts } from './practice/script';
import { DEMO_LINES, DEMO_LISTENER } from './demo';
import { findTerms, lookupTerm, lookupTermById } from './dict';
import { APP_NAME, messages, type Copy, type Language } from './i18n';
import { twinMessages } from './i18n/twin';
import { MeetingSession } from './meeting';
import { createMeetingInput } from './meeting/input';
import { setOfflineFontLanguages } from './offline';
import { installSpeech, speechAvailability, type SpeechAvailability, type SpeechError } from './speech';
import { defaultSettings, store, withoutRecordListening, type MeetingRecord, type Settings, type WordEntry } from './store';
import { button, element } from './ui/dom';
import { checkbox, selectLanguage, textField } from './ui/fields';
import { hintView } from './ui/hint';
import { liveView, sourceLabel, type LivePartTarget } from './ui/live';
import { confirmDialog, openDialog, sourceDialog } from './ui/overlays';
import { pasteView } from './ui/paste';
import type { WordsRow } from './ui/pin-value';
import { conversationMemo } from './ui/conversation-memo';
import { recordsView, recordText } from './ui/records';
import { recallCard, startTool } from './ui/start-parts';
import { startScene } from './ui/start-scene';
import type { TranslationLanguage } from './ai/guard';
import { openTermSheet } from './ui/term-sheet';
import { createToastRegion, type ToastOptions } from './ui/toast';
import { twinProfile } from './ui/twin-profile';
import { twinSettings } from './ui/twin-setup';

import { createTwin, updateTwin, twinLine, type TwinEvent, type TwinLine } from './twin';
import { predictUnknown } from './twin';
import { lineAdvice } from './ui/twin-lines';
import { practiceSource } from './practice/script';
import { hasWordsRow, modelRowHelp, type RowHelp, type RowHelpRewrite } from './ui/model-help';
import { helpMessages } from './i18n/help';
import { personaSwitch } from './ui/persona-switch';
import { personaTwin, type Listener } from './twin/personas';
import { recordAdvice } from './twin/record';
import { listenerSummary } from './twin/summary';
import { ListeningHistory } from './twin/session';

import { practiceRecapBridge } from './practice/recap-view';
import { playPractice, practiceName } from './practice/voices';
import { glance } from './i18n/glance';
import { practiceNavigation } from './i18n/practice-navigation';
import { featureEstimate } from './twin';

import { memoryMessages } from './i18n/memory';
import { growthPage, notePrompt } from './ui/growth';
import { growthZone } from './ui/growth-zone';
import { comfortRadii, ConversationMoments, memoryText, momentAxes, momentKind, type ConversationMemory, type MomentEvidence } from './model/memory';
import { HELP_TARGETS, chooseHelp, lineStakes } from './model/help';

type Screen = 'start' | 'notice' | 'live' | 'interpreter' | 'records' | 'hint' | 'paste' | 'settings' | 'twin' | 'practice' | 'growth' | 'memo';

export function mount(root: HTMLElement): void {
  let settings = defaultSettings();
  let twin = createTwin();
  let twinRevision = 0;
  let learningGeneration = 0;
  let discardListenerObservations: (() => void) | undefined;
  async function changeTwin(event: TwinEvent): Promise<void> {
    const next = updateTwin(twin, event);
    if (next === twin) return;
    twin = next;
    const revision = ++twinRevision;
    try {
      const saved = await store.updateTwin(event);
      if (revision === twinRevision) twin = saved;
    } catch {
      storageWarning = true;
      status(copy().storageUnavailable, { kind: 'error' });
    }
  }
  function learnTerm(term: string, lang: Language, stage: 'opened' | 'second' | 'meaning'): void {
    const entry = lookupTerm(term, lang);
    if (entry) void changeTwin({ type: 'hint', termId: entry.id, stage });
  }
  let records: MeetingRecord[] = [];
  async function deleteListeningData(): Promise<void> {
    learningGeneration++;
    discardListenerObservations?.();
    const reset = await store.deleteTwin();
    ++twinRevision;
    twin = reset;
    records = records.map(withoutRecordListening);
  }
  let words: WordEntry[] = [];
  let storageWarning = false;
  let leaveScreen: (() => void) | undefined;
  let badge: HTMLElement | undefined;
  let detachSourceLayout: (() => void) | undefined;
  let lastSource = 'rules';
  const ai = createAi(() => ({
    adult: settings.ageConfirmed, outsideRestrictedRegion: settings.regionConfirmed,
  }), DEMO_LINES);

  const copy = (): Copy => messages[settings.uiLanguage];
  const toasts = createToastRegion(() => copy().dismiss);
  const preferences = () => ({
    shortLines: settings.shortLines, bullets: settings.bullets, annotateHardWords: settings.annotateHardWords,
  });
  const context = () => ({
    ownName: settings.ownName || undefined, registeredNames: settings.registeredNames,
  });

  function source(value: string): void {
    lastSource = value;
    if (!badge) return;
    const label = sourceLabel(copy(), value);
    if (badge.textContent !== label) badge.textContent = label;
    badge.dataset.source = value;
  }

  function translation(from: Language, names: readonly string[] = []) {
    const lang = settings.uiLanguage;
    return translationControls(lang, from, lang === 'en' ? settings.myLanguage ?? 'en' : lang,
      { ownName: settings.ownName, registeredNames: [...settings.registeredNames, ...names] }, ai.translateDevice,
      () => source('on_device'));
  }

  function status(message: string, options?: ToastOptions): void {
    toasts.show(message, options);
  }

  function show(view: Screen, main: HTMLElement, focus = true): void {
    leaveScreen?.();
    leaveScreen = undefined;
    detachSourceLayout?.();
    detachSourceLayout = undefined;
    const t = copy();
    document.documentElement.lang = settings.uiLanguage;
    main.id = 'main-content';
    if (!main.hasAttribute('tabindex')) main.tabIndex = -1;
    const skip = element('a', 'skip-link', t.skipToContent);
    skip.href = '#main-content';
    const header = element('header', 'topbar');
    const lockNav = view === 'live' || view === 'interpreter' || view === 'practice' || view === 'notice' || view === 'memo';
    const brand = lockNav ? element('span', 'brand', APP_NAME) : button(APP_NAME, start, 'brand');
    header.append(brand);
    const sourceButton = button('', () => {
      sourceDialog(root, t, sourceLabel(t, lastSource), sourceButton);
    }, 'source source-badge');
    sourceButton.setAttribute('aria-haspopup', 'dialog');
    badge = sourceButton;
    const right = element('div', 'header-actions');
    right.append(badge);
    source(lastSource);
    if (!lockNav) {
      const nav = element('nav', 'header-nav');
      nav.setAttribute('aria-label', t.mainNavigation);
      if (view !== 'growth') nav.append(button(memoryMessages[settings.uiLanguage].link, showGrowth, 'link-button header-link'));
      if (view !== 'twin') nav.append(button(twinMessages[settings.uiLanguage].howYouListen, () => showTwinProfile(), 'link-button header-link'));
      if (view !== 'settings') nav.append(button(t.settings, () => settingsView(), 'link-button header-link'));
      if (view !== 'records') nav.append(button(t.records, () => showRecords(), 'button header-records'));
      const more = view === 'start' && main.querySelector('.start-more');
      if (more) more.append(nav);
      else right.append(nav);
    }
    header.append(right);
    root.replaceChildren(skip, header, main, toasts.element);
    if (view === 'live' || view === 'practice') {
      const mobile = window.matchMedia('(max-width: 47.99rem)');
      const placeSource = () => {
        const sessionHeader = mobile.matches ? main.querySelector('.session') : null;
        const target = sessionHeader ?? right;
        if (sourceButton.parentElement === target) return;
        const hadFocus = document.activeElement === sourceButton;
        if (sessionHeader) sessionHeader.querySelector('h1')?.after(sourceButton);
        else right.prepend(sourceButton);
        if (hadFocus) sourceButton.focus({ preventScroll: true });
      };
      placeSource();
      mobile.addEventListener('change', placeSource);
      // The recording enters and leaves live playback without replacing its main landmark.
      const phases = view === 'practice' ? new MutationObserver(placeSource) : undefined;
      phases?.observe(main, {childList: true});
      detachSourceLayout = () => {
        mobile.removeEventListener('change', placeSource);
        phases?.disconnect();
      };
    }
    if (storageWarning) status(t.storageUnavailable, { kind: 'error' });
    if (focus) {
      const heading = main.querySelector<HTMLElement>('h1');
      if (heading) heading.tabIndex = -1;
      (heading ?? main).focus();
    }
  }

  function applyDevicePreferences(): void {
    document.documentElement.dataset.text = settings.textSize;
    setOfflineFontLanguages(settings.uiLanguage, settings.conversationLanguage);
  }

  async function saveSettings(next: Settings): Promise<void> {
    settings = next;
    applyDevicePreferences();
    try {
      await store.setSettings(next);
      storageWarning = false;
    } catch {
      storageWarning = true;
    }
  }

  function settingsView(): void {
    const base = settings;
    const t = copy();
    const main = element('main', 'page narrow-page settings-view');
    const heading = element('h1', '', t.settings);
    main.append(heading);
    const interfaceLang = selectLanguage(t.appLanguage, 'ui-language', base.uiLanguage);
    const meetingLang = selectLanguage(t.conversationLanguage, 'conversation-language', base.conversationLanguage);
    const translations = translationMessages[base.uiLanguage];
    const myLanguage = selectLanguage<TranslationLanguage>(translations.setting, 'my-language', base.myLanguage ?? 'en', translations.names);
    const updateMyLanguage = () => { myLanguage.field.hidden = interfaceLang.value() !== 'en'; };
    updateMyLanguage();
    interfaceLang.select.addEventListener('change', updateMyLanguage);
    const size = element('select');
    size.id = 'text-size';
    for (const [value, label] of [['normal', t.textNormal], ['large', t.textLarge]]) {
      const option = element('option', '', label);
      option.value = value;
      size.append(option);
    }
    size.value = base.textSize;
    const helpCopy = helpMessages[base.uiLanguage];
    const help = element('select');
    help.id = 'help-preference';
    for (const value of ['less', 'normal', 'more'] as const) {
      const option = element('option', '', helpCopy[value]);
      option.value = value;
      help.append(option);
    }
    help.value = base.help ?? 'normal';
    const age = checkbox(t.ageConfirmation, 'age-confirmation', base.ageConfirmed);
    const region = checkbox(t.regionConfirmation, 'region-confirmation', base.regionConfirmed);
    const gate = element('fieldset', 'settings-section');
    gate.append(element('legend', '', t.cloudEligibility), age.label, region.label);
    const ownName = textField(t.ownName, 'own-name', base.ownName, 60);
    const names = textField(t.registeredNames, 'registered-names', base.registeredNames.join(', '), 240);
    const keep = checkbox(t.keepTranscript, 'keep-transcript', base.keepTranscript);
    const short = checkbox(t.shortLines, 'short-lines', base.shortLines);
    const bullets = checkbox(t.bullets, 'bullets', base.bullets);
    const annotate = checkbox(t.annotate, 'annotate', base.annotateHardWords);
    const form = element('form', 'plain-form');
    const submit = element('button', 'button primary', t.saveSettings);
    submit.type = 'submit';
    const sizeField = element('div', 'field');
    const sizeLabel = element('label', 'field-label', t.textSize);
    sizeLabel.htmlFor = size.id;
    sizeField.append(sizeLabel, size);
    const helpField = element('div', 'field');
    const helpLabel = element('label', 'field-label', helpCopy.setting);
    helpLabel.htmlFor = help.id;
    helpField.append(helpLabel, help);
    form.append(interfaceLang.field, meetingLang.field, myLanguage.field, sizeField, helpField, gate);

    function readForm(): Settings {
      return {
        ...base, myLanguage: myLanguage.value(),
        initialized: true, uiLanguage: interfaceLang.value(), conversationLanguage: meetingLang.value(),
        textSize: size.value === 'large' ? 'large' : 'normal',
        help: help.value === 'less' || help.value === 'more' ? help.value : 'normal',
        ageConfirmed: age.input.checked, regionConfirmed: region.input.checked,
        ownName: ownName.input.value.trim(),
        registeredNames: [...new Set(names.input.value.split(/[,、]/).map((name) => name.trim()).filter(Boolean))],
        keepTranscript: keep.input.checked,
        shortLines: short.input.checked, bullets: bullets.input.checked, annotateHardWords: annotate.input.checked,
      };
    }

    const people = element('fieldset', 'settings-section');
    people.append(element('legend', '', t.localNames), ownName.field, names.field);
    const presentation = element('fieldset', 'settings-section');
    presentation.append(element('legend', '', t.rewritePreferences), short.label, bullets.label, annotate.label);
    form.append(people, element('div', 'settings-section', t.storageSection), keep.label, presentation);
    form.append(twinSettings({ lang: settings.uiLanguage, copy: t, state: twin, change: changeTwin,
      openProfile: () => showTwinProfile(),
    }));
    const formActions = element('div', 'button-row');
    formActions.append(submit, button(t.cancel, start));
    form.append(formActions);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      const next = readForm();
      await saveSettings(next);
      if (main.isConnected) start();
    });
    main.append(form);

    const configured = ai.status().configured;
    if (configured || import.meta.env.DEV) {
      const controls = element('section', 'settings-section settings-controls');
      controls.append(element('h2', '', t.aiSettings));
      const current = element('p', 'quiet');
      const updateCloud = () => {
        const s = ai.status();
        current.textContent = import.meta.env.DEV && !s.configured ? t.aiUnconfigured
          : s.quotaLimited ? t.cloudQuota
          : s.cloudAllowed ? t.cloudOn : t.cloudOff;
      };
      updateCloud();
      controls.append(current);
      if (configured) {
        const localStatus = element('p', 'status');
        localStatus.setAttribute('role', 'status');
        const prepare = button(t.prepareAi, async () => {
          prepare.disabled = true;
          localStatus.textContent = t.preparingAi;
          const available = await ai.prepare(meetingLang.value());
          localStatus.textContent = available ? t.preparedAi : t.unavailableAi;
          prepare.disabled = false;
        });
        prepare.disabled = true;
        void ai.warmSetup().then((ready) => {
          prepare.disabled = !ready;
          if (!ready) localStatus.textContent = t.unavailableAi;
        });
        controls.append(prepare, localStatus);
      }
      void ai.refresh().then(updateCloud);
      main.append(controls);
    }
    const erase = button(t.deleteEverything, async () => {
      if (!await confirmDialog(main, {
        title: t.deleteEverything, message: t.confirmEverything,
        confirmLabel: t.confirmDeleteEverything, cancelLabel: t.cancel,
      }, erase)) return;
      erase.disabled = true;
      try {
        await store.deleteEverything();
        ++twinRevision;
        twin = createTwin();
        settings = defaultSettings();
        applyDevicePreferences();
        lastSource = 'rules';
        records = [];
        words = [];
        storageWarning = false;
        start();
        status(copy().everythingDeleted);
      } catch {
        status(t.deleteFailed, { kind: 'error' });
        erase.disabled = false;
        erase.focus();
      }
    });
    const about = element('details', 'more');
    about.append(element('summary', '', glance[settings.uiLanguage].how),
      element('p', '', twinMessages[settings.uiLanguage].setupNotice), element('p', '', t.setupCloudHelp));
    main.append(about, element('hr'), erase);
    show('settings', main);
  }

  function start(focus = true): void {
    const t = copy();
    const main = element('main', 'start');
    const intro = element('section', 'start-intro');
    const title = element('h1', 'start-title', t.startTitle);
    const lead = element('p', 'start-lead', t.startLead);
    let speechState: SpeechAvailability | 'checking' = 'checking';
    let requestedReason = false;
    const launch = button(t.startConversation, async () => {
      if (speechState === 'available') notice();
      else {
        requestedReason = true;
        showSpeechStatus(speechState);
        if (speechState !== 'checking' && await updateSpeech(language.value(), false)) notice();
      }
    }, 'button btn-big');
    launch.id = 'start-listening';
    const demo = button(t.startDemo, () => runSession('demo'), 'link-button start-demo');
    const labels = practiceNavigation[settings.uiLanguage];
    // Real use first: listen to a real conversation, or read a real message. Practice stays one tap away.
    const read = button(t.readMessage, paste, 'button btn-big start-read primary');
    const practice = button(labels.action, openPractice, 'link-button start-practice');
    const reason = element('p', 'speech-reason quiet');
    reason.id = 'speech-reason';
    reason.setAttribute('role', 'status');
    launch.setAttribute('aria-describedby', reason.id);
    const language = selectLanguage(t.startLanguage, 'start-conversation-language', settings.conversationLanguage);
    language.field.classList.add('start-language');

    const deep = element('section', 'deep start-deep');
    const scene = startScene(settings.uiLanguage, { sample: t.startSample, meaning: t.startMeaning, pick: t.startScenePick,
      place: t.startPlace, say: t.startSay });
    let speechCheck = 0;
    language.select.addEventListener('change', async () => {
      const lang = language.value();
      requestedReason = false;
      void updateSpeech(lang);
      await saveSettings({ ...settings, conversationLanguage: lang });
      if (main.isConnected && storageWarning) status(t.storageUnavailable, { kind: 'error' });
    });
    let installing = false;
    const install = button(t.speechInstall, async () => {
      if (installing) return;
      installing = true;
      const lang = language.value();
      const hadFocus = document.activeElement === install;
      install.disabled = true;
      const ok = await installSpeech(lang);
      installing = false;
      install.disabled = false;
      if (!main.isConnected || language.value() !== lang) return;
      if (ok) await updateSpeech(lang);
      else reason.textContent = t.speechInstallFailed;
      if (hadFocus && main.isConnected && (document.activeElement === document.body || document.activeElement === install)) {
        (install.hidden ? launch : install).focus();
      }
    });
    const interpret = element('div', 'start-interpret');
    interpret.append(button(t.startInterpret, () => openInterpreter(language.value()), 'button btn-big primary'));
    const actions = element('div', 'start-main-actions');
    actions.append(launch, read);
    const secondary = element('div', 'start-secondary');
    secondary.append(practice);
    intro.append(title, lead);
    const recall = recallCard({
      records, ownName: settings.ownName ?? '', uiLanguage: settings.uiLanguage,
      onDone: async (recordId, pinId) => {
        const saved = await store.updateRecord(recordId, { pinId, checked: true }).catch(() => undefined);
        if (!saved) {
          status(t.storageUnavailable, { kind: 'error' });
          return false;
        }
        records = records.map((record) => record.id === saved.id ? saved : record);
        return true;
      },
    });
    if (recall) intro.append(recall);
    intro.append(scene.said);
    const more = element('details', 'start-more more');
    more.append(element('summary', '', glance[settings.uiLanguage].more), demo);
    const uiLanguage = selectLanguage(t.appLanguage, 'ui-language', settings.uiLanguage);
    more.append(uiLanguage.field);
    uiLanguage.select.addEventListener('change', async () => {
      await saveSettings({ ...settings, initialized: true, uiLanguage: uiLanguage.value() });
      if (!main.isConnected) return;
      start(false);
      root.querySelector<HTMLDetailsElement>('.start-more')!.open = true;
      root.querySelector<HTMLElement>('#ui-language')?.focus();
    });
    if (import.meta.env.DEV && !ai.status().configured) {
      more.append(element('p', 'quiet ai-config-note', t.aiUnconfigured));
    }
    const tools = element('nav', 'start-tools');
    tools.setAttribute('aria-label', t.startTools);
    tools.append(startTool(t.hintTitle, t.startHintTool, '#term-hints', hint));
    more.append(tools);
    const links = element('div', 'start-links');
    links.append(language.field, more);
    const about = element('p', 'start-about', `${t.startAbout} `);
    const source = element('a', '', t.startSource);
    source.href = 'https://github.com/kamishiro-daichi/Firebase_hackathon_with_google';
    source.rel = 'noopener';
    about.append(source);
    deep.append(scene.caught, interpret, actions, reason, install, secondary, links, about);
    main.append(intro, waterline(), deep);
    void updateSpeech(language.value());
    show('start', main, focus);

    async function updateSpeech(lang: Language, showChecking = true): Promise<boolean> {
      const check = ++speechCheck;
      if (showChecking) showSpeechStatus('checking');
      const availability = await speechAvailability(lang);
      if (check !== speechCheck || !main.isConnected) return false;
      showSpeechStatus(availability);
      return availability === 'available';
    }

    function showSpeechStatus(availability: SpeechAvailability | 'checking'): void {
      speechState = availability;
      const ready = availability === 'available';
      launch.classList.toggle('primary', ready);
      read.classList.toggle('primary', !ready);
      const primary = ready ? launch : read;
      if (actions.firstElementChild !== primary) {
        const wasFocused = document.activeElement === primary;
        actions.prepend(primary);
        if (wasFocused) primary.focus({ preventScroll: true });
      }
      install.hidden = !requestedReason || availability !== 'downloadable';
      install.disabled = installing;
      const reasons = {
        available: '', checking: t.speechChecking,
        downloadable: t.speechPackMissing, downloading: t.speechPackDownloading,
        unavailable: t.speechDisabled, unsupported: t.speechDisabled,
      };
      reason.textContent = reasons[availability];
      reason.hidden = ready || !requestedReason;
    }
  }

  /** The interpreter (AGENTS rule 20) lives in its own chunk: it is only loaded when someone starts a conversation. */
  async function openInterpreter(from: Language): Promise<void> {
    const { launchInterpreter } = await import('./interpret/launch');
    await launchInterpreter(from, {
      root, ai, settings: () => settings, saveSettings, eligibility: eligibilityFields, context, status, source,
      show: (main, stop) => { show('interpreter', main); leaveScreen = stop; },
      goHome: () => start(),
    });
  }

  function eligibilityFields() {
    const t = copy();
    const age = checkbox(t.ageConfirmation, 'cloud-age', settings.ageConfirmed);
    const region = checkbox(t.regionConfirmation, 'cloud-region', settings.regionConfirmed);
    const field = element('fieldset', 'settings-section');
    field.append(element('legend', '', t.cloudEligibility), age.label, region.label);
    return {
      field,
      eligible: () => age.input.checked && region.input.checked,
      save: () => saveSettings({ ...settings, ageConfirmed: age.input.checked, regionConfirmed: region.input.checked }),
    };
  }

  async function openPractice(): Promise<void> {
    const opener = root.querySelector('main');
    const practice = await import('./practice').catch(() => undefined);
    if (root.querySelector('main') !== opener) return;
    if (!practice) { status(copy().practiceLoadFailed); return; }
    source('rules');
    const generation = learningGeneration;
    const practiceLearning = (event: TwinEvent) => {
      if (generation === learningGeneration) return changeTwin(event);
    };
    let name = practiceName(settings.ownName);
    let moments: ConversationMoments | undefined;
    let draftNote: string | undefined;
    let noteEditor: HTMLElement | undefined;
    const recaps = practiceRecapBridge({
      copy: copy(), lang: settings.uiLanguage, getName: () => name, ai, onSource: source,
      eligibility: () => eligibilityFields(),
      getCurrentSummary: () => twin.enabled ? listenerSummary(twin, 'en', settings) : null,
    });
    const view = practice.practiceView({
      ...recaps,
      onNameChange(value) {
        name = practiceName(value);
        void saveSettings({ ...settings, ownName: value });
      },
      firstLearningNotice: twin.enabled && !twin.paused && !settings.practiceLearningNoticeSeen,
      onLearningNotice() { void saveSettings({ ...settings, practiceLearningNoticeSeen: true }); },
      onPauseLearning: () => changeTwin({ type: 'settings', paused: true }),
      translation: (...args) => translation('en', [name, ...Object.values(practiceScripts)
        .flatMap((script) => script.characters.map((person) => person.name))])(...args),
      lang: settings.uiLanguage, copy: copy(), name: settings.ownName, captions: settings.practiceCaptions, keepTranscript: settings.keepTranscript,
      onCaptionsChange: (value) => { void saveSettings({ ...settings, practiceCaptions: value }); },
      play: playPractice, onLeave: start, onSource: source,
      onLinePrediction(line, startedAt, ledger) {
        if (!twin.enabled || twin.paused) return;
        moments ??= new ConversationMoments(startedAt, true);
        const posterior = posteriorFor(twin);
        const target = HELP_TARGETS[settings.help ?? 'normal'];
        const decision = line.help?.decision ?? chooseHelp(posterior, line.slots, {
          target, stakes: lineStakes(line.pins, name), backlog: line.frame.backlog,
        });
        const level = ledger && (line.pin || hasWordsRow(line.help)) ? decision.level : 0;
        moments.predict([line.script.id], {alone: decision.probabilities[0], assisted: decision.probabilities[level],
          helped: level > 0, loads: momentAxes(line.slots)}, comfortRadii(posterior.means, target));
      },
      onSuccess(kind, line, captioned, targetSlot) {
        if (!moments || !twin.enabled || twin.paused) return;
        const prediction = moments.predicted(line.script.id);
        if (!prediction) return;
        const slotKind = kind === 'addressed' ? kind : momentKind(targetSlot ? [targetSlot] : line.slots);
        // Caption fallback supplies visual help. The listener model has no separate likelihood for it.
        moments.success(slotKind, { ...prediction, helped: prediction.helped || captioned },
          false, kind === 'checkpoint' ? line.script.id : undefined);
      },
      learning: () => generation === learningGeneration && twin.enabled && !twin.paused,
      async onKeep(record) {
        await store.saveRecord(record);
        if (generation === learningGeneration && twin.enabled && !twin.paused && moments) {
          const memory = { ...moments.finish(record.id, record.endedAt), note: draftNote };
          if (memory.moments.length || draftNote) await changeTwin({type: 'memory', memory});
        }
        records = [record, ...records.filter((existing) => existing.id !== record.id)];
        showRecords(record.id);
        status(copy().recordSaved);
      },
      onRepair(item, part, gotIt) {
        if (!gotIt || !moments || !twin.enabled || twin.paused) return;
        const evidence = moments.predicted(item.script.id);
        if (evidence) moments.success(momentKind([part.supersededBy ? {kind: 'correction', correctedKind: part.kind} : part]), evidence, true);
      },
      onPracticeEnd() {
        if (!moments || generation !== learningGeneration || !twin.enabled || twin.paused) return;
        if (!noteEditor) {
          noteEditor = element('div');
          noteEditor.append(notePrompt(settings.uiLanguage, async (note) => { draftNote = memoryText(note, 240); }));
        }
        return noteEditor;
      },
      onProfile: () => showTwinProfile(), onGrowth: showGrowth, onAgain: openPractice,
      onTerm: (term) => termDialog(view.main, term, 'en'),
      twin: {
        model: {
          observe: practiceLearning,
          probabilityNew: (id, level) => Number(predictUnknown(twin, id, level)),
        },
        line: (text, pins, at) => twinLine(text, 'en', pins, at, (id) => predictUnknown(twin, id)),
        event: practiceLearning,
        lift: (feature) => featureEstimate(twin, feature).lift,
        advice: (line, who) => lineAdvice(who === 'you' ? twin : personaTwin(who), [line], settings.uiLanguage),
        help: (current, who, earlier = []) => {
          const profile = who === 'you' ? twin : personaTwin(who);
          if (who === 'you') return modelRowHelp(profile, {
            slots: current.slots, pins: current.pins, text: current.script.text, speaker: practiceSource(current.script.id)?.character.name, backlog: current.frame.backlog,
          }, settings.uiLanguage, 'en', settings.help, name, current.pin);
          let backlog = 0;
          let previousLoad = 0;
          let at = earlier[0]?.frame.at ?? current.frame.at;
          let slots = current.slots;
          for (const item of [...earlier, current]) {
            slots = lineLoads(item.script.text, 'en', item.pins, {
              durationMs: item.durationMs, phrases: item.phrases,
              probabilityNew: (id, level) => Number(predictUnknown(profile, id, level)),
            });
            backlog = nextBacklog(backlog, previousLoad, item.frame.at - at);
            previousLoad = slots.reduce((sum, slot) => sum + slot.load, 0);
            at = item.frame.at;
          }
          return modelRowHelp(profile, { slots, pins: current.pins, text: current.script.text, speaker: practiceSource(current.script.id)?.character.name, backlog },
            settings.uiLanguage, 'en', settings.help, name, current.pin);
        },
        tendency: (dimension) => twin.enabled ? posteriorFor(twin).means[dimension] : 0,
        earlyGuesses: () => twin.enabled ? listenerStatements(posteriorFor(twin))
          .filter(({ kind }) => kind === 'early').map(({ dimension }) => dimension) : [],
        notMe: (dimension) => changeTwin({ type: 'listener-statement', dimension, direction: 'weakness', action: 'suppress' }),
        newWords: (termIds) => termIds.flatMap((id) => {
          const entry = lookupTermById(id)?.entry;
          return entry && predictUnknown(twin, id, entry.level) ? [entry.term] : [];
        }),
      },
    });
    show('practice', view.main);
    leaveScreen = view.destroy;
  }

  function notice(display = false): void {
    const t = copy();
    const main = element('main', display ? 'notice-display' : 'page narrow-page notice-view');
    main.append(element('h1', '', display ? t.participantTitle : t.participantQuestion));
    main.append(element('p', 'participant-copy', settings.keepTranscript ? t.participantWithTranscript : t.participantNotice));
    const actions = element('div', 'button-row');
    if (display) {
      actions.append(button(t.backToNotice, () => notice()));
    } else {
      const check = checkbox(t.participantConfirm, 'participant-confirm', false);
      main.append(check.label);
      const begin = button(t.startConversation, () => runSession('meeting'), 'button primary');
      begin.disabled = true;
      check.input.addEventListener('change', () => { begin.disabled = !check.input.checked; });
      actions.append(begin, button(t.showParticipantNotice, () => notice(true)), button(t.cancel, start));
    }
    main.append(actions);
    show('notice', main);
  }

  function runSession(mode: 'demo' | 'meeting'): void {
    const t = copy();
    const lang = settings.conversationLanguage;
    const controller = new AbortController();
    const terms = new Set<string>();
    let asks = 0;
    const demo = mode === 'demo';
    const shownListeners: readonly Listener[] = demo ? ['you', 'alex', 'mika'] : ['you'];
    const histories = new Map(shownListeners.map((key) => [key, new ListeningHistory()]));
    let listener: Listener = demo ? 'alex' : 'you';
    const history = () => histories.get(listener)!;
    const examples = { alex: personaTwin('alex'), mika: personaTwin('mika') };
    const learning = () => listener === 'you' && twin.enabled && !twin.paused;
    const twinFor = (key: Listener) => key === 'you' ? twin : examples[key];
    const activeTwin = () => twinFor(listener);
    const timelines = new Map(shownListeners.map((key) => [key, new ListenerHistory((observation) => {
      if (key === 'you' && learning()) void changeTwin({ type: 'listener-observation', observation });
    })]));
    const modelHistory = () => timelines.get(listener)!;
    let modelStarted = false;
    function discardObservations(): void {
      session.clearRepairCounts();
      for (const timeline of timelines.values()) timeline.discardObservations();
      modelStarted = false;
    }
    discardListenerObservations = discardObservations;
    function startModel(): void {
      if (modelStarted || !learning()) return;
      modelStarted = true;
      void changeTwin({ type: 'listener-conversation', at: Date.now() });
    }
    const signalFor = (text: string, pins: Parameters<typeof twinLine>[2], at: number, profile = activeTwin()) =>
      twinLine(text, lang, pins, at, (id) => predictUnknown(profile, id));
    function expose(line: TwinLine, flagged: boolean): boolean {
      void changeTwin({ type: 'heard', line, sessionStartedAt: session.startedAt, flagged });
      return flagged;
    }
    const flagForAsk = (line: TwinLine, flagged: boolean) => learning() ? expose(line, flagged) : flagged;
    const rules = demo ? { ownName: DEMO_LISTENER[lang] } : context();
    const wordsByListener = new Map(shownListeners.map((key) => [key, new Map<string, WordsRow>()]));
    const preparedByListener = new Map(shownListeners.map((key) => [key, new Map<string, RowHelp>()]));
    const momentFrames = new WeakMap<ListenerFrame, { key: string; rowIds: readonly string[] }>();
    const confirmedRepairs = new WeakMap<ListenerFrame, Set<string>>();
    let heardIndex = 0;
    function markMomentLost(target: LivePartTarget, frame: ListenerFrame, termId?: string): void {
      if (!moments || !learning()) return;
      const attribution = momentFrames.get(frame);
      if (!attribution) return;
      const at = Date.now();
      moments.lost(attribution.key, at);
      const rows = 'rowId' in target ? [target.rowId] : attribution.rowIds;
      for (const id of rows) moments.lost(id, at);
      if (termId) moments.openedWord(termId);
    }

    const adjusted = new Map<string, Promise<RowHelpRewrite | null>>();
    // Lines whose AI restatement was accepted, by where it ran (shown in the memo's How it ran).
    const aiLines = new Map<string, RowHelpRewrite['source']>();
    function rewriteHelp(original: string, at: number, key: Listener): Promise<RowHelpRewrite | null> {
      if (controller.signal.aborted) return Promise.resolve(null);
      const cacheKey = JSON.stringify([key, at, original]);
      const prior = adjusted.get(cacheKey);
      if (prior) return prior;
      const check = { ...rules, now: new Date(at) };
      const result = key === 'you' ? ai.recap([original], lang, listenerSummary(twin, lang, settings), check, controller.signal)
        : ai.demoRecap([original], lang, key, check, controller.signal);
      const pending = result.then((accepted) => {
        if (controller.signal.aborted || !accepted || (key === 'you' && accepted.source !== 'on_device')) return null;
        const line = accepted.lines[0];
        if (line?.source !== 0) return null;
        aiLines.set(cacheKey, accepted.source);
        return { text: line.text, source: accepted.source };
      });
      adjusted.set(cacheKey, pending);
      return pending;
    }
    const session = new MeetingSession(lang, {
      ...rules, mode, keepTranscript: settings.keepTranscript,
      onChange: () => live.update(),
      onHeard(line, pins, pinIds) {
        const lineId = 'heard:' + heardIndex++;
        for (const [key, attribution] of histories) {
          const signal = signalFor(line.text, pins, line.at, twinFor(key));
          const learns = key === 'you' && learning();
          if (learns) startModel();
          const slots = lineLoads(line.text, lang, pins, {
            now: new Date(line.at),
            probabilityNew: (id, level) => Number(predictUnknown(twinFor(key), id, level)),
          });
          const frame = timelines.get(key)!.heard(line.at, slots, { silence: learns });
          const heard = { slots, pins, text: line.text, backlog: frame.backlog };
          const profile = twinFor(key);
          const rowIds = [...pinIds];
          let flagged = false;
          if (!pinIds.length) {
            const help = modelRowHelp(profile, heard, settings.uiLanguage, lang, settings.help, rules.ownName);
            if (hasWordsRow(help)) {
              wordsByListener.get(key)!.set(lineId, { ...line, kind: 'words', id: lineId });
              preparedByListener.get(key)!.set(lineId, help);
              rowIds.push(lineId);
              flagged = true;
            }
          }
          for (const id of pinIds) {
            const pin = session.pins.find((candidate) => candidate.id === id);
            const help = modelRowHelp(profile, heard, settings.uiLanguage, lang, settings.help, rules.ownName, pin);
            preparedByListener.get(key)!.set(id, help);
            flagged ||= help.decision.level > 0;
          }
          if (moments && learns) {
            const shown = preparedByListener.get(key)?.get(rowIds[0])?.decision;
            const decision = shown ?? modelRowHelp(profile, heard, settings.uiLanguage, lang, settings.help, rules.ownName).decision;
            const level = shown?.level ?? 0;
            const evidence: MomentEvidence = {
              alone: decision.probabilities[0], assisted: decision.probabilities[level], helped: level > 0, loads: momentAxes(slots),
            };
            moments.predict([...pinIds, lineId], evidence, comfortRadii(posteriorFor(twin).means, HELP_TARGETS[settings.help ?? 'normal']));
            momentFrames.set(frame, { key: lineId, rowIds });
            for (const termId of signal.termIds) {
              const state = twin.words[termId]?.state;
              if (state === 'unknown' || state === 'learning') moments.metLearningWord(termId, rowIds[0] ?? lineId, evidence);
            }
          }
          attribution.hear(signal, rowIds, learns ? expose(signal, flagged) : flagged, learns, { slots, frame, text: line.text, pins });
        }
      },
    });
    const moments = !demo ? new ConversationMoments(session.startedAt, false) : undefined;
    const live = liveView({
      copy: t, lang: settings.uiLanguage, conversationLanguage: lang, title: demo ? t.demoMeeting : t.liveMeeting,
      session, demo, ownName: rules.ownName, onSource: source, wordRows: () => [...wordsByListener.get(listener)!.values()],
      translation: translation(lang),
      onTerm(term, opener) {
        const termId = lookupTerm(term, lang)?.id;
        if (termId && learning()) moments?.openedWord(termId);
        termDialog(live.main, term, lang, opener, learning);
      },
      onAcknowledge(id) {
        if (!moments || !learning()) return;
        const evidence = moments.predicted(id);
        if (evidence) moments.acknowledge(id, Date.now(), evidence);
      },
      onRepairCount(kind, confirmed) { if (learning()) session.countRepair(kind, confirmed); },
      onRepair(target, part, gotIt) {
        if (!moments || !learning()) return;
        const loaded = 'rowId' in target ? history().modelForRow(target.rowId).at(-1) : history().modelAt(target.at, target.text);
        if (!loaded) return;
        markMomentLost(target, loaded.frame, part.termId);
        const attribution = momentFrames.get(loaded.frame);
        const evidence = attribution && moments.predicted(attribution.key);
        if (!gotIt || !evidence) return;
        const confirmed = confirmedRepairs.get(loaded.frame) ?? new Set<string>();
        if (confirmed.has(part.id)) return;
        confirmed.add(part.id);
        confirmedRepairs.set(loaded.frame, confirmed);
        const corrected = part.supersededBy ? { kind: 'correction', correctedKind: part.kind } : part;
        moments.success(momentKind([corrected]), evidence, true);
      },
      parts(target) {
        const selected = listener;
        const loaded = 'rowId' in target ? history().modelForRow(target.rowId).at(-1) : history().modelAt(target.at, target.text);
        if (!loaded) return;
        return {
          slots: loaded.slots,
          onLost(part) {
            if (listener === selected && learning()) {
              modelHistory().direct(loaded.frame, part, 'part', true, { resolvesRewind: 'at' in target });
              markMomentLost(target, loaded.frame, part.termId);
            }
          },
          onRepair(part) {
            if (listener === selected && learning()) {
              modelHistory().direct(loaded.frame, part, 'repair', true, { resolvesRewind: 'at' in target });
            }
          },
        };
      },
      modelHelp(target) {
        const key = listener;
        const loaded = 'rowId' in target ? history().modelForRow(target.rowId).at(-1) : history().modelAt(target.at, target.text);
        if (!loaded?.text || !loaded.pins) return undefined;
        const heardText = loaded.text;
        const help = 'rowId' in target ? preparedByListener.get(key)?.get(target.rowId) : modelRowHelp(activeTwin(), {
          slots: loaded.slots, backlog: loaded.frame.backlog, pins: loaded.pins, text: loaded.text,
        }, settings.uiLanguage, lang, settings.help, rules.ownName, target.pin);
        if (!help) return undefined;
        return { help, rewrite: () => rewriteHelp(heardText, loaded.frame.at, key) };
      },
      onAsk() {
        asks++;
        const at = Date.now();
        const lines = history().rewind(at, flagForAsk);
        if (learning()) {
          modelHistory().press(at);
          void changeTwin({ type: 'rewind', at, lines });
        }
      },
      onCloseRewind() { modelHistory().closeRewind(); },
      onOriginal(id) {
        const line = history().open(id, flagForAsk);
        if (line && learning()) void changeTwin({ type: 'opened', line });
      },
      onTogglePause: () => input.togglePause(),
      onRemove(id) {
        const kind = session.pins.find((pin) => pin.id === id)?.kind;
        const learns = kind && learning();
        const undo = session.removePin(id);
        if (!undo) return;
        if (learns) void changeTwin({ type: 'remove', kind });
        toasts.show(t.livePinRemoved, {
          action: { label: t.liveUndo, run: () => {
            undo();
            if (learns) void changeTwin({ type: 'restore', kind });
            [...live.main.querySelectorAll<HTMLElement>('[data-pin-id]')]
              .find((row) => row.dataset.pinId === id)?.querySelector('summary')?.focus();
          } },
        });
      },
      async onStop() {
        window.removeEventListener('pagehide', stopInput);
        stopInput();
        const record: MeetingRecord = {
          ...session.stop(), id: crypto.randomUUID(), language: lang, mode, words: [...terms],
          listening: recordAdvice(activeTwin(), history(), session.pins, [...terms], lang,
            (id) => preparedByListener.get(listener)?.get(id)?.decision),
        };
        const memory = learning() ? moments?.finish(record.id, record.endedAt) : undefined;
        const sources = [...aiLines.values()];
        const aiStatus = ai.status();
        const aiUse = {
          onDevice: sources.filter((value) => value === 'on_device').length,
          cloud: sources.filter((value) => value === 'in_cloud').length,
          // Other people's words may only use the device model; the cloud counts only for the fictional demo.
          // The device check runs only when no line used AI, and the memo does not wait for it.
          available: !aiStatus.configured ? false
            : sources.length > 0 || (mode === 'demo' && aiStatus.cloudAllowed) ? true
              : ai.deviceAvailable(lang).catch(() => false),
        };
        show('memo', conversationMemo({
          lang: settings.uiLanguage, record, ownName: rules.ownName ?? '', asks, ai: aiUse,
          handled: memory?.moments.map((moment) => moment.kind),
          async onKeep() {
            await store.saveRecord(record);
            if (memory?.moments.length) await changeTwin({ type: 'memory', memory });
            records = [record, ...records];
            showRecords(record.id, true, memory);
            status(t.recordSaved);
          },
          onDelete: start,
        }));
      },
    });

    function stopInput(): void {
      if (discardListenerObservations === discardObservations) discardListenerObservations = undefined;
      for (const timeline of timelines.values()) timeline.dispose();
      controller.abort();
      input.stop();
      toasts.dismissActions();
      live.dispose();
    }

    function ingest(text: string, uncertain = false): void {
      if (controller.signal.aborted) return;
      for (const { term } of findTerms(text, lang)) terms.add(term);
      session.ingest(text, undefined, uncertain);
    }

    const speechErrors: Record<SpeechError, string> = {
      permission: t.speechPermission, audio: t.speechAudio,
      unavailable: t.speechDisabled, unexpected: t.speechStopped,
    };
    const gapTime = new Intl.DateTimeFormat(settings.uiLanguage, {
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    const input = createMeetingInput({
      mode, lang, onFinal: ingest, onNoMatch: () => session.markUnheard(), onCaption: live.setCaption, onState: live.setState,
      onError: (error) => live.setState('stopped', speechErrors[error]),
      onDemoEnd: () => status(t.demoFinished),
      onGap({ from, to }) {
        live.setError(t.liveSpeechGap.replace('{from}', gapTime.format(from)).replace('{to}', gapTime.format(to)));
      },
    });
    if (demo) {
      const header = live.main.querySelector('.session')!;
      header.append(personaSwitch(settings.uiLanguage, t.pinYou, listener, (selected) => {
        if (selected === listener) return;
        modelHistory().closeRewind();
        listener = selected;
        startModel();
        live.refreshListener();
      }));
      const profile = button(twinMessages[settings.uiLanguage].howYouListen, () => {
        openDialog(live.main, twinMessages[settings.uiLanguage].howYouListen, (sheet) => {
          const page = twinProfile({
            lang: settings.uiLanguage, copy: t, state: activeTwin, change: changeTwin,
            deleteTwin: deleteListeningData,
            persona: listener === 'you' ? undefined : listener === 'alex' ? 'Alex' : 'Mika', embedded: true,
          });
          sheet.append(page, button(t.close, () => sheet.close()));
          sheet.addEventListener('close', () => live.refreshListener(), { once: true });
        }, profile);
      }, 'link-button');
      header.append(profile);
    }
    show('live', live.main);
    live.update();
    if (demo && import.meta.env.DEV && !ai.status().configured) status(t.aiUnconfigured);
    startModel();
    input.start();
    window.addEventListener('pagehide', stopInput, { once: true });
  }

  function showRecords(selectedId: string | null = null, focus = true, memory?: ConversationMemory): void {
    const t = copy();
    const lang = settings.uiLanguage;
    const view = recordsView(t, lang, records, selectedId, {
      select: (id) => {
        showRecords(id, false);
        root.querySelector<HTMLElement>('.record-list-row[aria-current="true"]')?.focus();
      },
      async update(id, update) {
        try {
          const saved = await store.updateRecord(id, update);
          if (saved) {
            records = records.map((record) => record.id === id ? saved : record);
            return saved;
          }
        } catch {
          // Leave the previous details in the view when storage fails.
        }
        if (view.isConnected) status(t.recordUpdateFailed, { kind: 'error' });
        return undefined;
      },
      async copy(id) {
        const record = records.find((candidate) => candidate.id === id);
        if (!record) return;
        const text = recordText(record, t, lang);
        try {
          await navigator.clipboard.writeText(text);
          if (view.isConnected) status(t.copiedRecord);
        } catch {
          if (view.isConnected) copyDialog(view, text);
        }
      },
      async delete(id, opener) {
        if (!await confirmDialog(view, {
          title: t.recordDelete, message: t.confirmDeleteRecord,
          confirmLabel: t.recordDelete, cancelLabel: t.cancel,
        }, opener)) return;
        try {
          await store.deleteRecord(id);
          records = records.filter((record) => record.id !== id);
          showRecords();
          status(t.recordDeleted);
        } catch {
          status(t.deleteFailed, { kind: 'error' });
        }
      },
      translation,
      term: (term, language, opener) => termDialog(view, term, language, opener),
    });
    const sessionMemory = memory ?? twin.memories?.find((item) => item.id === selectedId);
    if (sessionMemory && !sessionMemory.practice && sessionMemory.lines) {
      const number = new Intl.NumberFormat(lang);
      const detail = element('p', 'quiet conversation-context', memoryMessages[lang].outside
        .replace('{outside}', number.format(sessionMemory.outside)).replace('{lines}', number.format(sessionMemory.lines)));
      const selected = view.querySelector('.record-detail') ?? view;
      selected.append(detail);
    }
    if (memory) addNotePrompt(view, memory);
    show('records', view, focus);
  }

  function copyDialog(parent: HTMLElement, text: string): void {
    const t = copy();
    const input = element('textarea');
    input.value = text;
    input.readOnly = true;
    input.rows = 9;
    input.setAttribute('aria-label', t.copyManually);
    input.setAttribute('autofocus', '');
    openDialog(parent, t.copyManually, (dialog) => {
      dialog.append(input, button(t.close, () => dialog.close()));
    });
    input.select();
  }

  async function saveWord(word: WordEntry, learn = true): Promise<void> {
    await store.saveWord(word);
    const entry = lookupTerm(word.term, word.language);
    if (entry && learn) void changeTwin({ type: 'word-book', termId: entry.id });
    if (!words.some(({ term, language }) => term === word.term && language === word.language)) {
      words = [...words, word];
    }
  }

  function hint(): void {
    const lang = settings.conversationLanguage;
    const main = element('main', 'page narrow-page hint-page');
    main.append(hintView(copy(), lang, {
      words, save: saveWord, onHint: (term, stage) => learnTerm(term, lang, stage), askAi: async (term) => {
        if (ai.status().cloudBlock === 'confirmation' && !await ai.deviceAvailable(lang)) {
          if (!main.isConnected) return null;
          const gate = eligibilityFields();
          const dialog = openDialog(main, copy().cloudEligibility, (sheet) => {
            const cancel = button(copy().cancel, () => sheet.close());
            cancel.autofocus = true;
            const confirm = button(copy().hintAsk, () => sheet.close('agreed'), 'button primary');
            confirm.disabled = !gate.eligible();
            gate.field.addEventListener('change', () => { confirm.disabled = !gate.eligible(); });
            sheet.append(gate.field, cancel, confirm);
          });
          const agreed = await new Promise<boolean>((resolve) => {
            dialog.addEventListener('close', () => resolve(dialog.returnValue === 'agreed'), { once: true });
          });
          if (!agreed || !gate.eligible()) return null;
          await gate.save();
        }
        if (!main.isConnected) return null;
        const result = await ai.term(term, lang);
        if (main.isConnected && !result && ai.status().quotaLimited) status(copy().cloudQuota, { kind: 'error' });
        return result;
      },
      onSource: (value) => { if (main.isConnected) source(value); },
    }));
    show('hint', main);
  }

  function termDialog(parent: HTMLElement, term: string, lang: Language, opener?: HTMLElement, learns: () => boolean = () => true): void {
    openTermSheet(parent, {
      copy: copy(), language: lang, term, opener,
      saved: (name) => words.some(({ term, language }) => term === name && language === lang),
      save: (word) => saveWord(word, learns()),
      onHint: (name, stage) => { if (learns()) learnTerm(name, lang, stage); },
    });
  }

  function paste(): void {
    const lang = settings.conversationLanguage;
    const view = pasteView({
      copy: copy(), lang, uiLanguage: settings.uiLanguage, context: context(), ...preferences(),
      ownDevice: (text) => ai.ownDevice(text, lang, preferences()),
      ownCloud: (review) => ai.ownCloud(review, lang, preferences()),
      deviceAvailable: () => ai.deviceAvailable(lang),
      async cloudBlock() {
        await ai.refresh();
        return ai.status().cloudBlock;
      },
      openSettings: () => settingsView(),
      onSource: source,
      onTerm: (term, opener) => termDialog(view, term, lang, opener),
    });
    show('paste', view);
  }

  async function saveMemoryNote(memory: ConversationMemory, value: string): Promise<void> {
    const note = memoryText(value, 240);
    const existing = twin.memories?.find((item) => item.id === memory.id);
    if (existing) await changeTwin({type:'memory-edit', id:memory.id, title:existing.title ?? '', note:note ?? ''});
    else if (note) await changeTwin({type:'memory', memory:{...memory, note}});
  }

  function addNotePrompt(parent: HTMLElement, memory: ConversationMemory): void {
    const prompt = notePrompt(settings.uiLanguage, (note) => saveMemoryNote(memory, note));
    const heading = parent.querySelector('h1');
    if (heading) heading.after(prompt);
    else parent.prepend(prompt);
  }

  function showGrowth(): void {
    source('rules');
    const view = growthPage({
      lang: settings.uiLanguage, memories: twin.memories ?? [],
      zone: growthZone(twin, settings, settings.uiLanguage),
      edit: async (id, title, note) => { await changeTwin({type:'memory-edit', id, title, note}); showGrowth(); },
      remove: async (id) => { await changeTwin({type:'memory-remove', id}); showGrowth(); },
    });
    show('growth', view);
  }

  function showTwinProfile(focus = true): void {
    const view = twinProfile({
      lang: settings.uiLanguage, copy: copy(), state: () => twin, change: changeTwin,
      deleteTwin: deleteListeningData, openGrowth: showGrowth, spoken: settings.conversationLanguage,
    });
    show('twin', view, focus);
  }

  function openStartDestination(focus = true): void {
    if (location.hash === '#read-message') paste();
    else if (location.hash === '#term-hints') hint();
    else if (location.hash === '#what-went-well') showGrowth();
    else if (location.hash === '#how-you-listen') showTwinProfile(focus);
    else start(focus);
  }

  async function initialize(): Promise<void> {
    const [saved, storedRecords, storedWords, storedTwin] = await Promise.allSettled([
      store.getSettings(), store.listRecords(), store.listWords(), store.getTwin(),
    ]);
    if (storedTwin.status === 'fulfilled') twin = storedTwin.value;
    storageWarning = [saved, storedRecords, storedWords, storedTwin].some((item) => item.status === 'rejected');
    if (saved.status === 'fulfilled') settings = saved.value;
    applyDevicePreferences();
    if (storedRecords.status === 'fulfilled') records = storedRecords.value;
    if (storedWords.status === 'fulfilled') words = storedWords.value;
    void changeTwin({ type: 'listener-snapshot', at: Date.now() });
    openStartDestination(false);
  }

  void initialize();
}
