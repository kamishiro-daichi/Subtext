import { shortAnswers, situations, type Situation } from './situations';
import { accept, decline } from './replies';
import type { Act, Template } from './types';

/** What an English line asks of the listener: the kind of thing said, the part replies are for, and the replies. */
export interface EnglishReading {
  act: Act;
  /** The part of the line the replies are for, as it was said. */
  focus: string;
  templates: readonly Template[];
}

// Words that make a question opener part of a longer sentence: "I don't know what time it is".
const embedding = new Set([
  'know', 'wonder', 'ask', 'asked', 'asking', 'tell', 'told', 'say', 'said', 'explain', 'understand', 'see', 'show', 'learn',
  'that', 'that’s', 'that\'s', 'here\'s', 'there\'s', 'it\'s', 'about', 'of', 'because', 'if', 'whether',
  'what', 'where', 'how', 'when', 'who', 'why', 'which', 'no',
]);
const fillers = new Set(['so', 'well', 'okay', 'ok', 'alright', 'um', 'uh', 'oh', 'actually', 'and', 'but', 'then', 'anyway', 'now', 'yeah', 'like']);
// Words after which a new sentence can start without any punctuation, as speech recognition often writes it.
const leadIns = new Set([...fillers, 'hi', 'hello', 'hey', 'morning', 'afternoon', 'evening', 'thanks', 'sorry', 'sure', 'yes', 'right', 'great', 'good', 'please', 'hmm']);
const auxiliaryQuestion = /^(?:are|is|am|do|does|did|have|has|had|was|were|can|could|will|would|should|shall|may|might)\s+(?:you|it|this|that|there|we|they|he|she|the|a|an|my|your|our|these|those|any|someone|anyone|everyone|everything|something)\b/;

interface Word { raw: string; norm: string }

function words(text: string): Word[] {
  return text.normalize('NFKC').split(/\s+/u).filter(Boolean)
    .map((raw) => ({ raw, norm: raw.toLowerCase().replaceAll('’', '\'').replace(/[^\p{L}\p{N}']+/gu, '') }))
    .filter(({ norm }) => norm);
}

/** One place in the line where a situation, or a generic yes/no question, starts. */
interface Match { at: number; situation: Situation | 'auxiliary'; answers?: [Template, Template] }

function matches(list: readonly Word[]): Match[] {
  let start = 0;
  while (start < list.length - 1 && fillers.has(list[start].norm)) start++;
  const found: Match[] = [];
  // Where a known phrase ends, a new sentence can begin: "how are you | are you free on Friday".
  const phraseEnds = new Set<number>();
  for (let at = start; at < list.length; at++) {
    const rest = list.slice(at).map(({ norm }) => norm).join(' ');
    const embedded = at > start && embedding.has(list[at - 1].norm);
    const hit = situations.find((situation) =>
      (!situation.startOnly || at === start) && !(situation.opener && embedded) && situation.pattern.test(rest));
    if (hit) {
      found.push({ at, situation: hit });
      phraseEnds.add(at + (hit.pattern.exec(rest)?.[0].trim().split(' ').length ?? 1));
      continue;
    }
    // "It was a long week" is a statement; "Hi, was it a long week" is a question. The verb must open a sentence.
    const opensSentence = at === start || /[.?!,;:]$/u.test(list[at - 1].raw) || leadIns.has(list[at - 1].norm) || phraseEnds.has(at);
    if (embedded || !opensSentence) continue;
    const generic = auxiliaryQuestion.exec(rest);
    if (generic) {
      const [auxiliary = '', subject = ''] = generic[0].split(' ');
      const [yes, no] = shortAnswers(auxiliary, subject);
      found.push({ at, situation: 'auxiliary', answers: [accept(yes), decline(no)] });
    }
  }
  return found;
}

const actOf = (match: Match): Act => match.situation === 'auxiliary' ? 'question' : match.situation.act;
const isSocial = (match: Match): boolean => actOf(match) === 'social';

/** The line's main ask: the last real question, request or offer, else the last friendly phrase. */
function chooseMain(found: readonly Match[]): Match | undefined {
  // A yes/no opener right after a wh-question's own opener ("what time is it") belongs to that question.
  const real = found.filter((item, index) => !isSocial(item) && !(item.situation === 'auxiliary' &&
    found.slice(0, index).some((earlier) => !isSocial(earlier) && earlier.situation !== 'auxiliary' && item.at - earlier.at <= 4)));
  return real.at(-1) ?? found.filter(isSocial).at(-1);
}

/** Reads an English line; null when it is only a statement. */
export function readEnglish(text: string): EnglishReading | null {
  const list = words(text);
  const main = chooseMain(matches(list));
  if (!main) return null;
  return {
    act: actOf(main),
    focus: list.slice(main.at).map(({ raw }) => raw).join(' '),
    templates: main.situation === 'auxiliary' ? main.answers ?? [] : main.situation.replies,
  };
}
