const reviews = new WeakSet<CloudReview>();
const MAX_TEXT_BYTES = 6_000;

export interface CloudReview {
  readonly text: string;
}

export function isModelInput(text: string): boolean {
  return Boolean(text.trim()) && new TextEncoder().encode(text).length <= MAX_TEXT_BYTES;
}

const redactions: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:https?:\/\/|www\.)\S+/giu, '[LINK]'],
  [/\b[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+\.[a-z]{2,}\b/giu, '[EMAIL]'],
  [/(?<!\w)@[\w.\-]+/gu, '[HANDLE]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]'],
  [/(?<!\d)\d{4}(?:[ -]\d{4}){2}[ -]\d{3,4}(?!\d)/g, '[NUMBER]'],
  [/(?<!\d)(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)|\d{2,4})[ .-]\d{2,4}[ .-]\d{3,4}(?!\d)/g, '[PHONE]'],
  [/(?<!\d)(?:\+\d{10,15}|0\d{9,10})(?!\d)/g, '[PHONE]'],
  [/(?<=〒)\s*\d{3}-\d{4}\b/gu, '[POSTCODE]'],
  [/\b\d{1,6}\s+(?:[\p{L}.]+\s+){1,4}(?:street|st\.?|avenue|ave\.?|road|rd\.?|lane|ln\.?|drive|dr\.?)\b/giu, '[ADDRESS]'],
  [/\b(?:Mr|Mrs|Ms|Dr)\.?\s+\p{Lu}[\p{L}'’\-]+(?:\s+\p{Lu}[\p{L}'’\-]+){0,2}/gu, '[NAME]'],
  [/(\b(?:my name is|I am|I'm|dear)\s+)\p{Lu}[\p{L}'’\-]+(?:[ \t]+\p{Lu}[\p{L}'’\-]+){0,2}/gu, '$1[NAME]'],
  [/(?<![\p{L}])\p{Lu}[\p{Ll}'’\-]{1,}[ \t]+\p{Lu}[\p{Ll}'’\-]{1,}(?![\p{L}])/gu, '[NAME]'],
  [/[\p{Script=Han}\p{Script=Katakana}]{1,8}(?:さん|さま|様|氏|部長|課長)/gu, '[NAME]'],
  [/((?:氏名|住所|電話番号|口座番号|会員番号|社員番号|name|address|(?:account|employee|staff|customer)\s*(?:id|number))\s*[:：]\s*)[^\n,;。]+/giu, '$1[REDACTED]'],
];

export function prepareCloudReview(text: string): CloudReview | null {
  if (!isModelInput(text)) return null;
  // NFKC recognizes full-width contact digits and delimiters without carrying
  // the unredacted original into the review object.
  let redacted = text.normalize('NFKC');
  for (const [pattern, replacement] of redactions) redacted = redacted.replace(pattern, replacement);
  if (!isModelInput(redacted)) return null;
  const review = Object.freeze({ text: redacted });
  reviews.add(review);
  return review;
}

export function takeCloudReview(review: CloudReview): string | null {
  return reviews.delete(review) ? review.text : null;
}
