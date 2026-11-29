import type { RepairCounts } from '../model/repair';
import type { RecordAdvice } from '../twin/record';
import type { TranslationLanguage } from '../ai/guard';
import type { TermHint } from '../dict';
import type { MeetingPin } from '../meeting';
import type { HelpPreference } from '../model/help';
import type { Language } from '../rules';
import { createTwin, migrateTwin, updateTwin as applyTwinEvent, type StoredTwin, type TwinEvent, type TwinState } from '../twin';

export interface Settings {
  initialized: boolean;
  practiceCaptions?: boolean;
  practiceLearningNoticeSeen?: boolean;
  uiLanguage: Language;
  myLanguage?: TranslationLanguage;
  conversationLanguage: Language;
  textSize: 'normal' | 'large';
  /** Watch mode: how many items stay in view (3 to 5) and whether the list sits above or below the lines. */
  keepCount?: number;
  keepPosition?: 'below' | 'above';
  help?: HelpPreference;
  ageConfirmed: boolean;
  regionConfirmed: boolean;
  ownName: string;
  registeredNames: string[];
  keepTranscript: boolean;
  shortLines: boolean;
  bullets: boolean;
  annotateHardWords: boolean;
}

export function defaultSettings(): Settings {
  return {
    initialized: false,
    uiLanguage: globalThis.navigator?.languages?.[0]?.toLowerCase().startsWith('ja') ? 'ja' : 'en',
    myLanguage: 'en',
    conversationLanguage: 'en',
    textSize: 'normal',
    help: 'normal',
    ageConfirmed: false,
    regionConfirmed: false,
    ownName: '',
    registeredNames: [],
    keepTranscript: false,
    shortLines: true,
    bullets: false,
    annotateHardWords: false,
  };
}

export interface MeetingRecord {
  id: string;
  startedAt: number;
  endedAt: number;
  language: Language;
  mode: 'meeting' | 'demo';
  pins: MeetingPin[];
  words: string[];
  title?: string;
  checkedPinIds?: string[];
  listening?: RecordAdvice;
  repairCounts?: RepairCounts;
  transcript?: { at: number; text: string; speaker?: 'me' | 'remote' }[];
}

function storedRepairCounts(counts?: RepairCounts): RepairCounts | undefined {
  if (!counts) return;
  const safe: RepairCounts = {};
  for (const kind of ['offer', 'restricted', 'open'] as const) {
    const count = counts[kind];
    if (!count || !Number.isSafeInteger(count.shown) || count.shown <= 0 ||
        !Number.isSafeInteger(count.confirmed) || count.confirmed < 0 || count.confirmed > count.shown) continue;
    safe[kind] = { shown: count.shown, confirmed: count.confirmed };
  }
  return Object.keys(safe).length ? safe : undefined;
}

export function withoutRecordListening(record: MeetingRecord): MeetingRecord {
  if (!Object.hasOwn(record, 'listening') && !record.repairCounts) return record;
  const result = { ...record };
  delete result.listening;
  delete result.repairCounts;
  return result;
}

export type RecordUpdate = { title: string } | { pinId: string; checked: boolean };

export interface WordEntry {
  term: string;
  language: Language;
  generated?: { hint: TermHint; source: 'on_device' | 'in_cloud' };
}

const databaseName = 'subtext';
const objectStores = ['settings', 'records', 'words', 'twin'] as const;
const twinKey = 'profile';
type ObjectStore = (typeof objectStores)[number];

export function createStore(factory: () => IDBFactory = () => globalThis.indexedDB) {
  let connection: Promise<IDBDatabase> | undefined;

  function open(): Promise<IDBDatabase> {
    if (connection) return connection;
    const pending = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory().open(databaseName, 4);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
        if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('words')) db.createObjectStore('words', { keyPath: ['language', 'term'] });
        if (!db.objectStoreNames.contains('twin')) db.createObjectStore('twin');
        else {
          const profiles = request.transaction!.objectStore('twin');
          const existing: IDBRequest<StoredTwin | undefined> = profiles.get(twinKey);
          existing.onsuccess = () => {
            const previous = existing.result;
            if (!previous) return;
            const migrated = migrateTwin(previous);
            if (migrated !== previous) profiles.put(migrated, twinKey);
          };
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = db.onversionchange = () => {
          db.close();
          if (connection === pending) connection = undefined;
        };
        resolve(db);
      };
    });
    connection = pending;
    void pending.catch(() => {
      if (connection === pending) connection = undefined;
    });
    return pending;
  }

  async function transaction<T>(
    stores: readonly ObjectStore[],
    mode: IDBTransactionMode,
    run: (tx: IDBTransaction) => IDBRequest<T>,
  ): Promise<T> {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction([...stores], mode);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      let request: IDBRequest<T>;
      try {
        request = run(tx);
      } catch (error) {
        tx.abort();
        reject(error);
        return;
      }
      tx.oncomplete = () => resolve(request.result);
    });
  }

  async function reviseTwin(
    change: (previous: TwinState) => TwinState, forget = false,
  ): Promise<TwinState> {
    const db = await open();
    return new Promise<TwinState>((resolve, reject) => {
      const tx = db.transaction(forget ? ['twin', 'records'] : ['twin'], 'readwrite');
      const profiles = tx.objectStore('twin');
      const request = profiles.get(twinKey);
      let next: TwinState;
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      tx.oncomplete = () => resolve(next);
      if (forget) {
        const records = tx.objectStore('records').openCursor();
        records.onsuccess = () => {
          const cursor = records.result;
          if (!cursor) return;
          const record: MeetingRecord = cursor.value;
          const cleared = withoutRecordListening(record);
          if (cleared !== record) cursor.update(cleared);
          cursor.continue();
        };
      }
      request.onsuccess = () => {
        try {
          const saved: StoredTwin | undefined = request.result;
          const previous = saved ? migrateTwin(saved) : createTwin();
          next = change(previous);
          if (forget && next.enabled && !next.paused) profiles.delete(twinKey);
          else if (next !== previous) profiles.put(next, twinKey);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    });
  }

  return {
    async getSettings(): Promise<Settings> {
      const saved: Partial<Settings> | undefined = await transaction(['settings'], 'readonly', (tx) =>
        tx.objectStore('settings').get('preferences'),
      );
      return { ...defaultSettings(), ...saved };
    },

    async setSettings(settings: Settings): Promise<void> {
      await transaction(['settings'], 'readwrite', (tx) => tx.objectStore('settings').put(settings, 'preferences'));
    },

    async listRecords(): Promise<MeetingRecord[]> {
      const records: MeetingRecord[] = await transaction(['records'], 'readonly', (tx) =>
        tx.objectStore('records').getAll(),
      );
      return records.sort((a, b) => b.startedAt - a.startedAt);
    },

    async saveRecord(record: MeetingRecord): Promise<void> {
      const db = await open();
      await new Promise<void>((resolve, reject) => {
        // Read the current preference and write the record in the same transaction.
        const tx = db.transaction(['settings', 'records'], 'readwrite');
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        tx.oncomplete = () => resolve();
        const request = tx.objectStore('settings').get('preferences');
        request.onsuccess = () => {
          try {
            const { id, startedAt, endedAt, language, mode, pins, words, title, checkedPinIds, transcript } = record;
            const repairCounts = storedRepairCounts(record.repairCounts);
            const stored = {
              ...(repairCounts ? { repairCounts } : {}),
              id, startedAt, endedAt, language, mode, pins, words,
              ...(title ? { title } : {}), ...(checkedPinIds ? { checkedPinIds } : {}),
              ...(record.listening ? { listening: record.listening } : {}),
            };
            if (request.result?.keepTranscript === true && transcript) {
              tx.objectStore('records').put({
                ...stored,
                transcript: transcript.map(({ at, text, speaker }) => speaker ? { at, text, speaker } : { at, text }),
              });
            } else {
              tx.objectStore('records').put(stored);
            }
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
      });
    },

    async updateRecord(id: string, update: RecordUpdate): Promise<MeetingRecord | undefined> {
      const db = await open();
      return new Promise<MeetingRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(['records'], 'readwrite');
        const records = tx.objectStore('records');
        let updated: MeetingRecord | undefined;
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        tx.oncomplete = () => resolve(updated);
        const request = records.get(id);
        request.onsuccess = () => {
          try {
            const current: MeetingRecord | undefined = request.result;
            if (!current) return;
            const next = { ...current };
            if ('title' in update) {
              const title = update.title.trim();
              if (title) next.title = title;
              else delete next.title;
            } else {
              if (!current.pins.some((pin) => pin.id === update.pinId && pin.kind === 'question_to_me')) return;
              const checked = new Set(current.checkedPinIds);
              if (update.checked) checked.add(update.pinId);
              else checked.delete(update.pinId);
              next.checkedPinIds = [...checked];
            }
            records.put(next);
            updated = next;
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
      });
    },

    async deleteRecord(id: string): Promise<void> {
      await transaction(['records'], 'readwrite', (tx) => tx.objectStore('records').delete(id));
    },

    async listWords(language?: Language): Promise<WordEntry[]> {
      const words: WordEntry[] = await transaction(['words'], 'readonly', (tx) => tx.objectStore('words').getAll());
      return language ? words.filter((word) => word.language === language) : words;
    },

    async saveWord(word: WordEntry): Promise<void> {
      await transaction(['words'], 'readwrite', (tx) =>
        tx.objectStore('words').put(word),
      );
    },

    async getTwin(): Promise<TwinState> {
      const saved: StoredTwin | undefined = await transaction(['twin'], 'readonly', (tx) =>
        tx.objectStore('twin').get(twinKey),
      );
      return saved ? migrateTwin(saved) : createTwin();
    },

    async updateTwin(event: TwinEvent): Promise<TwinState> {
      return reviseTwin((previous) => applyTwinEvent(previous, event));
    },

    async deleteTwin(): Promise<TwinState> {
      return reviseTwin(({ enabled, paused }) => ({ ...createTwin(), enabled, paused }), true);
    },

    async deleteEverything(): Promise<void> {
      await transaction(objectStores, 'readwrite', (tx) => {
        tx.objectStore('settings').clear();
        tx.objectStore('words').clear();
        tx.objectStore('twin').clear();
        return tx.objectStore('records').clear();
      });
    },
  };
}

export const store = createStore();
