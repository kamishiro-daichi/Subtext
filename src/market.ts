/**
 * Which market this build is for. `main` and the `en` branch build the English
 * market (the hackathon submission); the `ja` branch sets this to 'ja'.
 * Market packs (default language, phrase packs, readback templates) key off
 * this one constant. See docs/BRANCHES.md.
 */
export type Market = 'en' | 'ja';

export const MARKET: Market = 'en';
