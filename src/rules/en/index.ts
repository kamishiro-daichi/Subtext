import { configuredNames, escapeRegExp, trimPhrase, uniqueNames } from '../matching';
import { extractDate, extractNumbers } from '../normalize';
import type { ConditionMatch, CorrectionCue, LanguageRules, NameMatch, RuleContext } from '../types';
import { englishClockTimes } from './clock';
import { englishIdentifierLabels } from './quantities';

const title = String.raw`(?:Mr|Mrs|Ms|Dr|Doctor|Prof|Professor)`;
const nameWord = String.raw`[\p{L}][\p{L}'’\-]*`;
const titled = new RegExp(`\\b${title}\\.?\\s+(${nameWord})`, 'giu');
const titlePrefix = new RegExp(`^${title}\\.?\\s+`, 'iu');
const nameParticle = /^(?:da|de|di|del|la|van|von)$/iu;
const nameBoundary = /^(?:and|or|would|will|can|could|should|must|may|might|was|were|is|are|has|have|had|did|do|does|says?|said|asked?|told|spoke|took|brought|gave|went|came|wrote|made|paid|put|set|kept|met|found|left|won|lost|led|leads|join(?:s|ed)?|sent|send(?:s)?|shared?|shared|call(?:s|ed)?|check(?:s|ed)?|review(?:s|ed)?|please|thanks|to|for|from|with|by|at|about|of|the|a|an|you|we|i|it|they|he|she)$/iu;
const politeFrame = /\b(?:(?:it(?:['’]d| would) be (?:great|helpful|good|useful)|it would help|i(?:['’]d| would) appreciate it)\s+if (?:you|someone|somebody|everyone|everybody|anyone|we|they|he|she)\s+(?:could|can|would)|(?:do|could|would) you mind)\b/iu;
const directRequest = /\b(?:(?:can|could|will|would) (?:you|someone|somebody|everyone|everybody|anyone)\b(?!\s+(?:like|mind)\b)|i need (?:you|someone|somebody|everyone|everybody) to\b|i(?:['’]d| would) like you to\b|please\b|pls\b|(?:don['’]?t|do not) forget to\b|make sure\b)/iu;
const capabilityQuestion = /\b(?:can|could) (?:you|someone|anyone)\s+(?:still\s+)?(?:see|hear)\b(?!\s+(?:if|whether|why|how)\b)/iu;
const initialInstruction = /(?:^|[,;]\s*|^\s*(?:um+|uh+|well|okay)\s+)(?:hold off(?: on)?|do not|don['’]?t|never|remember to)\b/iu;
const openQuestion = /\b(?:what do you think|how (?:do you feel|does that sound)|what['’]s your take)\b/iu;
const directQuestion = /\b(?:what|where|when|why|how|who)\b.{0,38}\b(?:you|your)\b|\b(?:can|could|would|will|did|does|do|are|is|have|has|should) you\b|\bany (?:concerns|questions|thoughts|ideas)\b/iu;
const selfTiming = /^(?:eod|cob|eow|eom|(?:close|end) of (?:business|(?:the |business )?day|(?:the |this )?(?:month|week))|(?:month|week)[- ]end)(?:$|\s)/iu;
const explicitDeadline = /\b(?:by|due|deadline|no later than|before|until|needs? to be (?:ready|done))\b/iu;
const priorNarration = /\b(?:was|were)\b.{0,45}\b(?:due|done|sent|submitted|completed|delivered|finished)\b|\b(?:sent|submitted|completed|delivered|finished)\b.{0,55}\b(?:last|yesterday)\b/iu;
const correctionLead = /(?:^\s*(?:(?:um+|uh+|well|oh)[,\s]+)*|[,;]\s*)(?:wait[,\s]+no\b|sorry[,\s]+i meant\b|i meant\b|let me rephrase\b|actually\b|scratch that\b|correction\b)/iu;
const meanCue = /\bi mean\b/iu;
const makeCue = /\bmake (?:(that)|it(?=\b.*\binstead\b))\b/iu;
const inlineCorrection = /\b(?:instead of|rather than)\b/iu;
const untilClause = /^\s*(?:(?:i|you|we|they)\s+\p{L}+|(?:[\p{L}'’-]+\s+){1,6}(?:is|are|was|were|has|have|can|will|does|needs|[\p{L}]+s)\b)/iu;
const conditionalCue = /\b(?:only if|if and only if|if|unless|provided(?:\s+that)?|assuming(?:\s+that)?|as long as|on condition that|once|until)\b/giu;
const negation = /\b(?:(?:do|does|did)\s+not|not(?!\s+(?:only|just|later than)\b)|no(?!\s+(?:later|earlier|more|less)\b)|never|without|(?:do|does|did|can|could|will|would|should|is|are|was|were|have|has)n['’]?t|won['’]?t|can['’]?t|cannot)\s+([\p{L}'’\-]+)/iu;
const subjectNegation = /\b(?:nobody|no[- ]one|none of (?:us|you|them))\s+(?:(?:else|ever)\s+)?([\p{L}'’\-]+)/iu;
const filler = /^(?:um+|uh+|huh|hm+|mm+|no|okay|ok|yes|yeah|yep|right|sure|well|alright|fine|thanks|thank|you|wait)$/iu;
const evaluativeNegation = /\b(?:not (?:a (?:big deal|problem|worry)|really|too bad)|no (?:problem|worries)|never mind)\b/iu;
const actionWord = 'text|message|email|send|share|submit|ship|check|review|file|prepare|book|confirm|upload|call|meet|bring|hold|stop|pull|post|walk|read|start|use|add|schedule|move|copy|merge|publish|deploy|update|delete|open|close|forward|finish|write|approve|pay|take|sign|scan|sort|draft|download|edit|print|raise|lower';
const action = new RegExp(`^(?:${actionWord})\\b`, 'iu');
const nameVerb = new RegExp(`^(?:${actionWord})(?:s|es)?$`, 'iu');
const replacementAction = new RegExp(`^(?:(?:we|you) (?:should|must|need to) )?(?:${actionWord})\\b\\s+\\S`, 'iu');

function isAcknowledgment(text: string): boolean {
  const words = text.match(/\p{L}+/gu);
  return Boolean(words?.every((word) => filler.test(word)));
}

function names(text: string, context: RuleContext): NameMatch[] {
  const matches: NameMatch[] = [];
  const own = (context.ownName ?? '').trim().replace(titlePrefix, '').toLowerCase();
  for (const match of text.matchAll(titled)) {
    const firstName = match[1];
    const nameEnd = match.index + match[0].length;
    const tail = text.slice(nameEnd);
    const additionalWords = new RegExp(`\\s+(${nameWord})`, 'gyu');
    let end = nameEnd;
    let count = 1;
    let token: RegExpExecArray | null;
    while (count < 4 && (token = additionalWords.exec(tail))) {
      const word = token[1];
      const particle = nameParticle.test(word);
      const capital = /^\p{Lu}/u.test(word);
      if (!particle && !capital && (nameBoundary.test(word) || nameVerb.test(word) || count >= 2 || /(?:ed|ing)$/iu.test(word))) break;
      end = nameEnd + additionalWords.lastIndex;
      if (!particle) count += 1;
    }
    const evidence = text.slice(match.index, end);
    const bare = evidence.replace(titlePrefix, '').toLowerCase();
    matches.push({ evidence, offset: match.index, own: bare === own || (count === 1 && firstName.toLowerCase() === own) });
  }
  for (const name of configuredNames(context)) {
    const registered = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, 'giu');
    for (const match of text.matchAll(registered)) {
      matches.push({ evidence: match[0], offset: match.index, own: name.toLowerCase() === own });
    }
  }
  return uniqueNames(matches);
}

function requestMatch(text: string): RegExpExecArray | null {
  const candidates = [politeFrame.exec(text), directRequest.exec(text), initialInstruction.exec(text)]
    .filter((match): match is RegExpExecArray => match !== null);
  return candidates.sort((left, right) => left.index - right.index || right[0].length - left[0].length)[0] ?? null;
}

function imperativeFromGerund(task: string): string | undefined {
  const match = /^([a-z]+)ing\b/iu.exec(task);
  if (!match) return undefined;
  const stem = match[1].toLowerCase();
  const options = [stem, `${stem}e`, stem.replace(/([a-z])\1$/u, '$1')];
  const verb = options.find((candidate) => action.test(candidate));
  return verb ? verb + task.slice(match[0].length) : undefined;
}

function namedImperative(text: string, named: NameMatch[]): string | undefined {
  const person = named[0];
  if (!person || !/^(?:(?:um+|uh+|hey|okay)[,\s]+)*$/iu.test(text.slice(0, person.offset))) return undefined;
  const task = trimPhrase(text.slice(person.offset + person.evidence.length));
  const verb = action.exec(task);
  const remainder = verb ? task.slice(verb[0].length) : '';
  return /^\s+(?!(?:is|are|was|were|has|have|shows?|means?)\b)\S/iu.test(remainder) ? task : undefined;
}

function request(text: string, named: NameMatch[], dueText?: string): string | undefined {
  const cue = requestMatch(text);
  if (capabilityQuestion.test(text)) return undefined;
  const matchText = cue ? trimPhrase(cue[0]).replace(/^(?:um+|uh+|well|okay)[,\s]+/iu, '') : '';
  let task = cue ? text.slice(cue.index + cue[0].length) : namedImperative(text, named);
  if (task === undefined) return undefined;
  if (cue && /^(?:please|pls)$/iu.test(matchText) && !trimPhrase(task)) task = text.slice(0, cue.index);
  if (/^make sure$/iu.test(matchText)) {
    task = /^\s+to\b/iu.test(task) ? task.replace(/^\s+to\b/iu, '') : matchText + task;
  }
  if (/^(?:hold off|do not|don['’]?t|never)\b/iu.test(matchText)) task = matchText + task;
  if (/you mind$/iu.test(matchText)) task = imperativeFromGerund(trimPhrase(task)) ?? matchText + task;
  task = trimPhrase(task).replace(/^(?:please|pls)\b[,\s]*/iu, '');
  for (const name of named) {
    const greeting = new RegExp(`^${escapeRegExp(name.evidence)}(?:[,\\s]+|$)`, 'iu');
    task = task.replace(greeting, '');
  }
  if (dueText) {
    const ending = new RegExp(`\\s+(?:(?:no later than|due|by|before|until|on|at)\\s+)?${escapeRegExp(dueText)}(?=\\s*(?:[,.!?]|$|only if\\b|if\\b|unless\\b|assuming\\b|provided\\b|once\\b))`, 'iu');
    task = task.replace(ending, '');
  }
  task = trimPhrase(task.replace(/\b(?:please|pls)\s*$/iu, ''));
  return task || undefined;
}

function requestNegation(text: string): string | undefined {
  const cue = requestMatch(text);
  if (!cue) return undefined;
  const directive = /\b(?:(?:do not|don['’]?t|never|not)\s+)([\p{L}'’\-]+)/iu;
  const matched = directive.exec(text.slice(cue.index));
  if (!matched) return undefined;
  const absolute = cue.index + matched.index;
  const cueEnd = cue.index + cue[0].length;
  const prefix = text.slice(cueEnd, absolute);
  const isDirect = absolute <= cueEnd || /^\s*(?:(?:please|pls|make sure (?:that )?you)\s+)?$/iu.test(prefix);
  if (!isDirect || /^(?:forget|worry)$/iu.test(matched[1])) return undefined;
  return matched[0];
}

function isDeadline(text: string, dueText: string, hasRequest: boolean): boolean {
  if (priorNarration.test(text)) return false;
  const position = text.toLowerCase().indexOf(dueText.toLowerCase());
  const cueBefore = text.slice(Math.max(0, position - 65), position);
  const cueAfter = text.slice(position + dueText.length);
  if (/\b(?:runs?|lasts?|continues?|stays?|remains?|is open) until\s*$/iu.test(cueBefore)) return false;
  return explicitDeadline.test(cueBefore)
    || /^\s+(?:is|will be)\s+(?:the )?(?:deadline|due date)\b/iu.test(cueAfter)
    || selfTiming.test(dueText)
    || /^(?:by|before|until)\s/iu.test(dueText)
    || (hasRequest && /^(?:tomorrow|today|this |next )/iu.test(dueText));
}

export function* englishConditions(text: string, hasRequest = false): Generator<ConditionMatch> {
  const frame = politeFrame.exec(text);
  const instruction = requestNegation(text);
  const matched = subjectNegation.exec(text) ?? negation.exec(text);
  const positiveReminder = matched && /^(?:do not|don['’]?t) forget\s+to\b/iu.test(text.slice(matched.index));
  const negative = isAcknowledgment(text) || evaluativeNegation.test(text) || instruction || positiveReminder ? undefined : matched;
  let found = false;
  for (const cue of text.matchAll(conditionalCue)) {
    const word = cue[0].toLowerCase();
    const rest = text.slice(cue.index + cue[0].length);
    if (frame && cue.index >= frame.index && cue.index < frame.index + frame[0].length) continue;
    if (word === 'if' && /^\s+(?:you (?:ask me|want my (?:opinion|take|advice)|know what i mean)|i (?:may|might) (?:say|add)|i can be (?:honest|frank)|that makes sense)\b/iu.test(rest)) continue;
    if (word === 'once' && /^\s+(?:again|more|before|a (?:day|week|month|year)|per)\b/iu.test(rest)) continue;
    if (word === 'until' && !(hasRequest && untilClause.test(rest)) && !/\bhold off\b/iu.test(text.slice(0, cue.index))) continue;
    if (word.startsWith('assuming') && /\b(?:was|were|am|are)\s*$/iu.test(text.slice(0, cue.index))) continue;
    if (word === 'provided' && (/\b(?:i|you|we|they|he|she|was|were)\s*$/iu.test(text.slice(0, cue.index)) || /^\s+(?:a|an|the)\s+[\p{L}]+\s*(?:[.?!]|$)/iu.test(rest))) continue;
    const content = rest.split(/[,;.!?]|\s+\b(?:then|please|can you|could you|we can|i will|i'll|we will|we'll)\b/iu)[0];
    const clause = trimPhrase(`${cue[0]}${content}`);
    if (clause.toLowerCase() === word) continue;
    const scoped = subjectNegation.exec(clause) ?? negation.exec(clause) ?? negative;
    found = true;
    yield { clause, negated: Boolean(scoped || instruction) || word === 'unless', predicate: scoped?.[1], negationText: scoped?.[0] };
  }
  if (!found && negative) yield { clause: negative[0], negated: true, predicate: negative[1], negationText: negative[0] };
}

function condition(text: string, hasRequest?: boolean): ConditionMatch | undefined {
  for (const match of englishConditions(text, hasRequest)) return match;
  return undefined;
}

function removeReferences(text: string): string {
  return text.normalize('NFKC')
    .replace(/(?<![\d\p{L}])(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)|\d{2,4})[ .-]\d{2,4}[ .-]\d{3,4}(?!\d)/giu, ' ')
    .replace(/(?<=\b(?:phone|mobile|call|dial|contact|number|ext(?:ension)?)\s*[:#]?\s*)\+?\d{3,15}(?:-\d{3,4})?\b/giu, ' ')
    .replace(/(?<!\p{L})[A-Z]{2,12}-\d{1,12}(?:-\d+)*(?!\w)/giu, ' ')
    .replace(/\b(?:version|v)\s*\d+(?:\.\d+){1,3}\b/giu, ' ')
    .replace(/(?<![\d,.$£€])\b(?:19|20)\d{2}\b(?![,.]\d|\s+(?:unit|dollar|euro|pound|yen|people|cop(?:y|ies)|seat|view|item|piece|server|attendee|box|kg|ms|second|minute|hour|percent|time|record)s?\b)/giu, ' ')
    .replace(/\b(?:two[- ]factor|one[- ]to[- ]one)\b/giu, ' ');
}

const correctionCalendar = new Date(2000, 0, 1, 12);

function correctionValue(text: string, context: RuleContext): { kind: string; text: string } | undefined {
  const date = extractDate(text, 'en', correctionCalendar, true);
  if (date) return { kind: 'date', text: date.evidence };
  const amounts = extractNumbers(removeReferences(text), 'en');
  if (amounts.length === 1) return { kind: 'number', text: amounts[0].evidence };
  const named = names(text, context);
  if (named.length === 1) return { kind: 'name', text: named[0].evidence };
  const labels = englishIdentifierLabels(text);
  if (labels.length === 1) return { kind: 'label', text: labels[0] };
  const noun = /^(?:the|a|an|our|your|my)\s+[\p{L}-]+(?:\s+[\p{L}-]+){0,3}$/iu.test(text);
  return noun ? { kind: 'phrase', text } : undefined;
}

function correctionPair(current: string, old: string, offset: number, end: number, context: RuleContext): CorrectionCue | undefined {
  const time = englishClockTimes(current, true)[0];
  const previousTime = time && englishClockTimes(old, true)[0];
  const currentDate = time && previousTime ? extractDate(current, 'en', correctionCalendar, true)?.value : undefined;
  const previousDate = currentDate && extractDate(old, 'en', correctionCalendar, true)?.value;
  const calendarChanged = previousDate && previousDate !== currentDate;
  const timed = time && previousTime && (englishClockTimes(current).length || englishClockTimes(old).length);
  if (timed && !calendarChanged && time.value !== previousTime.value) {
    return { offset, end, replacement: true, current: time.evidence, previous: previousTime.evidence, explicit: true, clock: true };
  }
  const currentValue = correctionValue(current, context);
  const oldValue = correctionValue(old, context);
  if (!currentValue || currentValue.kind !== oldValue?.kind || currentValue.text.toLowerCase() === oldValue.text.toLowerCase()) return undefined;
  return { offset, end, replacement: true, current, previous: oldValue.kind === 'number' ? old : oldValue.text, explicit: true };
}

const repairSeparator = /\b(?:sorry|scratch that|i (?:meant|mean)|actually(?:[,\s]+make (?:it|that))?)\b[,\s]+/giu;
const contrastiveRepair = /^(?:it(?:['’]s| is|s)|that(?:['’]s| is|s))\s+not\s+(.+?)[,\s]+(?:it(?:['’]s| is|s)|that(?:['’]s| is|s))\s+(.+)/iu;

function correction(text: string, context: RuleContext = {}): CorrectionCue | undefined {
  if (isAcknowledgment(text) || /^sorry(?:[, ]+)?(?:to (?:interrupt|bother)|for (?:the delay|interrupting))\b/iu.test(text)) return undefined;
  const contrast = contrastiveRepair.exec(text);
  if (contrast) {
    const paired = correctionPair(trimPhrase(contrast[2]), trimPhrase(contrast[1]), 0, 0, context);
    if (paired) return paired;
  }
  for (const marker of text.matchAll(repairSeparator)) {
    const before = trimPhrase(text.slice(0, marker.index));
    if (!before) continue;
    const after = trimPhrase(text.slice(marker.index + marker[0].length));
    const paired = correctionPair(after, before, marker.index, marker.index + marker[0].length, context);
    if (paired) return paired;
  }
  const lead = correctionLead.exec(text);
  const make = makeCue.exec(text);
  const mean = meanCue.exec(text);
  const marker = lead ?? make ?? mean;
  const start = marker ? marker.index + marker[0].length : 0;
  const anchored = trimPhrase(text.slice(start));
  const reverse = /^not\s+(.+?)(?:\s*,\s*|\s+(?:but|rather)\s+)(.+)/iu.exec(anchored);
  if (reverse) {
    const cue = correctionPair(trimPhrase(reverse[2]), trimPhrase(reverse[1]), marker?.index ?? 0, start, context);
    if (cue) return cue;
  }
  const compact = /^not\s+(.+)/iu.exec(anchored)?.[1];
  const initial = compact && correctionValue(compact, context);
  if (compact && initial && initial.kind === 'date' && compact.startsWith(initial.text)) {
    const cue = correctionPair(trimPhrase(compact.slice(initial.text.length)), initial.text, marker?.index ?? 0, start, context);
    if (cue) return cue;
  }
  const pair = /^(.*?)(?:\s*,\s*|\s+)not\s+(.+)/iu.exec(anchored);
  if (pair) {
    const cue = correctionPair(trimPhrase(pair[1]), trimPhrase(pair[2]), marker?.index ?? 0, start, context);
    if (cue) return cue;
  }
  const insteadOf = inlineCorrection.exec(anchored);
  if (insteadOf) {
    const cue = correctionPair(trimPhrase(anchored.slice(0, insteadOf.index)), trimPhrase(anchored.slice(insteadOf.index + insteadOf[0].length)), marker?.index ?? 0, start, context);
    if (cue) return cue;
  }
  if (!marker || !anchored) return undefined;
  const current = trimPhrase(anchored.replace(/\s+instead$/iu, ''));
  const previous = trimPhrase(text.slice(0, marker.index));
  if (previous) {
    const cue = correctionPair(current, previous, marker.index, start, context);
    if (cue) return cue;
  }
  if (marker === mean || (marker === make && /\b(?:can|could|would|will|might|may|should|to)\s*$/iu.test(previous))) return undefined;
  const explicit = /\b(?:i meant|let me rephrase|make (?:that|it)|scratch that|correction)\b/iu.test(marker[0]);
  return { offset: marker.index, end: start, replacement: false, current, explicit };
}

export const englishRules: LanguageRules = {
  names,
  request,
  requestNegation,
  replacementTask: (text) => replacementAction.test(text) ? text : undefined,
  isDeadline,
  isQuestion: (text) => /[?？]/u.test(text) || directQuestion.test(text) || openQuestion.test(text),
  isOpenQuestion: (text) => openQuestion.test(text),
  condition,
  correction,
  removeTimes: (text) => text,
  removeReferences,
};
