import { expect, it } from 'vitest';

// AGENTS rule 19 and THEORY.md I2: no score, grade, percentage, rank, level, streak,
// trend or count of misses about the user in any user-facing string.
const modules = import.meta.glob<Record<string, unknown>>(['./*.ts', '!./*.test.ts'], { eager: true });

function strings(value: unknown, path: string, out: [string, string][]): [string, string][] {
  if (typeof value === 'string') out.push([path, value]);
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) strings(child, `${path}.${key}`, out);
  }
  return out;
}

const scoring = [
  /\{n\}\s*(?:of|\/)\s*\{(?:m|total)\}/i, /\b\d+\s+of\s+\d+\b/i, /\b(?:score|scored|streak|grade|ranking|rank)\b/i,
  /\bpercent\b|\d\s*%/i, /\bmissed\b/i, /\byou caught\b/i,
  /問中/u, /点数|スコア|連続記録|ランキング|聞き逃しました/u,
];

it('has no scoring language in any user-facing string', () => {
  const all = Object.entries(modules).flatMap(([file, exports]) => strings(exports, file, []));
  expect(all.length).toBeGreaterThan(200);
  const hits = all.filter(([, text]) => scoring.some((pattern) => pattern.test(text)));
  expect(hits).toEqual([]);
});
