// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { calibrationTerms, twinSetup } from './twin-setup';

it.each(['en', 'ja'] as const)('offers three terms per level for %s and lets users skip the whole check', (lang) => {
  const setup = twinSetup(lang, lang);
  expect(calibrationTerms(lang).map(({ level }) => level)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3]);
  expect(setup.section.querySelector('details')?.open).toBe(false);
  expect(setup.section.querySelectorAll('input[type=radio]')).toHaveLength(18);
  expect(setup.section.querySelectorAll('input[type=checkbox]')).toHaveLength(7);
  expect(setup.read().event).toEqual({ type: 'calibrate', words: [], priorFeatures: [] });
});

it('keeps explicit answers and never treats the remaining terms as unknown', () => {
  const setup = twinSetup('en', 'en');
  const [known, unsure] = setup.section.querySelectorAll<HTMLInputElement>('input[type=radio]');
  unsure.checked = true;
  unsure.dispatchEvent(new Event('change'));
  const prior = setup.section.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  prior.checked = true;
  prior.dispatchEvent(new Event('change'));
  expect(known.checked).toBe(false);
  expect(setup.read().event).toEqual({
    type: 'calibrate', words: [{ id: 'en:029', level: 1, known: false }], priorFeatures: ['number'],
  });
  const localized = twinSetup('ja', 'en', setup.read());
  expect(localized.read()).toEqual(setup.read());
  localized.setLanguage('ja');
  expect(localized.read().event).toEqual({ type: 'calibrate', words: [], priorFeatures: ['number'] });
});
