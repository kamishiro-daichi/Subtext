import { configuredNames, escapeRegExp, trimPhrase, uniqueNames } from '../matching';
import { extractDate, extractNumbers } from '../normalize';
import type { ConditionMatch, CorrectionCue, LanguageRules, NameMatch, RuleContext } from '../types';
import { isJapaneseIdentifierLabel } from './quantities';

const title = '准教授|助教授|教授|先生|副社長|社長|専務|常務|本部長|部長|課長|係長|主任|店長|所長|室長|局長|委員長|さん|さま|様';
const titles = new RegExp(`([\\p{Script=Han}々]{1,5}?|[\\p{Script=Katakana}ー]{2,14}|[\\p{Script=Hiragana}]{2,5}?|[A-Za-z]+)(${title})(?!々)`, 'gu');
const titleEnd = new RegExp(`(?:${title})$`, 'u');
const leadingTitle = new RegExp(`^(?:${title})`, 'u');
const generic = /^(?:皆|みな|みなみな|たく|沢|お客|お客様|客|奥|夫|患者|店員|看護師|お姉|お兄|お父|お母|子供|父|母|姉|兄|経理|営業|人事|開発|総務|代理|旧|副|現|前|元|次|新)$/u;
const requestCue = /お願い(?:できますか|できませんか|できる(?:かな)?|(?:を)?したい(?:です)?|いたします|します)|(?:て|で)\s*(?:もら(?:えますか|えませんか|える(?:かな)?|って|えます)|いただ(?:けますか|けませんか|ける(?:かな)?|けます|いて)|くれ(?:る|ますか|ませんか|ます)|ください|下さい|ほしい|おいて|おくれ)|[いきぎしちじにびみりえけげせてでねべめれっん]といて|やっといて/u;
const bareClosing = /^(?:(?:どうぞ|では|じゃあ)\s*)?(?:よろしく\s*)?お願い(?:いた)?します$/u;
const leadIn = /^(?:(?:えー+と?|えっと|あー+|うーん+|あのー+|すみませんが|恐れ入りますが|申し訳(?:あり|ござい)ませんが|恐縮ですが|もしよければ|悪いんだけど)[、，,\s]*|(?:はい|うん|ええ|あの)(?:[、，,\s]+|(?=よろしく)))+/u;
const politeCondition = /^(?:もし(?:も)?\s*)?(?:ご?都合がよければ|(?:可能|大丈夫)であれば|差し支えなければ|(?:でき|よろしけ|よけ)れば|構わなければ)[、，,\s]*/u;
const conditionCue = /(?:ない限り|なければ|場合(?:は|だけ|のみ)?|(?<!議事|式の)次第(?:では|で)?(?!に)|限り(?:は|で)?|とき(?:は|だけ)|なら(?:ば)?(?!では|ない|なかった)|(?<=[\p{Script=Han}いきぎしちじにびみりえけげせてでねべめれっん])(?:たら|だら)(?!こ|い|け|だら|れば)|(?<!例|たと)[えけげせてでねべめれ]ば|(?<!いた)だけ(?!ど|れど))/u;
const negativeCue = /(?:ません(?:でした)?|なかった|ない|せず|[かがさたなばまらわ]ず)(?!(?:でした)?\s*か(?!ら)|で(?:す)?\s*[か？?]|ほど|なら|ことはない)/gu;
const prohibition = /ないで\s*(?:ください|下さい)/u;
const negatedClauseStart = /[、，,;；]|(?:場合(?:は|だけ|のみ)?|なければ|けれども|けれど|なので|ですが|そして|から)(?=[^、，,])/u;
const explicitCorrection = /(?:^|[、，,\s])(?:訂正(?:します|ですが|です)|正しくは|間違えました|言い直します|あ[、，,\s]*違(?:います|う)|違う(?=[、，,\s]))/u;
const repairMarker = /(?:あ[、，,\s]*違います|(?:[、，,;；\s]+|^)?(?:失礼(?:いた)?しました|失礼(?!ですが|な)|違います))/u;
const mildCorrection = /(?:^|[、，,\s])(?:あ[、，,\s]*)?(?:やっぱり|やはり|いや(?=[、，,\s0-9０-９一二三四五六七八九十月火水木金土日]))|やっぱり/u;
const replacementCue = /(?:ではなくて|ではなく(?!て)|じゃなくて|でなくて|でなく(?!て))(?![、，,\s]*(?:良い|いい|構わ|困る|大丈夫|はなら))/u;
const openQuestion = /(?:どう思(?:います|う)(?:か|[?？]|$)|どうお考え(?:ですか|です|でしょうか)|意見を聞かせ(?:て|てください))/u;
const questionCue = /(?:ですか|ますか|でしょうか|できるかな?|できないか|もらえるか|いただけるか|どう思う|ど(?:こ|れ|んな|う).{0,20}(?:か|[?？]))/u;
const clock = /[0-9０-９〇零一二三四五六七八九十百]+時(?!間)(?:[0-9０-９〇零一二三四五六七八九十百]+分|半)?/gu;
const counter = '[0-9０-９〇零一二三四五六七八九十百千]+';
const references = [
  String.raw`第\s*${counter}\s*(?:章|節|項|条|版|話|会議室)`,
  String.raw`${counter}\s*(?:番会議室|号室|号棟|階(?!建て|分))`,
  String.raw`(?:[0-9０-９〇零一二三四五六七八九]{4}|(?:令和|平成|昭和)${counter})年`,
  String.raw`(?:番号|ID)\s*(?:は|が|の|[:：])?\s*(?:[A-ZＡ-Ｚ]{1,6}[‐−－-]?)?${counter}(?:[‐−－-]${counter})*`,
  String.raw`(?:[Vv](?:er(?:sion)?)?\.?\s*)\d+(?:\.\d+)+`,
  '[0-9０-９]{2,4}[‐−－-][0-9０-９]{2,4}[‐−－-][0-9０-９]{3,4}',
];
const reference = new RegExp(references.join('|'), 'gu');
const acknowledgment = /^(?:いや[、，,\s]*)?(?:いずれ|どちら|どっち|それ)でも[、，,\s]*(?:大丈夫|構いません|問題(?:は|が)?(?:ありません|ない))(?:です|よ|ね)*$/u;

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja', { granularity: 'word' }) : undefined;

function names(text: string, context: RuleContext): NameMatch[] {
  const matches: NameMatch[] = [];
  const own = (context.ownName ?? '').trim().replace(titleEnd, '');
  const known = configuredNames(context).map((name) => name.replace(titleEnd, ''));
  for (const match of text.matchAll(titles)) {
    const base = known.find((name) => match[1].endsWith(name)) ?? match[1];
    if (generic.test(base) || /(?:部門|担当者|保護者|利用者)$/u.test(base)) continue;
    const evidence = `${base}${match[2]}`;
    const offset = match.index + match[0].length - evidence.length;
    matches.push({ evidence, offset, own: base === own });
  }
  const wordStarts = new Set(segmenter ? Array.from(segmenter.segment(text), (part) => part.index) : []);
  for (const name of known) {
    if (!name) continue;
    for (const match of text.matchAll(new RegExp(escapeRegExp(name), 'gu'))) {
      const after = text.slice(match.index + name.length);
      const before = text.slice(0, match.index);
      const cleanStart = !before || !/[\p{Script=Han}々A-Za-z]$/u.test(before) || wordStarts.has(match.index);
      const cleanEnd = !after || !/^[\p{Script=Han}々A-Za-z]/u.test(after) || leadingTitle.test(after);
      if (cleanStart && cleanEnd) matches.push({ evidence: match[0], offset: match.index, own: name === own });
    }
  }
  return uniqueNames(matches);
}

function request(text: string, named: NameMatch[], dueText?: string): string | undefined {
  const spoken = trimPhrase(trimPhrase(text).replace(leadIn, ''));
  if (bareClosing.test(spoken)) return undefined;
  const cue = requestCue.exec(spoken);
  if (!cue) return undefined;
  let task = spoken.replace(politeCondition, '');
  if (dueText) {
    const deadline = new RegExp(`${escapeRegExp(dueText)}(?:\\s*(?:の)?${clock.source})?\\s*(?:まで(?:に)?|中\\s*に|に)?`, 'u');
    task = task.replace(deadline, ' ');
  }
  for (const name of named) {
    const addressee = new RegExp(`^${escapeRegExp(name.evidence)}(?:には|に|は)?[、，,\\s]*`, 'u');
    task = trimPhrase(task).replace(addressee, ' ');
  }
  task = trimPhrase(task.replace(leadIn, ''));
  const subject = /^(.{1,42}?)の件/u.exec(task)?.[1];
  if (subject) return trimPhrase(subject);
  if (bareClosing.test(task) && named.length === 0 && !dueText) return undefined;
  if (bareClosing.test(task) && (named.length > 0 || dueText)) return '';
  if (task) return task;
  if (cue[0] === 'やっといて') return cue[0];
  return named.length || dueText ? '' : undefined;
}

function replacementTask(text: string): string | undefined {
  return /(?:を|に).{1,48}(?:して|送って|渡して|見て|止めて|書いて|出して|戻して|選んで)$/u.test(text) ||
    new RegExp(`^${clock.source}$`, 'u').test(text)
    ? text : undefined;
}

function isDeadline(text: string, dueText: string, hasRequest: boolean): boolean {
  if (/まで(?:の)?\s*(?:経緯|履歴|記録|流れ|結果|推移|過程)|過去の(?:納期|締め切り)/u.test(text)) return false;
  const index = text.indexOf(dueText);
  const before = text.slice(0, index);
  const after = text.slice(index + dueText.length);
  if (/(?:先週|先月|昨年|昨日)(?:の)?\s*$/u.test(before)) return false;
  return /締(?:め)?切(?:り)?|期限|納期|期日/u.test(text)
    || /^(?:\s*(?:の)?(?:早朝|朝|昼|お昼|夕方|夜|午前中|午後中|[0-9０-９一二三四五六七八九十]+時))?\s*(?:まで(?:に)?|必着)/u.test(after)
    || (/^\s*中\s*に/u.test(after) || (/(?:曜(?:日)?|日|あす|あした|あさって)\s*中$/u.test(dueText) && /^\s*に/u.test(after)))
    || /^(?:EOD|終業時|営業時間内|当日中|今週中|来週中|今月中|来月中|年内|本日中|今日中|きょう中)$/iu.test(dueText)
    || (/^(?:週明け|午前中)$/u.test(dueText) && /^\s*に(?=[^はも])/u.test(after))
    || (hasRequest && /^(?:来週|月末|今月末|明後日|あさって|明日|あす|あした|今日|本日|午前中|週明け)/u.test(dueText));
}

function negationSpan(text: string, at: number, length: number): string | undefined {
  const start = text.slice(0, at).split(negatedClauseStart).at(-1) ?? '';
  const verb = (start.split(/(?:を|が|は|に|へ|で|まだ)/u).at(-1) ?? '').trimStart();
  return verb ? verb + text.slice(at, at + length) : undefined;
}

function requestNegation(text: string): string | undefined {
  const negative = prohibition.exec(text);
  return negative ? negationSpan(text, negative.index, 'ない'.length) ?? 'ない' : undefined;
}

function condition(text: string): ConditionMatch | undefined {
  if (acknowledgment.test(trimPhrase(text))) return undefined;
  const courtesy = text.replace(leadIn, '');
  const polite = requestCue.test(courtesy) ? politeCondition.exec(courtesy) : null;
  const clauseText = polite ? courtesy.slice(polite[0].length) : courtesy;
  const cue = conditionCue.exec(clauseText);
  const negatives = [...clauseText.matchAll(negativeCue)].filter((match) => {
    const before = clauseText.slice(0, match.index);
    const after = clauseText.slice(match.index + match[0].length);
    if (/(?:すみ|済み|すい|申し訳(?:あり|ござい))$/u.test(before) && /^ません/u.test(match[0])) return false;
    if (/ず$/u.test(match[0]) && /^つ/u.test(after)) return false;
    if (/(?:思わず|やむを得ず)$/u.test(before + match[0])) return false;
    if (match[0] === 'まず' && !/[\p{Script=Han}\p{Script=Hiragana}]$/u.test(before)) return false;
    return !(match[0] === 'ない' && /^で\s*(?:ください|下さい)/u.test(after));
  });
  const negative = (cue ? negatives.filter((match) => match.index <= cue.index + cue[0].length).at(-1) : undefined) ?? negatives.at(-1);
  if (!cue && !negative) return undefined;
  const prior = cue ? clauseText.slice(0, cue.index) : '';
  const clause = cue ? trimPhrase(`${prior.split(/[、，,;；]/u).at(-1) ?? ''}${cue[0]}`) : trimPhrase(clauseText);
  if (!clause) return undefined;
  const predicate = negative
    ? trimPhrase((clauseText.slice(0, negative.index).split(negatedClauseStart).at(-1) ?? '').split(/(?:を|が|は|には|へ)/u).at(-1) ?? '')
    : undefined;
  const negated = Boolean(negative) || /^(?:なければ|ない限り)$/u.test(cue?.[0] ?? '');
  const negationText = negative ? negationSpan(clauseText, negative.index, negative[0].length) : undefined;
  return { clause, negated, predicate: predicate || undefined, negationText };
}

function correctionValue(text: string): string {
  const clause = trimPhrase(text).split(/[、，,;；]/u).at(-1) ?? '';
  return trimPhrase(clause.replace(/^.{1,22}?(?:は|ですが)\s*(?=\S)/u, '')
    .replace(/(?:で(?:す|した|お願いします)|から(?:です|でした)|に(?:してください|お願いします))$/u, ''));
}

function repairType(value: string, context: RuleContext): 'label' | 'clock' | 'date' | 'name' | 'number' | undefined {
  if (isJapaneseIdentifierLabel(value)) return 'label';
  if (new RegExp('^' + clock.source + '$', 'u').test(value)) return 'clock';
  if (extractDate(value, 'ja', context.now, true)?.evidence === value) return 'date';
  if (names(value, context).some(({ evidence }) => evidence === value)) return 'name';
  const amounts = extractNumbers(value, 'ja');
  if (amounts.length !== 1 || amounts[0].index !== 0) return undefined;
  const unit = value.slice(amounts[0].evidence.length).trim();
  if (!unit || /^(?:枚|個|人|名|台|冊|本|部|件|組|社|回|脚|席|秒|分|時間|ドル|米ドル|ユーロ|ポンド|ユーザー|kg|GB|MB|TB)$/iu.test(unit)) return 'number';
  return undefined;
}

function correction(text: string, context: RuleContext = {}): CorrectionCue | undefined {
  const start = leadIn.exec(text)?.[0].length ?? 0;
  const body = text.slice(start);
  const repair = repairMarker.exec(body);
  if (repair) {
    const offset = start + repair.index;
    const end = offset + repair[0].length;
    const previous = correctionValue(text.slice(start, offset));
    const current = correctionValue(trimPhrase(text.slice(end)).split(/[、，,;；]/u, 1)[0]);
    const type = previous && repairType(previous, context);
    if (type && type === repairType(current, context)) {
      return { offset, end, replacement: true, previous, current, explicit: true };
    }
    // An interjection by itself does not identify a repair of an incompatible value.
    if (previous) return undefined;
  }
  const explicit = explicitCorrection.exec(body);
  const marker = explicit ?? mildCorrection.exec(body);
  const markerOffset = start + (marker?.index ?? 0);
  const markerEnd = markerOffset + (marker?.[0].length ?? 0);
  const replacement = replacementCue.exec(text.slice(markerEnd));
  if (replacement) {
    const offset = markerEnd + replacement.index;
    const end = offset + replacement[0].length;
    const previous = correctionValue(text.slice(markerEnd, offset));
    const current = correctionValue(text.slice(end));
    if (previous && current) return { offset: markerOffset, end, replacement: true, previous, current, explicit: true };
  }
  if (marker && trimPhrase(text.slice(markerEnd))) {
    return { offset: markerOffset, end: markerEnd, replacement: false, explicit: Boolean(explicit) };
  }
  return undefined;
}

export const japaneseRules: LanguageRules = {
  names,
  request,
  requestNegation,
  replacementTask,
  isDeadline,
  isQuestion: (text) => /[?？]/u.test(text) || openQuestion.test(text) || questionCue.test(text),
  isOpenQuestion: (text) => openQuestion.test(text),
  condition,
  correction,
  removeTimes: (text) => text.replace(clock, ' '),
  removeReferences: (text) => text.replace(reference, ' ').replace(clock, ' '),
};
