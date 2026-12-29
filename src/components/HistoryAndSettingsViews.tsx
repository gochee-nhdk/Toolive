import React, { useRef, useState } from 'react';
import { Download, FolderOpen, Trash2, Upload } from 'lucide-react';
import { FullScanReport } from '../types/integrity';
import {
  createPortableAuditBundle,
  StoredScanEntry,
  UserSettings,
  verifyAndImportPortableBundle,
} from '../utils/historyStore';
import { UiLang } from '../utils/i18n';
import { localizeAiClassification } from '../utils/reportLocalization';

interface ScanHistoryViewProps {
  uiLang: UiLang;
  history: StoredScanEntry[];
  saveHistoryOptIn: boolean;
  onToggleOptIn: (val: boolean) => void;
  onLoadReport: (report: FullScanReport) => void;
  onDeleteOne: (scanId: string) => void;
  onClearAll: () => void;
  onHistoryImported?: (entries: StoredScanEntry[]) => void;
}

export const ScanHistoryView: React.FC<ScanHistoryViewProps> = ({
  uiLang,
  history,
  saveHistoryOptIn,
  onToggleOptIn,
  onLoadReport,
  onDeleteOne,
  onClearAll,
  onHistoryImported,
}) => {
  const isVi = uiLang === 'vi';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bundleNotice, setBundleNotice] = useState<string | null>(null);

  const handleExportBundle = async () => {
    if (history.length === 0) return;
    const bundle = await createPortableAuditBundle(history);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `academic-integrity-bundle-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBundleNotice(
      isVi
        ? `Đã xuất gói kiểm định di động (${bundle.entryCount} báo cáo · SHA-256: ${bundle.sha256Checksum.slice(0, 12)}…).`
        : `Exported portable audit bundle (${bundle.entryCount} report(s) · SHA-256: ${bundle.sha256Checksum.slice(0, 12)}…).`
    );
  };

  const handleImportBundle = async (file: File) => {
    const raw = await file.text();
    const result = await verifyAndImportPortableBundle(raw);
    if (!result.ok) {
      setBundleNotice(
        isVi
          ? `Không thể nhập gói kiểm định: ${result.error}`
          : `Bundle import failed: ${result.error}`
      );
      return;
    }
    onHistoryImported?.(result.entries);
    setBundleNotice(
      isVi
        ? `Đã xác minh SHA-256 và nhập thành công ${result.importedCount} báo cáo vào bộ nhớ cục bộ.`
        : `Verified SHA-256 checksum and imported ${result.importedCount} report(s) into local browser storage.`
    );
  };

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isVi ? 'Lịch sử Kiểm tra Cục bộ & Gói Kiểm định Di động' : 'Local Opt-In Scan History & Portable Audit Bundles'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isVi
                ? 'Theo nguyên tắc Privacy by Design, hệ thống không lưu tài liệu trên máy chủ. Bạn có thể xuất hoặc nhập gói báo cáo JSON có mã kiểm toàn vẹn SHA-256 để chia sẻ trong hội đồng.'
                : 'By Privacy by Design, manuscripts are never persisted on the server. Export or import SHA-256 verified portable JSON audit bundles to archive or share committee reviews without cloud storage.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={saveHistoryOptIn}
                onChange={(e) => onToggleOptIn(e.target.checked)}
                className="accent-blue-700"
              />
              {isVi ? 'Tự động lưu cục bộ' : 'Auto-save non-private scans locally'}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportBundle(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {isVi ? 'Nhập Gói JSON' : 'Import Bundle'}
            </button>
            <button
              type="button"
              disabled={history.length === 0}
              onClick={handleExportBundle}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isVi ? 'Xuất Gói SHA-256' : 'Export Portable Bundle'}
            </button>
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isVi ? 'Xóa toàn bộ' : 'Purge All'}
              </button>
            )}
          </div>
        </div>
        {bundleNotice && (
          <div className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-700 dark:text-slate-300">
            {bundleNotice}
          </div>
        )}
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {history.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {isVi
              ? 'Chưa có lịch sử kiểm tra nào được lưu trên trình duyệt này. Chạy Quét Toàn diện rồi nhấn “Lưu lịch sử” hoặc nhập Gói Kiểm định JSON ở trên.'
              : 'No scans saved in browser storage. Run a Full Document Scan and click “Save Locally”, or import a Portable Audit Bundle above.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-medium">{isVi ? 'Tài liệu' : 'Document'}</th>
                  <th className="py-3 px-3 font-medium">{isVi ? 'Chế độ / Ngôn ngữ' : 'Mode / Lang'}</th>
                  <th className="py-3 px-3 font-medium text-right">{isVi ? 'Tương đồng' : 'Similarity'}</th>
                  <th className="py-3 px-3 font-medium text-right">{isVi ? 'Tín hiệu AI' : 'AI Signal'}</th>
                  <th className="py-3 px-3 font-medium">{isVi ? 'Thời gian lưu' : 'Saved'}</th>
                  <th className="py-3 px-4 font-medium text-right">{isVi ? 'Thao tác' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => (
                  <tr key={item.scanId} className="hover:bg-slate-50 dark:hover:bg-slate-950/60">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                      <span className="block text-[11px] font-normal text-slate-500 tabular-nums">
                        {item.wordCount.toLocaleString()} {isVi ? 'từ' : 'words'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-300 uppercase">
                      {item.scanMode} · {item.language}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {item.adjustedSimilarity}% <span className="text-slate-400">({item.overallSimilarity}%)</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {item.aiSignalScore ?? 'N/A'} ·{' '}
                      {localizeAiClassification(item.aiClassification as any, uiLang)}
                    </td>
                    <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">
                      {new Date(item.savedAt).toLocaleString(isVi ? 'vi-VN' : 'en-US')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => onLoadReport(item.report)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <FolderOpen className="w-3.5 h-3.5" /> {isVi ? 'Mở' : 'Open'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete scan ${item.title}`}
                        onClick={() => onDeleteOne(item.scanId)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

interface SettingsViewProps {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onClearHistory: () => void;
  serverHealth: {
    geminiConfigured: boolean;
    openAcademicProviders: string[];
    serverRetention: string;
    semanticScholar?: {
      mode: 'public' | 'authenticated';
      circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
      cacheSize: number;
      metrics: {
        totalRequests: number;
        cacheHits: number;
        deduplicatedHits: number;
        rateLimit429Count: number;
        batchCalls: number;
      };
    };
    semanticScholarFallbackChain?: string[];
  } | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onClearHistory,
  serverHealth,
}) => {
  const isVi = settings.uiLang === 'vi';
  return (
    <div className="space-y-5 max-w-4xl">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {isVi ? 'Giao diện & Ngôn ngữ' : 'Appearance & Language'}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <span className="block font-medium text-slate-700 dark:text-slate-300">
              {isVi ? 'Ngôn ngữ hiển thị' : 'Interface Language'}
            </span>
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => onUpdateSettings({ uiLang: 'en' })}
                className={`px-3 py-1.5 rounded-md ${
                  settings.uiLang === 'en' ? 'bg-white dark:bg-slate-900 font-semibold shadow-xs' : 'text-slate-500'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ uiLang: 'vi' })}
                className={`px-3 py-1.5 rounded-md ${
                  settings.uiLang === 'vi' ? 'bg-white dark:bg-slate-900 font-semibold shadow-xs' : 'text-slate-500'
                }`}
              >
                Tiếng Việt
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block font-medium text-slate-700 dark:text-slate-300">
              {isVi ? 'Chế độ màu sắc' : 'Color Theme'}
            </span>
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => onUpdateSettings({ darkMode: false })}
                className={`px-3 py-1.5 rounded-md ${
                  !settings.darkMode ? 'bg-white dark:bg-slate-900 font-semibold shadow-xs' : 'text-slate-500'
                }`}
              >
                Light Mode
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ darkMode: true })}
                className={`px-3 py-1.5 rounded-md ${
                  settings.darkMode ? 'bg-white dark:bg-slate-900 font-semibold shadow-xs' : 'text-slate-500'
                }`}
              >
                Dark Mode
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {isVi ? 'Bảo mật, Quyền riêng tư & Công bố Dữ liệu Bên ngoài' : 'Security, Privacy & External Data Disclosure'}
        </h2>
        <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={settings.defaultPrivateScanMode}
              onChange={(e) =>
                onUpdateSettings({
                  defaultPrivateScanMode: e.target.checked,
                  defaultExternalApiConsent: e.target.checked ? false : settings.defaultExternalApiConsent,
                })
              }
              className="mt-0.5 accent-slate-900"
            />
            <span>
              <strong>Default to Private Scan Mode</strong> — prevents any external HTTP calls to academic APIs or Gemini.
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              disabled={settings.defaultPrivateScanMode}
              checked={settings.defaultExternalApiConsent && !settings.defaultPrivateScanMode}
              onChange={(e) => onUpdateSettings({ defaultExternalApiConsent: e.target.checked })}
              className="mt-0.5 accent-blue-700"
            />
            <span>
              <strong>Pre-authorize External Open Academic & Gemini APIs</strong> — transmits short representative excerpts & DOIs to Semantic Scholar (Dual-Mode), OpenAlex, Crossref, CORE, arXiv, Europe PMC, and Gemini (store=false, zero retention).
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={settings.saveHistoryOptIn}
              onChange={(e) => onUpdateSettings({ saveHistoryOptIn: e.target.checked })}
              className="mt-0.5 accent-blue-700"
            />
            <span>
              <strong>Opt-in Local Browser History</strong> — disabled by default. Manuscripts are never indexed into a shared comparison repository.
            </span>
          </label>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-3 text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
          <div>
            Server Retention Policy: <strong>{serverHealth?.serverRetention || 'Zero default persistence'}</strong>
          </div>
          <div>
            Server-Side Gemini Integration:{' '}
            <strong>{serverHealth?.geminiConfigured ? 'Configured via server secret' : 'Not configured (local NLP & open registries active)'}</strong>
          </div>
          <div>
            Semantic Scholar API Mode:{' '}
            <strong>
              {serverHealth?.semanticScholar?.mode === 'authenticated'
                ? 'Authenticated Mode (server x-api-key active)'
                : 'Public Mode (unauthenticated Graph API v1 — API key optional)'}
            </strong>
            {serverHealth?.semanticScholar && (
              <span className="ml-2 text-slate-400">
                · Circuit: {serverHealth.semanticScholar.circuitState} · Cache: {serverHealth.semanticScholar.cacheSize}
              </span>
            )}
          </div>
          <div>
            Automatic Fallback Chain:{' '}
            <strong>
              {(serverHealth?.semanticScholarFallbackChain || ['crossref', 'openalex', 'core']).join(' → ')}
            </strong>{' '}
            <span>(activates automatically if Semantic Scholar is rate-limited or unavailable)</span>
          </div>
          <div>
            Open Scholarly Providers:{' '}
            <strong>
              {serverHealth?.openAcademicProviders.join(', ') || 'openalex, crossref, semantic_scholar, core, arxiv, europe_pmc'}
            </strong>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={onClearHistory}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            {isVi ? 'Xóa toàn bộ dữ liệu lịch sử lưu trong trình duyệt' : 'Delete All Locally Stored Scan History'}
          </button>
        </div>
      </section>
    </div>
  );
};
