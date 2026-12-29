import { FullScanReport } from '../types/integrity';

const HISTORY_KEY = 'aip_opt_in_scan_history_v1';
const SETTINGS_KEY = 'aip_user_settings_v1';

export interface StoredScanEntry {
  scanId: string;
  savedAt: string;
  title: string;
  language: string;
  wordCount: number;
  scanMode: string;
  overallSimilarity: number;
  adjustedSimilarity: number;
  aiClassification: string;
  aiSignalScore: number | null;
  report: FullScanReport;
}

export interface UserSettings {
  uiLang: 'en' | 'vi';
  darkMode: boolean;
  saveHistoryOptIn: boolean; // Privacy by Design: FALSE by default
  defaultPrivateScanMode: boolean;
  defaultExternalApiConsent: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  uiLang: 'en',
  darkMode: false,
  saveHistoryOptIn: false,
  defaultPrivateScanMode: false,
  defaultExternalApiConsent: false,
};

export function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_USER_SETTINGS;
    return { ...DEFAULT_USER_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

export function saveUserSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadScanHistory(): StoredScanEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveScanToHistory(report: FullScanReport): StoredScanEntry[] {
  // Never persist scans run in Private Scan Mode
  if (report.privateScanMode) return loadScanHistory();
  const entry: StoredScanEntry = {
    scanId: report.scanId,
    savedAt: new Date().toISOString(),
    title: report.document.title,
    language: report.document.language,
    wordCount: report.document.wordCount,
    scanMode: report.scanMode,
    overallSimilarity: report.plagiarism.overallSimilarityScore,
    adjustedSimilarity: report.plagiarism.adjustedSimilarityScore,
    aiClassification: report.aiContent.classification,
    aiSignalScore: report.aiContent.aiSignalScore,
    report,
  };
  const current = loadScanHistory().filter((h) => h.scanId !== report.scanId);
  const next = [entry, ...current].slice(0, 20);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Trim oldest if storage quota reached
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next.slice(0, 5)));
  }
  return next;
}

export function deleteScanFromHistory(scanId: string): StoredScanEntry[] {
  const next = loadScanHistory().filter((h) => h.scanId !== scanId);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function clearAllScanHistory(): void {
  localStorage.removeItem(HISTORY_KEY);
}

export interface PortableAuditBundle {
  format: 'academic-integrity-pro-audit-bundle';
  schemaVersion: 1;
  exportedAt: string;
  entryCount: number;
  sha256Checksum: string;
  entries: StoredScanEntry[];
}

export async function computeBundleChecksum(entries: StoredScanEntry[]): Promise<string> {
  const canonical = JSON.stringify(entries);
  const bytes = new TextEncoder().encode(canonical);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a hex if subtle crypto unavailable in non-HTTPS test context
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return `fnv32_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export async function createPortableAuditBundle(entries: StoredScanEntry[]): Promise<PortableAuditBundle> {
  const safeEntries = entries.filter((e) => !e.report?.privateScanMode);
  const sha256Checksum = await computeBundleChecksum(safeEntries);
  return {
    format: 'academic-integrity-pro-audit-bundle',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    entryCount: safeEntries.length,
    sha256Checksum,
    entries: safeEntries,
  };
}

export async function verifyAndImportPortableBundle(
  rawJson: string
): Promise<{ ok: boolean; entries: StoredScanEntry[]; importedCount: number; error?: string }> {
  try {
    const parsed = JSON.parse(rawJson) as Partial<PortableAuditBundle>;
    if (
      parsed?.format !== 'academic-integrity-pro-audit-bundle' ||
      parsed?.schemaVersion !== 1 ||
      !Array.isArray(parsed.entries)
    ) {
      return {
        ok: false,
        entries: loadScanHistory(),
        importedCount: 0,
        error: 'Invalid audit bundle format or unsupported schema version.',
      };
    }

    const validEntries = parsed.entries.filter(
      (e): e is StoredScanEntry =>
        Boolean(e && typeof e.scanId === 'string' && typeof e.title === 'string' && e.report && e.report.document)
    );

    if (typeof parsed.sha256Checksum === 'string' && parsed.sha256Checksum.length >= 8) {
      const expected = await computeBundleChecksum(validEntries);
      if (expected !== parsed.sha256Checksum) {
        return {
          ok: false,
          entries: loadScanHistory(),
          importedCount: 0,
          error: 'Bundle SHA-256 integrity checksum mismatch — file may have been modified or corrupted.',
        };
      }
    }

    const existing = loadScanHistory();
    const byId = new Map<string, StoredScanEntry>();
    for (const item of existing) byId.set(item.scanId, item);
    for (const item of validEntries) byId.set(item.scanId, item);
    const merged = Array.from(byId.values())
      .sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime())
      .slice(0, 25);

    localStorage.setItem(HISTORY_KEY, JSON.stringify(merged));
    return { ok: true, entries: merged, importedCount: validEntries.length };
  } catch {
    return {
      ok: false,
      entries: loadScanHistory(),
      importedCount: 0,
      error: 'Unable to parse audit bundle JSON file.',
    };
  }
}

