import { lookupTermById } from '../dict';
import type { Language } from '../i18n';
import { whichPartCopy } from '../i18n/which-part';
import type { Slot } from '../model/loads';
import { button, element } from './dom';
import { renderRepair, type RepairOutcome, type RepairSlot } from './repair';

const order = ['name', 'what', 'date', 'time', 'number', 'condition', 'negation', 'word', 'phrase', 'correction'] as const;

type VisibleKind = Exclude<Slot['kind'], 'length' | 'speed'> | 'what';
export type WhichPart = Omit<Slot, 'kind'> & { kind: VisibleKind };

export interface PartInteraction {
  readonly slots: readonly Slot[];
  onLost(part: RepairSlot): void;
  onRepair?: RepairOutcome;
}

interface RowFields {
  what?: string;
  who?: string;
  when?: string;
  whenDate?: string;
  figures?: readonly number[];
  previous?: string;
  catch?: string;
}

function spokenContains(text: string, value: string): boolean {
  if (!value) return false;
  return text.normalize('NFKC').toLowerCase().includes(value.normalize('NFKC').toLowerCase());
}

function belongsToRow(slot: Slot, text: string, fields: RowFields): boolean {
  if (spokenContains(text, slot.text)) return true;
  switch (slot.kind) {
    case 'name': return Boolean(fields.who && spokenContains(fields.who, slot.text));
    case 'number': return typeof slot.value === 'number' && Boolean(fields.figures?.includes(slot.value));
    case 'date':
    case 'time': return (fields.whenDate !== undefined && slot.value === fields.whenDate) || slot.text === fields.when;
    case 'condition':
    case 'negation': return Boolean(fields.catch && spokenContains(fields.catch, slot.text));
    case 'correction': return Boolean(fields.previous && slot.previous && spokenContains(fields.previous, slot.previous));
    default: return false;
  }
}

function visibleParts(slots: readonly Slot[], spoken: string, fields: RowFields): WhichPart[] {
  const parts: WhichPart[] = [];
  const seen = new Set<string>();
  for (const slot of slots) {
    if (slot.kind === 'length' || slot.kind === 'speed' || !belongsToRow(slot, spoken, fields)) continue;
    const key = JSON.stringify([slot.kind, slot.text.normalize('NFKC').toLowerCase()]);
    if (!slot.text.trim() || seen.has(key)) continue;
    parts.push({ ...slot, kind: slot.kind });
    seen.add(key);
  }
  const what = fields.what?.trim();
  if (what && !parts.some((part) => part.text.toLowerCase() === what.toLowerCase())) {
    parts.unshift({ id: 'what', kind: 'what', dimension: 'words', load: 1, text: what });
  }
  return parts.sort((left, right) => order.indexOf(left.kind) - order.indexOf(right.kind));
}

export function renderWhichPart(
  interaction: PartInteraction, lang: Language, spokenLanguage: Language, spoken: string, fields: RowFields = {},
): HTMLElement | undefined {
  const parts = visibleParts(interaction.slots, spoken, fields);
  if (!parts.length) return undefined;
  const copy = whichPartCopy[lang];
  const panel = element('section', 'which-part');
  panel.setAttribute('aria-label', copy.title);
  const controls = element('div', 'which-part-controls');
  const help = element('p', 'which-part-help');
  help.setAttribute('role', 'status');
  const chosen = new Set<string>();
  const repairs = new Map<string, HTMLElement>();
  const repairOutlet = element('div', 'which-part-repair');
  const triggers: HTMLButtonElement[] = [];
  for (const part of parts) {
    const label = part.supersededBy ? copy.previous : copy[part.kind];
    const control = button('', () => {
      if (!chosen.has(part.id)) {
        interaction.onLost(part);
        chosen.add(part.id);
      }
      for (const trigger of triggers) trigger.setAttribute('aria-pressed', String(trigger === control));
      const entry = part.termId ? lookupTermById(part.termId)?.entry : undefined;
      if (entry) {
        const gloss = element('bdi', '', entry.gloss);
        gloss.lang = spokenLanguage;
        const pieces = part.kind === 'phrase' ? copy.usually.split(/(\{gloss\})/u) : ['{gloss}'];
        help.replaceChildren(...pieces.map((piece) => piece === '{gloss}' ? gloss : piece));
      } else {
        const text = part.supersededBy ?? (part.kind === 'date' ? String(part.value ?? part.text) : part.text);
        const value = element('bdi', '', text);
        value.lang = spokenLanguage;
        const template = part.supersededBy ? copy.replaced : copy.detail;
        help.replaceChildren(...template.split(/(\{value\})/u).map((piece) => piece === '{value}' ? value : piece.replace('{part}', label)));
      }
      let repair = repairs.get(part.id);
      if (!repair) {
        repair = renderRepair(part, lang, spokenLanguage, (gotIt) => interaction.onRepair?.(part, gotIt), spoken);
        repairs.set(part.id, repair);
      }
      repairOutlet.replaceChildren(repair);
    });
    control.setAttribute('aria-pressed', 'false');
    control.setAttribute('aria-label', copy.lost.replace('{part}', () => label).replace('{value}', () => part.text));
    if (part.kind === 'what') control.textContent = copy.meaningLabel;
    else {
      const value = element('bdi', '', part.text);
      value.lang = spokenLanguage;
      control.append(...copy.quote.split(/(\{value\})/u).map((piece) => piece === '{value}' ? value : piece));
    }
    controls.append(control);
    triggers.push(control);
  }
  panel.append(element('p', 'which-part-title', copy.title), controls, help, repairOutlet);
  return panel;
}
