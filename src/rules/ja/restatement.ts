export function putJapaneseConditionFirst(text: string, condition?: string): string {
  if (!condition || !/(?:場合(?:は|だけ|のみ)?|限り|とき(?:は|だけ)|なら(?:ば)?|たら|だけ)$/u.test(condition)) return text;
  const index = text.lastIndexOf(condition);
  if (index <= 0 || !/^[。！？.!?]*$/u.test(text.slice(index + condition.length).trim())) return text;
  const before = text.slice(0, index).trim();
  if (!/[、，,]$/u.test(before)) return text;
  const action = before.slice(0, -1).trim();
  if (!action || /[。！？]$/u.test(action)) return text;
  return condition + '、' + action + (/[。！？]$/u.test(text) ? text.at(-1) : '。');
}

export function joinJapaneseRepair(text: string): { before: string; joined: string; punctuation: string } | undefined {
  const pair = /^([^。！？]+)([。！？])\s*((?:失礼(?:いた)?しました|失礼(?!ですが|な)|あ[、，,\s]*違います|違います)[^。！？]+)[。！？]?$/u.exec(text);
  return pair ? { before: pair[1], joined: pair[1] + '、' + pair[3], punctuation: pair[2] } : undefined;
}
