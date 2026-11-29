import { createFirebaseTransport } from './firebase';
import type { Audience } from './guard';
import { createRouter, type DemoLines } from './routing';

export { prepareCloudReview, type CloudReview } from './redaction';
export { buildTwinSummary, type RecapPersona, type TwinSummary } from './recap';
export type { AiLanguage, Audience } from './guard';
export type { AiResult, CloudBlock, InferenceSource, PracticeRecapResult, PracticeRecaps, RecapResult } from './routing';
export type { Preferences } from './prompts';

export function createAi(getAudience: () => Audience, demoLines?: DemoLines) {
  return createRouter(createFirebaseTransport(), getAudience, demoLines);
}
