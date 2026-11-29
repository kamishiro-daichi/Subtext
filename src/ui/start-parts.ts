import type { Language } from '../i18n';
import { recallCopy } from '../i18n/recall';
import { pickRecall } from '../model/recall';
import type { MeetingRecord } from '../store';
import { button, element } from './dom';
import { presentPin } from './pin-value';

export interface RecallCardOptions {
  records: readonly MeetingRecord[];
  ownName: string;
  uiLanguage: Language;
  /** Marks the task done; resolves false when it could not be saved, so the card stays. */
  onDone: (recordId: string, pinId: string) => Promise<boolean>;
  now?: Date;
}

/**
 * Bring one back (docs/MEMORY.md section 6): at most one of the user's own open tasks that is due soon,
 * with what was said in the conversation language. Nothing is shown when there is no such task.
 */
export function recallCard({ records, ownName, uiLanguage, onDone, now }: RecallCardOptions): HTMLElement | undefined {
  const pick = pickRecall(records, ownName, now);
  if (!pick) return;
  const words = recallCopy[uiLanguage];
  const { record, pin, days } = pick;
  const card = element('section', 'start-recall');
  const date = new Intl.DateTimeFormat(uiLanguage, { weekday: 'short', month: 'short', day: 'numeric' }).format(record.startedAt);
  const view = presentPin(pin, record.language);
  const when = days === 0 ? words.today : days === 1 ? words.tomorrow : view.when || pin.dueText || pin.due;
  const value = element('strong', 'recall-value', [view.what || pin.what || pin.evidence, when].filter(Boolean).join(' · '));
  value.lang = record.language;
  const said = element('details', 'recall-said');
  const quote = element('p', '', pin.evidence);
  quote.lang = record.language;
  said.append(element('summary', '', words.said), quote);
  const done = button(words.done, async () => {
    done.disabled = true;
    if (await onDone(record.id, pin.id)) card.remove();
    else done.disabled = false;
  }, 'button recall-done');
  card.append(element('p', 'quiet', words.from.replace('{date}', date)), value, said, done);
  return card;
}

/** A Start tool link that opens in place on a plain click and as a link with a modifier key. */
export function startTool(label: string, description: string, href: `#${string}`, action: () => void): HTMLAnchorElement {
  const control = element('a', 'start-tool');
  control.href = href;
  control.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    action();
  });
  const id = href.slice(1);
  const heading = element('strong', '', label);
  const help = element('span', '', description);
  heading.id = `start-tool-${id}`;
  help.id = `start-tool-${id}-help`;
  control.setAttribute('aria-labelledby', heading.id);
  control.setAttribute('aria-describedby', help.id);
  control.append(heading, help);
  return control;
}
