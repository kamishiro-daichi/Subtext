import { lookupTerm } from '../dict';
import type { TranslationControl } from '../ui/translation';
import type { Language } from '../i18n';
import { glance } from '../i18n/glance';
import { keepUnitsTogether } from '../ui/units';
import { button, element } from '../ui/dom';
import type { PracticeAnswer } from './feedback';
import { practiceSource } from './script';
import { diagnosticSlot, type CapturedLine } from './session';

export function missedItem(answer: PracticeAnswer, captured: CapturedLine | undefined, name: string, lang: Language,
  onTerm?: (term: string) => void, translation?: TranslationControl) {
  const { question, choice } = answer;
  const spec = practiceSource(question.target)?.line;
  if (!spec) return null;
  const text = captured?.script.text ?? spec.text.replaceAll('{name}', () => name);
  const phrase = spec.phrases?.[0];
  const correct = question.options[question.answer];
  const slot = captured && diagnosticSlot(captured, question, question.answer);
  const needles = [phrase, correct, slot?.text].filter((value): value is string => Boolean(value));
  const needle = needles.find((value) => text.toLowerCase().includes(value.toLowerCase()));
  const quote = element('p', 'said');
  quote.lang = 'en';
  quote.append('“');
  if (needle) {
    const start = text.toLowerCase().indexOf(needle.toLowerCase());
    const end = start + needle.length;
    const words = keepUnitsTogether(text.slice(start, end));
    const isDateOrTime = slot?.kind === 'date' || slot?.kind === 'time' || slot?.correctedKind === 'date' || slot?.correctedKind === 'time';
    const mark = phrase && onTerm ? button(words, () => onTerm(phrase), 'term term-inline')
      : element(isDateOrTime ? 'mark' : 'strong', '', words);
    quote.append(keepUnitsTogether(text.slice(0, start)), mark, keepUnitsTogether(text.slice(end)));
  } else quote.append(keepUnitsTogether(text));
  quote.append('”');

  const t = glance[lang];
  const tag = choice === null ? undefined : question.errors?.[choice];
  const change = slot?.kind === 'time' || slot?.correctedKind === 'time' ? t.changed : t.corrected;
  const entry = phrase && lookupTerm(phrase, 'en');
  const meaning = lang === 'ja' && entry && 'ja' in entry && typeof entry.ja === 'string' ? entry.ja
    : correct.charAt(0).toLowerCase() + correct.slice(1) + '.';
  const description = phrase ? t.meaning.replace('{meaning}', meaning)
    : tag === 'kept_old_value' && choice !== null ? change
    : t.answer.replace('{answer}', correct);
  const item = element('li');
  const chosen = choice === null ? '' : ' ' + t.chosen.replace('{choice}', question.options[choice]);
  item.append(quote, element('p', 'meant', keepUnitsTogether(description + chosen)));
  if (translation) item.append(translation(text, captured?.help?.restatement, true));
  return item;
}
