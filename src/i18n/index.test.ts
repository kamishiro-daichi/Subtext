import { describe, expect, it } from 'vitest';
import { MARKET } from '../market';
import { DEFAULT_LANGUAGE, languageNames, messages } from './index';

describe('interface languages', () => {
  it('defaults to the market language and supplies a Japanese translation for every label', () => {
    expect(DEFAULT_LANGUAGE).toBe(MARKET);
    expect(Object.keys(messages.ja).sort()).toEqual(Object.keys(messages.en).sort());
    expect(languageNames.ja).toBe('日本語');
  });
});
