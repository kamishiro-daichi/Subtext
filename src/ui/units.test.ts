import { expect, it } from 'vitest';
import { keepUnitsTogether } from './units';

it('keeps counts, clock suffixes and monetary units together in rendered text', () => {
  expect(keepUnitsTogether('You caught 4 of 6. Meet at 7:30 p.m. with 25 dollars.'))
    .toBe('You caught 4\u00a0of\u00a06. Meet at 7:30\u00a0p.m. with 25\u00a0dollars.');
  expect(keepUnitsTogether('9 euros or 15 pounds')).toBe('9\u00a0euros or 15\u00a0pounds');
  expect(keepUnitsTogether('$ 12 or 9 USD')).toBe('$\u00a012 or 9\u00a0USD');
  expect(keepUnitsTogether('Meet at seven thirty.')).toBe('Meet at seven\u00a0thirty.');
  expect(keepUnitsTogether('Meet at seven with Jo.')).toBe('Meet at seven with Jo.');
});
