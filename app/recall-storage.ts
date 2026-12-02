import { parseRecallProgress, type RecallProgress, type RecallRecord } from './example-recall';

type RecallStorage = Pick<Storage, 'getItem' | 'setItem'>;
const itemKey = (key: string, id: string) => 'upsc-recall-item:' + JSON.stringify([key, id]);

export function loadRecallProgress(storage: RecallStorage, key: string, ids: string[]): RecallProgress {
  const progress = parseRecallProgress(storage.getItem(key));
  for (const id of ids) {
    const raw = storage.getItem(itemKey(key, id));
    if (!raw) continue;
    const single = parseRecallProgress('{' + JSON.stringify(id) + ':' + raw + '}');
    if (Object.hasOwn(single, id)) {
      Object.defineProperty(progress, id, { value: single[id], enumerable: true, configurable: true, writable: true });
    }
  }
  return progress;
}

export function saveRecallItem(storage: RecallStorage, key: string, id: string, record: RecallRecord) {
  storage.setItem(itemKey(key, id), JSON.stringify(record));
}
