import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookCheck,
  Cpu,
  Database,
  FileSearch,
  GitCompare,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Scale,
  ScanText,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import {
  CitationStyle,
  DocumentType,
  ExclusionOptions,
  FullScanReport,
  ReferenceDocumentInput,
  ScanMode,
  SourceProviderId,
} from './types/integrity';
import {
  clearAllScanHistory,
  deleteScanFromHistory,
  loadScanHistory,
  loadUserSettings,
  saveScanToHistory,
  saveUserSettings,
  StoredScanEntry,
  UserSettings,
} from './utils/historyStore';
import { UI_STRINGS } from './utils/i18n';
import { DocumentInputPanel } from './components/DocumentInputPanel';
import { ScanResultsView } from './components/ScanResultsView';
import { DocumentComparisonView } from './components/DocumentComparisonView';
import { CitationCheckerView } from './components/CitationCheckerView';
import { BenchmarkCenterView } from './components/BenchmarkCenterView';
import { ScanHistoryView, SettingsView } from './components/HistoryAndSettingsViews';
import { ZeroCostDashboardView } from './components/ZeroCostDashboardView';
import { LocalRepositoryView } from './components/LocalRepositoryView';
import { OfflineIndicator, PWAInstallButton, useOnlineStatus } from './components/PWAControls';
import { listLocalRepoDocs, toReferenceDocumentInputs } from './utils/localKnowledgeIndex';
import { runLocalBrowserScan } from './utils/localScanRunner';

type NavView =
  | 'dashboard'
  | 'plagiarism'
  | 'ai_detector'
  | 'integrity'
  | 'citations'
  | 'comparison'
  | 'full_scan'
  | 'local_repository'
  | 'cost_governance'
  | 'history'
  | 'benchmarks'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavView; key: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', key: 'nav_dashboard', icon: LayoutDashboard },
  { id: 'full_scan', key: 'nav_full_scan', icon: ScanText },
  { id: 'plagiarism', key: 'nav_plagiarism', icon: FileSearch },
  { id: 'ai_detector', key: 'nav_ai_detector', icon: Cpu },
  { id: 'integrity', key: 'nav_integrity', icon: Scale },
  { id: 'citations', key: 'nav_citations', icon: BookCheck },
  { id: 'comparison', key: 'nav_comparison', icon: GitCompare },
  { id: 'local_repository', key: 'nav_local_repo', icon: Database },
  { id: 'cost_governance', key: 'nav_cost_governance', icon: ShieldCheck },
  { id: 'history', key: 'nav_history', icon: History },
  { id: 'benchmarks', key: 'nav_benchmarks', icon: BarChart3 },
  { id: 'settings', key: 'nav_settings', icon: Settings },
];

export default function App() {
  const [settings, setSettings] = useState<UserSettings>(() => loadUserSettings());
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Shared manuscript & scan state
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>('scientific_paper');
  const [scanMode, setScanMode] = useState<ScanMode>('academic');
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('Auto');
  const [exclusions, setExclusions] = useState<ExclusionOptions>({
    excludeReferences: true,
    excludeDirectQuotes: true,
    excludeInTextCitations: false,
    excludeDomainTerminology: false,
    excludeCommonPhrases: true,
    excludeAcademicTemplates: true,
    excludeShortMatchesWords: 8,
    excludedSourceIds: [],
  });
  const [enabledSources, setEnabledSources] = useState<SourceProviderId[]>([
    'user_corpus',
    'local_repository',
    'semantic_scholar',
    'openalex',
    'crossref',
    'core',
    'doaj',
    'arxiv',
    'europe_pmc',
  ]);
  const [privateScanMode, setPrivateScanMode] = useState<boolean>(settings.defaultPrivateScanMode);
  const [externalApiConsent, setExternalApiConsent] = useState<boolean>(settings.defaultExternalApiConsent);
  const [browserLocalOnly, setBrowserLocalOnly] = useState<boolean>(false);
  const [localRepoCount, setLocalRepoCount] = useState<number>(0);
  const [referenceDocuments, setReferenceDocuments] = useState<ReferenceDocumentInput[]>([]);
  const isOnline = useOnlineStatus();

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [latestReport, setLatestReport] = useState<FullScanReport | null>(null);
  const [history, setHistory] = useState<StoredScanEntry[]>(() => loadScanHistory());
  const [serverHealth, setServerHealth] = useState<{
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
  } | null>(null);
  const resultsAnchorRef = React.useRef<HTMLDivElement>(null);

  const t = UI_STRINGS[settings.uiLang];

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.darkMode);
    saveUserSettings(settings);
  }, [settings]);

  useEffect(() => {
    listLocalRepoDocs()
      .then((docs) => setLocalRepoCount(docs.length))
      .catch(() => {});
    if (!isOnline) return;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.capabilities) setServerHealth(d.capabilities);
      })
      .catch(() => {});
  }, [isOnline]);

  const updateSettings = (patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (patch.defaultPrivateScanMode !== undefined) setPrivateScanMode(patch.defaultPrivateScanMode);
    if (patch.defaultExternalApiConsent !== undefined) setExternalApiConsent(patch.defaultExternalApiConsent);
  };

  const handleStartAnalysis = async () => {
    setIsScanning(true);
    setScanError(null);
    try {
      // Merge IndexedDB Local Repository documents when local_repository is enabled
      let mergedRefs = [...referenceDocuments];
      if (enabledSources.includes('local_repository')) {
        const localRepoRefs = await toReferenceDocumentInputs(12);
        const existingIds = new Set(mergedRefs.map((r) => r.id));
        for (const lr of localRepoRefs) {
          if (!existingIds.has(lr.id)) mergedRefs.push(lr);
        }
      }

      const scanPayload = {
        title: title.trim() || undefined,
        text,
        documentType,
        scanMode,
        citationStyle,
        exclusions,
        enabledSources,
        privateScanMode,
        externalApiConsent: externalApiConsent && !privateScanMode,
        referenceDocuments: mergedRefs,
      };

      // Run 100% in-browser when offline or user toggled Browser Local-Only mode
      if (!isOnline || browserLocalOnly) {
        const localReport = runLocalBrowserScan(scanPayload, !isOnline);
        setLatestReport(localReport);
        if (settings.saveHistoryOptIn) {
          setHistory(saveScanToHistory(localReport));
        }
        setTimeout(() => {
          resultsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
        return;
      }

      const resp = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scanPayload),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setScanError(data.error || 'Analysis failed.');
        return;
      }
      setLatestReport(data);
      if (settings.saveHistoryOptIn && !data.privateScanMode) {
        setHistory(saveScanToHistory(data));
      }
      setTimeout(() => {
        resultsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch {
      // Graceful automatic offline fallback if backend unreachable
      try {
        const localRepoRefs = enabledSources.includes('local_repository')
          ? await toReferenceDocumentInputs(12)
          : [];
        const fallbackReport = runLocalBrowserScan(
          {
            title: title.trim() || undefined,
            text,
            documentType,
            scanMode,
            citationStyle,
            exclusions,
            enabledSources,
            privateScanMode: true,
            externalApiConsent: false,
            referenceDocuments: [...referenceDocuments, ...localRepoRefs],
          },
          true
        );
        setLatestReport(fallbackReport);
      } catch {
        setScanError('Unable to reach the analysis backend.');
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleSaveToHistory = (rep: FullScanReport) => {
    setHistory(saveScanToHistory(rep));
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0];
  const savedInHistory = Boolean(latestReport && history.some((h) => h.scanId === latestReport.scanId));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (276px so every navigation label fits cleanly on one line) */}
      <aside className="hidden lg:flex lg:flex-col w-[276px] shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display whitespace-nowrap"
          >
            {t.brand}
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                  active
                    ? 'bg-slate-900 dark:bg-blue-700 text-white font-medium'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t[item.key]}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            {settings.uiLang === 'vi'
              ? privateScanMode
                ? 'Chế độ Quét Riêng tư'
                : externalApiConsent
                ? 'Đã cấp quyền API Mở'
                : 'Phạm vi Cục bộ'
              : privateScanMode
              ? 'Private Scan Active'
              : externalApiConsent
              ? 'Open APIs Consented'
              : 'Local-Only Scope'}
          </div>
          <div>
            {settings.uiLang === 'vi'
              ? 'Không lưu tài liệu trên máy chủ'
              : 'Zero default server retention'}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-bold font-display">{t.brand}</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-left ${
                      active
                        ? 'bg-slate-900 dark:bg-blue-700 text-white font-medium'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{t[item.key]}</span>
                  </button>
                );
              })}
            </nav>
          </div>
          <div
            className="flex-1 bg-slate-950/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar (Breadcrumb left + Language/Theme/Primary CTA right) */}
        <header className="h-16 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">{t.brand}</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {t[activeNavMeta.key]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <OfflineIndicator isOnline={isOnline} lang={settings.uiLang} />
            <PWAInstallButton lang={settings.uiLang} />
            <button
              type="button"
              onClick={() => updateSettings({ uiLang: settings.uiLang === 'en' ? 'vi' : 'en' })}
              aria-label="Toggle interface language"
              className="px-2.5 py-1.5 text-xs font-mono font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {settings.uiLang === 'en' ? 'EN / VI' : 'VI / EN'}
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ darkMode: !settings.darkMode })}
              aria-label={settings.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {settings.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {activeView !== 'full_scan' && (
              <button
                type="button"
                onClick={() => setActiveView('full_scan')}
                className="hidden sm:inline-flex items-center px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap"
              >
                {t.nav_full_scan}
              </button>
            )}
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* 1. DASHBOARD VIEW */}
          {activeView === 'dashboard' && (
            <div className="space-y-6">
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="max-w-3xl space-y-2">
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {settings.uiLang === 'vi'
                      ? 'Hệ thống Kiểm định Liêm chính Học thuật, Đạo văn & Phân tích Dấu hiệu AI'
                      : 'Evidence-Backed Academic Integrity, Similarity & AI Signal Platform'}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {settings.uiLang === 'vi'
                      ? 'Phân tích chuyên sâu tiếng Việt và tiếng Anh bằng thuật toán NLP đối chiếu văn bản (Rabin–Karp, Winnowing, MinHash/LSH, LCS), semantic embeddings, phân tích văn phong đa cấp độ và kiểm chứng DOI thực tế qua Crossref & OpenAlex.'
                      : 'Built for universities, researchers, thesis committees, and journal reviewers in English and Vietnamese. Combines deterministic fingerprinting (Rabin–Karp, Winnowing, MinHash/LSH, LCS), multilingual semantic alignment, multi-level stylometrics, and live Crossref/OpenAlex citation verification.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveView('full_scan')}
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap"
                  >
                    {t.nav_full_scan}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('comparison')}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {t.nav_comparison}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('citations')}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {t.nav_citations}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('benchmarks')}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {t.nav_benchmarks}
                  </button>
                </div>
              </section>

              {/* Latest Session Result OR Honest Empty State (Never displays fabricated default scores!) */}
              {latestReport ? (
                <ScanResultsView
                  report={latestReport}
                  uiLang={settings.uiLang}
                  onSaveHistory={handleSaveToHistory}
                  savedInHistory={savedInHistory}
                />
              ) : (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
                  <Activity className="w-8 h-8 text-slate-400 mx-auto" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.no_scan_yet}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
                    {t.no_scan_desc}
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveView('full_scan')}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-700 text-white hover:bg-slate-800"
                    >
                      {settings.uiLang === 'vi' ? 'Mở Trình Quét Toàn diện' : 'Open Full Document Scan'}
                    </button>
                  </div>
                </section>
              )}

              {/* Methodological Transparency Matrix */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  {settings.uiLang === 'vi'
                    ? 'Phạm vi Dữ liệu & Cam kết Trung thực Khoa học'
                    : 'Verified Capabilities & Scope Transparency'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600 dark:text-slate-300">
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {settings.uiLang === 'vi'
                        ? '01. Đối chiếu Đa thuật toán & Xuyên ngôn ngữ'
                        : '01. Multi-Algorithm Similarity'}
                    </div>
                    <p>
                      {settings.uiLang === 'vi'
                        ? 'Rabin–Karp, Winnowing, MinHash/LSH, LCS cấp từ, khoảng cách chỉnh sửa, chuẩn hóa dấu tiếng Việt, đối ứng khái niệm EN↔VI và tính tỷ lệ không cộng chồng.'
                        : 'Rabin–Karp rolling hash, Winnowing, MinHash/LSH, LCS, Edit Distance, Jaccard, EN↔VI cross-language alignment, and non-overlapping union word coverage.'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {settings.uiLang === 'vi'
                        ? '02. Chỉ số Tín hiệu AI Minh bạch'
                        : '02. Honest AI Signal Scoring'}
                    </div>
                    <p>
                      {settings.uiLang === 'vi'
                        ? 'Phân tích văn phong đa cấp độ (Shannon entropy, Burstiness CV, MATTR, Yule’s K, độ lệch văn phong) kèm bộ giảm dương tính giả cho tiếng Việt/ESL. Không bao giờ dùng làm bằng chứng kết luận đơn lẻ.'
                        : 'Multi-level stylometrics (Shannon entropy, Burstiness CV, MATTR, Yule’s K, drift) with Vietnamese/ESL false-positive dampening. Labeled strictly as uncalibrated AI Signal—never sole proof of misconduct.'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {settings.uiLang === 'vi'
                        ? '03. Kiến trúc 0 USD & Nguồn Mở Hợp pháp'
                        : '03. Zero-Cost Verified ($0) & Free Open Registries'}
                    </div>
                    <p>
                      {settings.uiLang === 'vi'
                        ? '100% chi phí API bắt buộc bằng 0 USD (khóa cứng endpoint trả phí). Truy vấn hợp pháp OpenAlex, Crossref, Semantic Scholar Public, CORE, DOAJ, Zenodo, HAL, OpenAIRE, arXiv, Europe PMC, Wikipedia và Kho IndexedDB ngoại tuyến.'
                        : 'Verified $0.00 mandatory API cost (paid endpoints hard-blocked pre-flight). Queries free legal open registries (OpenAlex, Crossref, Semantic Scholar Public, CORE, DOAJ, Zenodo, HAL, OpenAIRE, arXiv, Europe PMC, Wikipedia) plus offline IndexedDB repository.'}
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* 2. FULL DOCUMENT SCAN / PLAGIARISM / AI DETECTOR / INTEGRITY WORKSPACES */}
          {(activeView === 'full_scan' ||
            activeView === 'plagiarism' ||
            activeView === 'ai_detector' ||
            activeView === 'integrity') && (
            <div className="space-y-6">
              <DocumentInputPanel
                uiLang={settings.uiLang}
                title={title}
                setTitle={setTitle}
                text={text}
                setText={setText}
                documentType={documentType}
                setDocumentType={setDocumentType}
                scanMode={scanMode}
                setScanMode={setScanMode}
                citationStyle={citationStyle}
                setCitationStyle={setCitationStyle}
                exclusions={exclusions}
                setExclusions={setExclusions}
                enabledSources={enabledSources}
                setEnabledSources={setEnabledSources}
                privateScanMode={privateScanMode}
                setPrivateScanMode={setPrivateScanMode}
                externalApiConsent={externalApiConsent}
                setExternalApiConsent={setExternalApiConsent}
                referenceDocuments={referenceDocuments}
                setReferenceDocuments={setReferenceDocuments}
                isScanning={isScanning}
                error={scanError}
                onStartAnalysis={handleStartAnalysis}
                focusLabel={t[activeNavMeta.key]}
                browserLocalOnly={browserLocalOnly}
                setBrowserLocalOnly={setBrowserLocalOnly}
                localRepoCount={localRepoCount}
                isOnline={isOnline}
              />

              {latestReport && (
                <div ref={resultsAnchorRef}>
                  <ScanResultsView
                    key={`${latestReport.scanId}_${activeView}`}
                    report={latestReport}
                    uiLang={settings.uiLang}
                    focusTab={
                      activeView === 'plagiarism'
                        ? 'plagiarism'
                        : activeView === 'ai_detector'
                        ? 'ai'
                        : activeView === 'integrity'
                        ? 'integrity'
                        : 'overview'
                    }
                    onSaveHistory={handleSaveToHistory}
                    savedInHistory={savedInHistory}
                  />
                </div>
              )}
            </div>
          )}

          {/* 3. CITATION & REFERENCE CHECKER */}
          {activeView === 'citations' && (
            <CitationCheckerView
              uiLang={settings.uiLang}
              privateScanMode={privateScanMode}
              externalApiConsent={externalApiConsent}
            />
          )}

          {/* 4. DOCUMENT COMPARISON */}
          {activeView === 'comparison' && (
            <DocumentComparisonView
              uiLang={settings.uiLang}
              privateScanMode={privateScanMode}
              externalApiConsent={externalApiConsent}
            />
          )}

          {/* 5. LOCAL KNOWLEDGE REPOSITORY (IndexedDB) */}
          {activeView === 'local_repository' && (
            <LocalRepositoryView
              uiLang={settings.uiLang}
              isOnline={isOnline}
              onRepoChanged={setLocalRepoCount}
            />
          )}

          {/* 6. ZERO-COST GOVERNANCE DASHBOARD */}
          {activeView === 'cost_governance' && (
            <ZeroCostDashboardView
              uiLang={settings.uiLang}
              isOnline={isOnline}
              privateScanMode={privateScanMode}
            />
          )}

          {/* 7. SCAN HISTORY */}
          {activeView === 'history' && (
            <ScanHistoryView
              uiLang={settings.uiLang}
              history={history}
              saveHistoryOptIn={settings.saveHistoryOptIn}
              onToggleOptIn={(v) => updateSettings({ saveHistoryOptIn: v })}
              onLoadReport={(rep) => {
                setLatestReport(rep);
                setActiveView('full_scan');
              }}
              onDeleteOne={(id) => setHistory(deleteScanFromHistory(id))}
              onClearAll={() => {
                clearAllScanHistory();
                setHistory([]);
              }}
              onHistoryImported={(entries) => setHistory(entries)}
            />
          )}

          {/* 8. BENCHMARK CENTER */}
          {activeView === 'benchmarks' && <BenchmarkCenterView uiLang={settings.uiLang} />}

          {/* 9. SETTINGS */}
          {activeView === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={updateSettings}
              onClearHistory={() => {
                clearAllScanHistory();
                setHistory([]);
              }}
              serverHealth={serverHealth}
            />
          )}
        </main>
      </div>
    </div>
  );
}
