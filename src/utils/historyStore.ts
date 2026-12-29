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
