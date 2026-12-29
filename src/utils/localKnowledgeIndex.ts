import { ReferenceDocumentInput } from '../types/integrity';
import {
  BM25Index,
  computeSimHash,
  SimHash64,
  simHashSimilarity,
} from '../engine/hybridRetrievalEngine';
import { tokenizeWordsWithOffsets } from '../engine/documentProcessor';

function tokenizeForIndex(text: string): string[] {
  return tokenizeWordsWithOffsets(text).map((t) => t.norm);
}

function simHashToHex(hash: SimHash64): string {
  return `${(hash.hi >>> 0).toString(16).padStart(8, '0')}${(hash.lo >>> 0).toString(16).padStart(8, '0')}`;
}

function parseSimHashHex(hex: string | undefined): SimHash64 {
  if (!hex || hex.length < 16) return { hi: 0, lo: 0 };
  const hi = Number.parseInt(hex.slice(0, 8), 16) >>> 0;
  const lo = Number.parseInt(hex.slice(8, 16), 16) >>> 0;
  return { hi: Number.isNaN(hi) ? 0 : hi, lo: Number.isNaN(lo) ? 0 : lo };
}

export interface LocalRepoDocument {
  id: string;
  title: string;
  author: string;
  year: string;
  category: 'thesis' | 'paper' | 'report' | 'notes' | 'self_archive';
  isSelfWork: boolean;
  text: string;
  wordCount: number;
  sha256: string;
  simHashHex: string;
  simHash?: SimHash64;
  addedAt: string;
  tags: string[];
}

export interface LocalRepoSearchHit {
  doc: LocalRepoDocument;
  bm25Score: number;
  simHashSimilarityPercent: number;
  combinedScore: number;
  excerpt: string;
}

export interface LocalStorageEstimate {
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  documentCount: number;
  totalWords: number;
  backend: 'indexeddb' | 'memory_fallback';
}

const DB_NAME = 'academic_integrity_local_repo_v1';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

// Fallback in-memory store when IndexedDB is unavailable (e.g., Node.js unit test runner)
const memoryStore = new Map<string, LocalRepoDocument>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('sha256', 'sha256', { unique: false });
        store.createIndex('addedAt', 'addedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function computeSha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic 64-char FNV-1a fallback if WebCrypto unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + i), 2246822519);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`.repeat(4);
}

export async function listLocalRepoDocs(): Promise<LocalRepoDocument[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryStore.values()).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const docs = (req.result as LocalRepoDocument[]) || [];
      docs.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
      resolve(docs);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function addDocumentToLocalRepo(input: {
  title: string;
  author?: string;
  year?: string;
  category?: LocalRepoDocument['category'];
  isSelfWork?: boolean;
  text: string;
  tags?: string[];
}): Promise<{ doc: LocalRepoDocument; deduplicated: boolean }> {
  const cleanText = input.text.trim();
  if (cleanText.length < 20) {
    throw new Error('Document text must contain at least 20 characters.');
  }
  const normalizedForHash = cleanText.replace(/\s+/g, ' ').toLowerCase();
  const sha256 = await computeSha256Hex(normalizedForHash);

  const existing = await listLocalRepoDocs();
  const dup = existing.find((d) => d.sha256 === sha256);
  if (dup) {
    return { doc: dup, deduplicated: true };
  }

  const tokens = tokenizeForIndex(cleanText);
  const simHash = computeSimHash(tokens);
  const simHashHex = simHashToHex(simHash);
  const doc: LocalRepoDocument = {
    id: `lrepo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.trim() || 'Untitled Local Document',
    author: input.author?.trim() || 'Local Archive',
    year: input.year?.trim() || String(new Date().getFullYear()),
    category: input.category || 'paper',
    isSelfWork: Boolean(input.isSelfWork),
    text: cleanText.slice(0, 200_000),
    wordCount: tokens.length,
    sha256,
    simHashHex,
    simHash,
    addedAt: new Date().toISOString(),
    tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 8),
  };

  if (!hasIndexedDb()) {
    memoryStore.set(doc.id, doc);
    return { doc, deduplicated: false };
  }

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(doc);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return { doc, deduplicated: false };
}

export async function deleteLocalRepoDoc(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryStore.delete(id);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearLocalRepo(): Promise<void> {
  if (!hasIndexedDb()) {
    memoryStore.clear();
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function searchLocalRepository(query: string, topK = 8): Promise<LocalRepoSearchHit[]> {
  const docs = await listLocalRepoDocs();
  if (docs.length === 0) return [];
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return docs.slice(0, topK).map((doc) => ({
      doc,
      bm25Score: 0,
      simHashSimilarityPercent: 0,
      combinedScore: 0,
      excerpt: doc.text.slice(0, 220),
    }));
  }

  const qTokens = tokenizeForIndex(cleanQuery);
  const qSimHash = computeSimHash(qTokens);

  const bm25 = new BM25Index();
  for (const d of docs) {
    bm25.addDocument(d.id, tokenizeForIndex(`${d.title} ${d.author} ${d.text}`));
  }
  const bm25Hits = bm25.searchTopK(qTokens, docs.length);
  const bm25Map = new Map<string, number>(bm25Hits.map((h) => [h.id, h.score]));

  const results: LocalRepoSearchHit[] = [];
  for (const doc of docs) {
    const score = bm25Map.get(doc.id) ?? 0;
    const docHash = doc.simHash ?? parseSimHashHex(doc.simHashHex);
    const simPct = Math.round(simHashSimilarity(qSimHash, docHash) * 100);
    const titleBoost = doc.title.toLowerCase().includes(cleanQuery.toLowerCase()) ? 2.5 : 0;
    const combined = Number((score + titleBoost + simPct * 0.02).toFixed(3));
    if (score > 0 || titleBoost > 0 || simPct >= 70) {
      results.push({
        doc,
        bm25Score: Number(score.toFixed(3)),
        simHashSimilarityPercent: simPct,
        combinedScore: combined,
        excerpt: doc.text.slice(0, 240),
      });
    }
  }

  results.sort((a, b) => b.combinedScore - a.combinedScore);
  return results.slice(0, topK);
}

export async function toReferenceDocumentInputs(limit = 15): Promise<ReferenceDocumentInput[]> {
  const docs = await listLocalRepoDocs();
  return docs.slice(0, limit).map((d) => ({
    id: d.id,
    title: d.title,
    author: d.author,
    year: d.year,
    text: d.text,
    isSelfWork: d.isSelfWork,
  }));
}

export async function getLocalRepoStorageEstimate(): Promise<LocalStorageEstimate> {
  const docs = await listLocalRepoDocs();
  const totalWords = docs.reduce((acc, d) => acc + d.wordCount, 0);
  const approxBytes = docs.reduce((acc, d) => acc + d.text.length * 2 + 512, 0);

  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      const usage = est.usage ?? approxBytes;
      const quota = est.quota ?? 50 * 1024 * 1024;
      return {
        usageBytes: usage,
        quotaBytes: quota,
        usagePercent: quota > 0 ? Number(((usage / quota) * 100).toFixed(2)) : 0,
        documentCount: docs.length,
        totalWords,
        backend: hasIndexedDb() ? 'indexeddb' : 'memory_fallback',
      };
    } catch {
      // fallback below
    }
  }

  return {
    usageBytes: approxBytes,
    quotaBytes: 50 * 1024 * 1024,
    usagePercent: Number(((approxBytes / (50 * 1024 * 1024)) * 100).toFixed(2)),
    documentCount: docs.length,
    totalWords,
    backend: hasIndexedDb() ? 'indexeddb' : 'memory_fallback',
  };
}

export async function exportLocalRepoBackup(): Promise<string> {
  const docs = await listLocalRepoDocs();
  return JSON.stringify(
    {
      schema: 'academic-integrity-pro/local-repository-backup/v1',
      exportedAt: new Date().toISOString(),
      documentCount: docs.length,
      documents: docs,
    },
    null,
    2
  );
}

export async function importLocalRepoBackup(jsonText: string): Promise<{ added: number; skippedDuplicates: number }> {
  const parsed = JSON.parse(jsonText) as { documents?: Array<Partial<LocalRepoDocument>> };
  if (!Array.isArray(parsed.documents)) {
    throw new Error('Invalid repository backup JSON: missing "documents" array.');
  }
  let added = 0;
  let skippedDuplicates = 0;
  for (const item of parsed.documents.slice(0, 200)) {
    if (typeof item.text !== 'string' || item.text.trim().length < 20) continue;
    const res = await addDocumentToLocalRepo({
      title: typeof item.title === 'string' ? item.title : 'Imported Document',
      author: typeof item.author === 'string' ? item.author : 'Local Archive',
      year: typeof item.year === 'string' ? item.year : String(new Date().getFullYear()),
      category: item.category || 'paper',
      isSelfWork: Boolean(item.isSelfWork),
      text: item.text,
      tags: Array.isArray(item.tags) ? item.tags.filter((t): t is string => typeof t === 'string') : [],
    });
    if (res.deduplicated) skippedDuplicates++;
    else added++;
  }
  return { added, skippedDuplicates };
}
