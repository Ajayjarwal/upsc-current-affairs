import type { Article } from './model';

type Collection = 'articles' | 'examples';
export const MAX_IMPORT_BYTES = 3_000_000;
export const MAX_IMPORT_ENTRIES = 100;

export function splitImport(entries: Article[], collection: Collection, sourceName: string): Article[][] {
  const encoder = new TextEncoder();
  const envelope = encoder.encode(JSON.stringify({ [collection]: [], import: { sourceName } })).length;
  const batches: Article[][] = [];
  let batch: Article[] = [];
  let bytes = envelope;

  for (const entry of entries) {
    const size = encoder.encode(JSON.stringify(entry)).length;
    if (size + envelope > MAX_IMPORT_BYTES) throw new Error('An entry is too large to import.');
    if (batch.length === MAX_IMPORT_ENTRIES || bytes + size + 1 > MAX_IMPORT_BYTES) {
      batches.push(batch);
      batch = [];
      bytes = envelope;
    }
    bytes += size + (batch.length ? 1 : 0);
    batch.push(entry);
  }
  if (batch.length) batches.push(batch);
  return batches;
}
