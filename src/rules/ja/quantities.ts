const letterScales: Readonly<Record<string, number>> = { k: 1_000, m: 1_000_000, b: 1_000_000_000 };
const attachedUnit = /^(?:kg|mg|km|cm|mm|m[lL]|[kKmMgGtT][bB]|kWh|MHz|GHz|Hz|dB|ms|GBps|Mbps)(?![A-Za-z0-9])/iu;
const amountUnit = /^\s*(?:円|米ドル|ドル|ユーロ|ポンド|人|名|件|個|台|本|枚|社|組|回|冊|席|脚|万|億|ユーザー|アクセス|ビュー|バイト|グラム|メートル|リットル|users?\b|dollars?\b|views?\b)/iu;
const identifierPrefix = /(?:番号|ID|ページ|バージョン|第|#)\s*(?:は|が|の|[:：])?\s*$/iu;
const continuedIdentifier = /(?:[A-Za-z]-?|(?:番号|ID|ページ|バージョン)\s*(?:は|が|の|[:：])?\s*)[0-9]+(?:[.-][0-9]+)*[.-]$/iu;
const finalDigits = /下\s*[0-9〇零一二三四五六七八九十百]+\s*桁\s*(?:は|が|の|[:：])?\s*$/u;
const identifierSuffix = /^\s*(?:号室|番(?:目|地)?|階(?!建て|分))/u;
const exactLabel = /^(?:(?=[A-Za-z0-9.-]*[A-Za-z])(?=[A-Za-z0-9.-]*[0-9])[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*|[0-9〇零一二三四五六七八九十百]+(?:番|号室|階))$/u;

function afterMatch(match: RegExpMatchArray, text: string): string {
  const end = (match.index ?? 0) + match[0].trimEnd().length;
  return text.slice(end, end + 24);
}

function hasAttachedUnit(match: RegExpMatchArray, following: string): boolean {
  return attachedUnit.test((match.groups?.scale ?? '') + following);
}

export function japaneseLetterScale(match: RegExpMatchArray, text: string): number {
  const scale = match.groups?.scale;
  if (!scale || hasAttachedUnit(match, afterMatch(match, text))) return 1;
  return letterScales[scale.toLowerCase()] ?? 1;
}

/** Classifies a candidate before converting it. The source span and offsets stay literal. */
export function isJapaneseQuantityMatch(match: RegExpMatchArray, text: string): boolean {
  const index = match.index ?? 0;
  const before = text.slice(Math.max(0, index - 48), index);
  const following = afterMatch(match, text);
  if (/[A-Za-z]$/u.test(before) || identifierPrefix.test(before) || continuedIdentifier.test(before) || finalDigits.test(before)) return false;
  if (identifierSuffix.test(following) || (/下\s*$/u.test(before) && /^\s*桁/u.test(following))) return false;
  if (/^\s*ページ/u.test(following) && !/(?:全|計|合計|約|最大)\s*$/u.test(before) &&
      !/^\s*ページ\s*(?:分|あります|ありますか|ありますね|ありますよ|ある)/u.test(following)) return false;
  const attached = (match.groups?.scale ?? '') + following;
  if (!/^[A-Za-z]/u.test(attached) || hasAttachedUnit(match, following)) return true;
  return Boolean(match.groups?.scale && (match[1] || match[4] || amountUnit.test(following)));
}

export function isJapaneseIdentifierLabel(value: string): boolean {
  const label = value.normalize('NFKC');
  if (!exactLabel.test(label)) return false;
  return !attachedUnit.test(label.replace(/^[0-9]+(?:\.[0-9]+)?/u, ''));
}
