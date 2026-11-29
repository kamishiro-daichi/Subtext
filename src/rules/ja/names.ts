export function withoutJapaneseHonorific(name: string): string {
  return name.replace(/(?:さん|様|さま|氏)$/u, '');
}
