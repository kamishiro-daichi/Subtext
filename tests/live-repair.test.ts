// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { lookupTerm } from '../src/dict';
import { messages } from '../src/i18n';
import { MeetingSession } from '../src/meeting';
import { createMeetingInput } from '../src/meeting/input';
import { chooseRepair } from '../src/model/repair';
import type { Slot } from '../src/model/loads';
import { liveView } from '../src/ui/live';

const name: Slot = { id: 'name', kind: 'name', dimension: 'pace', load: 1, text: 'Jordan' };
const figure: Slot = { id: 'n', kind: 'number', dimension: 'figures', load: 1, text: '45' };

it('offers a heard candidate, asks for a missing part, and asks openly when nothing was usable', () => {
  const correction: Slot = { ...figure, kind: 'correction', text: 'seven thirty', previous: 'seven' };
  expect(chooseRepair(correction, 'en', 'Sorry, seven thirty.')).toEqual({ kind: 'offer', text: 'You mean seven thirty?' });
  expect(chooseRepair(name, 'en', 'Someone will bring the agenda.')).toEqual({ kind: 'restricted', text: 'Sorry, who will do that?' });
  expect(chooseRepair({ ...figure, text: '4' }, 'en', 'Bring 45 tickets.').kind).toBe('restricted');
  expect(chooseRepair(name, 'en', 'Jordan will bring it.', false).kind).toBe('restricted');
  expect(chooseRepair(name, 'en', '…')).toEqual({ kind: 'open', text: 'Sorry, could you say that another way?' });
});

it('uses the authored question when asking about an expression in either language', () => {
  for (const [language, term, kind] of [['en', "I'll see if I can make it", 'phrase'], ['ja', 'なるはや', 'word']] as const) {
    const entry = lookupTerm(term, language)!;
    const part: Slot = { ...figure, kind, text: term, termId: entry.id };
    expect(chooseRepair(part, language, term)).toEqual({ kind: 'offer', text: entry.offer });
  }
});

class LocalRecognizer {
  static active?: LocalRecognizer;
  static async available() { return 'available'; }
  processLocally = false;
  onresult?: (event: { resultIndex: number; results: { isFinal: true; 0: { transcript: string; confidence: number } }[] }) => void;
  onnomatch?: () => void;
  start() { LocalRecognizer.active = this; }
  abort() { LocalRecognizer.active = undefined; }
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('routes an empty final after a useful line to the open request, and never speaks a repair', async () => {
  vi.stubGlobal('SpeechRecognition', LocalRecognizer);
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak });
  const session = new MeetingSession('en', { onChange: () => view.update() });
  const view = liveView({ copy: messages.en, lang: 'en', title: 'Conversation', session, onSource() {}, onStop() {},
    parts: () => ({ slots: [figure], onLost() {} }), onRepairCount: (kind, success) => session.countRepair(kind, success) });
  document.body.append(view.main);
  const input = createMeetingInput({ mode: 'meeting', lang: 'en', onFinal: (text, low) => session.ingest(text, undefined, low),
    onNoMatch: () => session.markUnheard(), onCaption: view.setCaption, onState: view.setState, onError() {}, onGap() {}, onDemoEnd() {} });
  try {
    input.start();
    await vi.waitFor(() => expect(LocalRecognizer.active?.processLocally).toBe(true));
    const results: { isFinal: true; 0: { transcript: string; confidence: number } }[] = [];
    const hear = (transcript: string, confidence: number) => {
      results.push({ isFinal: true, 0: { transcript, confidence } });
      LocalRecognizer.active!.onresult!({ resultIndex: results.length - 1, results });
    };
    function repair() {
      view.main.querySelector<HTMLButtonElement>('.rewind-button')!.click();
      const actions = view.main.querySelector('.explanation-actions')!;
      actions.querySelectorAll('button')[1].click();
      return view.main.querySelector<HTMLElement>('.explanation-repair .repair')!;
    }
    hear('Please bring 45 tickets.', 0.99);
    expect(repair().dataset.kind).toBe('offer');
    view.main.querySelector<HTMLButtonElement>('.rewind-button')!.click();
    const count = session.pins.length;
    hear('', 0);
    const open = repair();
    expect(open.dataset.kind).toBe('open');
    expect(open.querySelector('blockquote')?.textContent).toBe('Sorry, could you say that another way?');
    open.querySelector('button')!.click();
    expect(session.pins).toHaveLength(count);
    view.main.querySelector<HTMLButtonElement>('.rewind-button')!.click();
    hear('Please count 45 tickets.', 0.1);
    const restricted = repair();
    expect(restricted.dataset.kind).toBe('restricted');
    expect(restricted.querySelector('blockquote')?.textContent).toBe('Could you say the number again?');
    expect(session.stop().repairCounts).toEqual({ offer: { shown: 1, confirmed: 0 }, open: { shown: 1, confirmed: 1 },
      restricted: { shown: 1, confirmed: 0 } });
    expect(speak).not.toHaveBeenCalled();
  } finally {
    input.stop();
    view.dispose();
  }
});

it('displays one repair immediately under the strict trigger, without a tap or a model request', () => {
  const session = new MeetingSession('en');
  const onRepairCount = vi.fn();
  const view = liveView({ copy: messages.en, lang: 'en', title: 'Conversation', session, onSource() {}, onStop() {}, onRepairCount,
    modelHelp: () => ({ help: { decision: { level: 3, threshold: 0.85, probabilities: [0.2, 0.2, 0.4, 0.5],
      likelyLost: figure, requiresRepair: true }, glosses: [] } }) });
  document.body.append(view.main);
  try {
    session.ingest('Please bring 45 tickets.');
    view.update();
    view.update();
    expect(view.main.querySelector('.live-urgent blockquote')?.textContent).toBe('You mean 45?');
    expect(onRepairCount).toHaveBeenCalledExactlyOnceWith('offer', false);
    const rewind = view.main.querySelector<HTMLButtonElement>('.rewind-button')!;
    rewind.click();
    expect(view.main.querySelector<HTMLElement>('.live-urgent')?.hidden).toBe(true);
    rewind.click();
    expect(view.main.querySelector<HTMLElement>('.live-urgent')?.hidden).toBe(false);
  } finally { view.dispose(); }
});
