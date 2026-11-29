export interface AudioState {
  voices: string[];
  utterances: string[];
  microphoneStarts: number;
  microphoneOpen: boolean;
  speaking: boolean;
  violations: string[];
}

interface AudioFixture {
  state(): AudioState;
  hear(text: string, confidence?: number): void;
}

declare global {
  interface Window {
    subtextTestAudio: AudioFixture;
  }
}

// Installed before the page starts. The production app supplies every input to
// this browser boundary just as it would to the native speech APIs.
export function stubBrowserAudio(): void {
  class Utterance {
    voice?: { name: string; localService: boolean };
    lang = 'en-US';
    rate = 1;
    pitch = 1;
    onstart?: () => void;
    onend?: () => void;
    constructor(readonly text: string) {}
  }

  const voices = ['Local Avery', 'Local Rin', 'Local Vale'].map((name, index) => ({
    name, voiceURI: name, lang: 'en-US', localService: true, default: index === 0,
  }));
  const state: AudioState = {
    voices: [], utterances: [], microphoneStarts: 0,
    microphoneOpen: false, speaking: false, violations: [],
  };
  let speaking: Utterance | undefined;
  let timer: number | undefined;
  let timeRemaining = 0;
  let started = 0;
  let paused = false;
  let microphone: Recognition | undefined;

  function violation(message: string): never {
    state.violations.push(message);
    throw new Error(message);
  }

  function armVoice(): void {
    const current = speaking;
    if (!current) return;
    started = Date.now();
    state.speaking = true;
    timer = window.setTimeout(() => {
      if (current !== speaking) return;
      timer = undefined;
      speaking = undefined;
      state.speaking = false;
      current.onend?.();
    }, timeRemaining);
  }

  const synthesis = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak(utterance: Utterance) {
      if (microphone) violation('A voice was started while the microphone was open.');
      if (speaking) violation('A voice was started before the previous line ended.');
      if (!utterance.voice?.localService) violation('A practice line selected a non-local voice.');
      state.voices.push(utterance.voice.name);
      state.utterances.push(utterance.text);
      speaking = utterance;
      paused = false;
      timeRemaining = Math.max(1_600, Math.round(utterance.text.split(/\s+/u).length * 450 / utterance.rate));
      armVoice();
      utterance.onstart?.();
    },
    pause() {
      if (!speaking || paused) return;
      paused = true;
      clearTimeout(timer);
      timeRemaining = Math.max(0, timeRemaining - (Date.now() - started));
      state.speaking = false;
    },
    resume() {
      if (!paused) return;
      paused = false;
      armVoice();
    },
    cancel() {
      clearTimeout(timer);
      speaking = undefined;
      state.speaking = false;
      paused = false;
    },
  });

  interface Result {
    isFinal: boolean;
    0: { transcript: string; confidence?: number };
  }

  Object.defineProperties(synthesis, {
    speaking: { get: () => Boolean(speaking) },
    paused: { get: () => paused },
  });

  class Recognition {
    processLocally = false;
    lang = 'en-US';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onstart?: () => void;
    onresult?: (event: { resultIndex: number; results: Result[] }) => void;
    private results: Result[] = [];

    hear(text: string, confidence?: number): void {
      const resultIndex = this.results.length;
      this.onresult?.({ resultIndex, results: [...this.results, { isFinal: false, 0: { transcript: text } }] });
      this.results.push({ isFinal: true, 0: { transcript: text, confidence } });
      this.onresult?.({ resultIndex, results: [...this.results] });
    }

    static async available(options: { langs: string[]; processLocally: boolean }): Promise<string> {
      if (!options.processLocally) violation('Recognition checked a non-local route.');
      return options.langs.includes('en-US') ? 'available' : 'unavailable';
    }

    start(): void {
      if (!this.processLocally) violation('Recognition opened a non-local route.');
      if (state.speaking) violation('The microphone opened while a voice was speaking.');
      if (microphone) violation('The microphone opened twice.');
      microphone = this;
      state.microphoneOpen = true;
      state.microphoneStarts++;
      this.onstart?.();
    }

    abort(): void {
      if (microphone !== this) return;
      microphone = undefined;
      state.microphoneOpen = false;
    }
  }

  Object.defineProperties(window, {
    speechSynthesis: { configurable: true, value: synthesis },
    SpeechSynthesisUtterance: { configurable: true, value: Utterance },
    SpeechRecognition: { configurable: true, value: Recognition },
    subtextTestAudio: { value: {
      state: () => structuredClone(state),
      hear(text: string, confidence?: number) {
        if (!microphone) violation('The test spoke outside an open microphone window.');
        microphone.hear(text, confidence);
      },
    } satisfies AudioFixture },
  });
}
