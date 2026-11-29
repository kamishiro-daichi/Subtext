import type { PracticeCopy } from '../i18n/practice';
import { button, element } from '../ui/dom';
import { matchPracticeAnswer } from './answers';
import type { AnswerWindowOptions } from './microphone';
import type { PracticeQuestion } from './script';

interface QuizOptions {
  t: PracticeCopy;
  question: PracticeQuestion;
  index: number;
  total: number;
  now: Date;
  captions: boolean;
  micAvailable: boolean;
  openMic(options: AnswerWindowOptions): void;
  closeMic(): void;
  answer(index: number | null): void;
}

export function quizView(options: QuizOptions) {
  const { t, question } = options;
  const panel = element('section', 'practice-quiz');
  const heading = element('h1', '', question.question);
  heading.tabIndex = -1;
  heading.lang = 'en';
  heading.id = 'practice-question-' + question.id;
  const choices = element('div', 'quiz-options');
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-labelledby', heading.id);
  const controls = element('div', 'quiz-or');
  const status = element('p', 'practice-heard');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  status.hidden = true;
  let answered = false;

  const answers = question.options.map((option, index) => {
    const pick = button(option, () => select(index));
    pick.lang = 'en';
    pick.setAttribute('aria-pressed', 'false');
    choices.append(pick);
    return pick;
  });
  const unsure = button(t.unsure, () => select(null), 'button link-button');

  unsure.classList.add('quiz-unsure');

  if (options.micAvailable) {
    const speak = button(t.answerOutLoud, () => {
      speak.disabled = true;
      status.hidden = false;
      status.textContent = t.hearingYou;
      status.focus({ preventScroll: true });
      const retry = (message: string) => {
        options.closeMic();
        speak.disabled = false;
        status.textContent = message;
      };
      options.openMic({
        onInterim: (text) => { status.textContent = [t.hearingYou, text].join(': '); },
        onFinal(text) {
          const index = matchPracticeAnswer(text, question, options.now);
          if (index !== undefined) select(index);
          else retry(t.heardPick + ' “' + text + '”');
        },
        onTimeout: () => retry(t.micSilence),
        onError: () => retry(t.micError),
      });
    });
    speak.classList.add('voice-answer');
    speak.setAttribute('aria-label', t.answerOutLoud);
    speak.title = t.answerOutLoud;
    speak.replaceChildren();
    controls.append(speak);
  }
  controls.append(unsure);
  panel.append(heading, choices, controls, status);


  function select(index: number | null): void {
    if (answered) return;
    answered = true;
    options.closeMic();
    status.hidden = true;
    status.replaceChildren();
    for (const [item, choice] of answers.entries()) {
      if (item === question.answer) {
        choice.classList.add('quiz-answer');
        choice.setAttribute('aria-label', t.answerLabel + ' · ' + question.options[item]);
      }
      choice.disabled = true;
      choice.setAttribute('aria-pressed', String(item === index));
    }
    controls.hidden = true;
    options.answer(index);
  }

  return { panel, heading };
}
