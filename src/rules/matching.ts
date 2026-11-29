import type { NameMatch, RuleContext } from './types';

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

export function configuredNames(context: RuleContext): string[] {
  const names = [...new Set([context.ownName ?? '', ...(context.registeredNames ?? [])].map((name) => name.trim()))];
  return names.filter(Boolean).sort((left, right) => right.length - left.length);
}

export function uniqueNames(matches: NameMatch[]): NameMatch[] {
  const sorted = matches.sort((left, right) => left.offset - right.offset || right.evidence.length - left.evidence.length);
  const chosen: NameMatch[] = [];
  for (const name of sorted) {
    const repeated = chosen.some((item) => item.evidence.toLowerCase() === name.evidence.toLowerCase());
    const overlaps = chosen.some((item) => item.offset + item.evidence.length > name.offset);
    if (!repeated && !overlaps) chosen.push(name);
  }
  return chosen;
}

export function trimPhrase(text: string): string {
  return text.replace(/^[\s,，、:：.。!?！？]+|[\s,，、:：.。!?！？]+$/gu, '');
}
