import type { Pair } from '../i18n/interpreter-lines';
import { lines } from '../i18n/interpreter-lines';
import { accept, answer, ask, decline } from './replies';
import type { Act, Template } from './types';

/**
 * What the interpreter can say about an English line without any model (AGENTS rules 10, 12 and 17).
 *
 * Each situation is one kind of thing a person says (a question, a request, an offer, thanks...) with the replies
 * the listener could give. Nothing here describes the speaker: it names what the line does ("asks you a question"),
 * never who said it. The rows are tried in order, so a narrower row goes before a wider one.
 */
export interface Situation {
  act: Act;
  /** Tested against the words from some point of the line to its end, lower case, no punctuation. */
  pattern: RegExp;
  replies: readonly Template[];
  /** Only at the start of the line: an imperative inside a longer sentence is usually not one. */
  startOnly?: true;
  /** A question or request opener, which words like "know" or "what" before it turn into part of a longer sentence. */
  opener?: true;
}

export const situations: readonly Situation[] = [
  // Ordering and paying.
  { act: 'question', opener: true, pattern: /^(?:is that |will that be )?(?:for )?here or (?:to go|take ?out|takeaway)/, replies: [answer(lines.forHere), answer(lines.toGo)] },
  { act: 'question', opener: true, pattern: /^(?:will that be |is that )?(?:cash or card|card or cash)|^how (?:would|will) you (?:like to )?pay/, replies: [answer(lines.card), answer(lines.cash)] },
  { act: 'question', opener: true, pattern: /^(?:what (?:can|could) i (?:get|do for) you|what would you like(?: to (?:order|have|drink|eat))?$|what will you have|are you ready to order|ready to order)/, replies: [answer(lines.order), ask(lines.moreTime)] },
  { act: 'question', opener: true, pattern: /^(?:anything else|is that all|will that be all|is there anything else)/, replies: [answer(lines.thatsAll), answer(lines.oneMore)] },
  // Checking in.
  { act: 'check', opener: true, pattern: /^(?:any questions|do you have any questions|are there any questions|have any questions)/, replies: [accept(lines.haveQuestion), decline(lines.noQuestion)] },
  { act: 'check', opener: true, pattern: /^(?:does that make sense|do you understand|is that clear|is that (?:ok|okay|alright|all right|fine)\b|does that sound (?:good|ok|okay|right)|do you follow|are you with me|is that right\b|is that correct)/, replies: [accept(lines.understand), ask(lines.explainAgain)] },
  // Being friendly.
  { act: 'social', pattern: /^(?:how are you(?: doing)?|how are things|how(?:'s| is) it going|how have you been|how(?:'s| is) everything|what(?:'s| is) up|how do you do)\b/, replies: [answer(lines.howAreYou)] },
  { act: 'social', pattern: /^(?:nice to meet you|pleased to meet you|good to meet you)/, replies: [answer(lines.niceToMeet)] },
  { act: 'social', pattern: /^(?:my name is|i am called|i'm called|they call me)\b/, replies: [answer(lines.myNameIs)] },
  { act: 'social', pattern: /^(?:welcome (?:to|back|aboard)|congratulations|congrats|good luck|happy birthday|well done|great job)\b/, replies: [answer(lines.thanks)] },
  { act: 'social', pattern: /^(?:hi|hello|hey|good (?:morning|afternoon|evening))\b/, replies: [answer(lines.hello)] },
  { act: 'social', opener: true, pattern: /^(?:thank you|thanks|thanks a lot|thank you so much|i appreciate|much appreciated|cheers)\b/, replies: [answer(lines.welcome)] },
  { act: 'social', pattern: /^(?:i'm sorry|i am sorry|sorry|my bad|my apologies|apologies)\b(?!\s+(?:i mean|i meant|make that))/, replies: [accept(lines.fine)] },
  { act: 'social', pattern: /^(?:excuse me|pardon me)$/, replies: [answer(lines.attention)] },
  { act: 'social', pattern: /^(?:bye|goodbye|see you|see ya|take care|have a (?:good|great|nice|lovely)|talk to you later|catch you later|good night|until next time|enjoy your)\b/, replies: [answer(lines.bye)] },
  // Wanting something from the listener, politely or directly.
  { act: 'request', pattern: /^(?:i was wondering if|i wonder if|i'd like you to|i would like you to|i need you to|i have to ask you to|could i ask you to|may i ask you to|would it be possible|if you don't mind|it would be great if you could|it'd be great if you could|i'd appreciate it if|i would appreciate it if|would you be able to|are you able to|do you think you could|do you think you can)\b/, replies: [accept(lines.canDo), decline(lines.cannotDo), ask(lines.tellMore)] },
  { act: 'request', opener: true, pattern: /^(?:do you mind|would you mind)\b/, replies: [accept(lines.dontMind), decline(lines.ratherNot)] },
  { act: 'request', opener: true, pattern: /^(?:is it|would it be) (?:ok|okay|all right|alright|fine) (?:if|to)\b/, replies: [accept(lines.fineIf), decline(lines.ratherNotMe)] },
  { act: 'request', opener: true, pattern: /^(?:can|may|could) i (?:see|check) your\b/, replies: [accept(lines.hereYouGo), decline(lines.notWithMe)] },
  { act: 'offer', opener: true, pattern: /^(?:can|may|could) i (?:help|get you|offer you|take your|take that|show you|give you|bring you|carry)\b/, replies: [accept(lines.yesPlease), decline(lines.noThanks)] },
  { act: 'request', opener: true, pattern: /^(?:can|may|could) i (?:have|get|use|borrow|take|sit|join|ask|try|park|leave|come|go)\b/, replies: [accept(lines.fineIf), decline(lines.ratherNotMe)] },
  { act: 'question', opener: true, pattern: /^(?:can|could) you (?:speak|swim|drive|cook|read|write|play|understand|ride|use|type)\b/, replies: [accept(lines.abilityYes), decline(lines.abilityNo)] },
  // Offers and invitations.
  { act: 'offer', opener: true, pattern: /^(?:would you like|do you want|would you care for)\s+(?:some|a|an|any|more|another|something|anything|the|this|that|your)\b/, replies: [accept(lines.yesPlease), decline(lines.noThanks)] },
  { act: 'invite', opener: true, pattern: /^(?:would you like to|do you want to|do you wanna|are you up for|do you feel like|care to|are you coming|are you joining|will you join|can you join)\b/, replies: [accept(lines.soundsGood), decline(lines.notThisTime), ask(lines.tellYouLater)] },
  { act: 'invite', opener: true, pattern: /^(?:how about|what about|why don't we|why don't you|shall we|should we|let's)\b/, replies: [accept(lines.worksForMe), decline(lines.doesNotWork), ask(lines.another)] },
  { act: 'request', opener: true, pattern: /^(?:can|could|would|will) you (?:please |possibly |maybe |just )?\p{L}+/u, replies: [accept(lines.canDo), decline(lines.cannotDo), ask(lines.tellMore)] },
  // Being told what to do or offered help.
  { act: 'instruction', pattern: /^(?:you (?:need|have|must|should|ought) to|you'll need to|you will need to|you've got to|you'd better|make sure|be sure to|remember to|don't forget|please (?:remember|make sure|fill|sign|show|bring|send|give|write|take|wait|follow|come|sit|check|turn|read|put|open|close|call|tell|let))\b/, replies: [accept(lines.willDo), ask(lines.showMe), decline(lines.cannotDoIt)] },
  { act: 'instruction', startOnly: true, pattern: /^(?:fill (?:in|out)|sign|show me|bring|send|give me|write|take|wait|follow|come|sit|check|turn|read|put|open|close|call|tell me|let me know (?!if\b))\b/, replies: [accept(lines.willDo), ask(lines.showMe), decline(lines.cannotDoIt)] },
  { act: 'offer', pattern: /^(?:let me know if|feel free to|don't hesitate to|i can help|i can show you|i'll help|i'll show you|i can get you|happy to help|glad to help)\b/, replies: [accept(lines.thankHelp), answer(lines.askIfNeed)] },
  // Questions about the listener.
  { act: 'question', opener: true, pattern: /^(?:where (?:are you|do you|did you) (?:from|come from)|where you from|(?:which|what) country (?:are you|do you come))/, replies: [answer(lines.from)] },
  { act: 'question', opener: true, pattern: /^(?:what(?:'s| is) your name|your name|may i have your name|can i (?:get|have) your name|what should i call you|who are you)/, replies: [answer(lines.name)] },
  { act: 'question', opener: true, pattern: /^(?:what do you (?:do|study)|what are you studying|what(?:'s| is) your (?:major|job)|what are you majoring in|where do you work|what do you do for work)/, replies: [answer(lines.studying), answer(lines.working)] },
  { act: 'question', opener: true, pattern: /^(?:what do you think|what(?:'s| is) your (?:opinion|view)|how do you feel about)/, replies: [answer(lines.think), decline(lines.notSureYet)] },
  { act: 'question', opener: true, pattern: /^why\b/, replies: [answer(lines.because), ask(lines.whatMean)] },
  { act: 'question', opener: true, pattern: /^(?:what time is it|what(?:'s| is) the time|do you have the time)/, replies: [answer(lines.itIsAbout)] },
  { act: 'question', opener: true, pattern: /^(?:when (?:can|could|will|would|do|did|are|is|should|shall)|what time|what day|which day)\b/, replies: [ask(lines.whatTime), decline(lines.tellLater)] },
  { act: 'question', opener: true, pattern: /^(?:which|what (?:kind|type|sort) of)\b/, replies: [answer(lines.like), ask(lines.choices)] },
  { act: 'question', opener: true, pattern: /^how (?:much|many|long|often|far|old)\b/, replies: [answer(lines.about), decline(lines.notSure)] },
  { act: 'question', opener: true, pattern: /^(?:what|where|who|whom|whose|how)\b/, replies: [decline(lines.notSure), ask(lines.simpler)] },
];

/**
 * Short answers to a yes/no question that starts with an auxiliary verb ("Are you free…" → "Yes, I am."), each with
 * its Japanese meaning. Questions about someone or something else get a plain "Yes." and "No.".
 */
export function shortAnswers(auxiliary: string, subject: string): [Pair, Pair] {
  const you: Record<string, [string, string]> = {
    are: ['Yes, I am.', 'No, I’m not.'], do: ['Yes, I do.', 'No, I don’t.'], did: ['Yes, I did.', 'No, I didn’t.'],
    have: ['Yes, I have.', 'No, I haven’t.'], had: ['Yes, I had.', 'No, I hadn’t.'], was: ['Yes, I was.', 'No, I wasn’t.'],
    were: ['Yes, I was.', 'No, I wasn’t.'], can: ['Yes, I can.', 'No, I can’t.'], could: ['Yes, I could.', 'No, I couldn’t.'],
    will: ['Yes, I will.', 'No, I won’t.'], would: ['Yes, I would.', 'No, I wouldn’t.'], should: ['Yes, I should.', 'No, I shouldn’t.'],
  };
  const it: Record<string, [string, string]> = {
    is: ['Yes, it is.', 'No, it isn’t.'], was: ['Yes, it was.', 'No, it wasn’t.'], does: ['Yes, it does.', 'No, it doesn’t.'],
    did: ['Yes, it did.', 'No, it didn’t.'], has: ['Yes, it has.', 'No, it hasn’t.'], will: ['Yes, it will.', 'No, it won’t.'],
    can: ['Yes, it can.', 'No, it can’t.'], would: ['Yes, it would.', 'No, it wouldn’t.'],
  };
  const there: Record<string, [string, string]> = {
    is: ['Yes, there is.', 'No, there isn’t.'], are: ['Yes, there are.', 'No, there aren’t.'], was: ['Yes, there was.', 'No, there wasn’t.'],
  };
  const table = subject === 'you' ? you : subject === 'there' ? there : subject === 'it' || subject === 'this' || subject === 'that' ? it : null;
  const pair = table?.[auxiliary];
  return pair ? [[pair[0], lines.yes[1]], [pair[1], lines.no[1]]] : [lines.yes, lines.no];
}
