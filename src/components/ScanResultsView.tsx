import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ExclusionOptions,
  FullScanReport,
  HighlightAnnotation,
  ReviewerVerdict,
} from '../types/integrity';
import { recalculateSimilarityScores } from '../engine/plagiarismEngine';
import {
  exportReportCsv,
  exportReportDocx,
  exportReportHtml,
  exportReportJson,
  exportReportPdf,
  ReportDetailLevel,
} from '../utils/reportExporter';
import { HighlightViewer } from './HighlightViewer';
import { SideBySideDiffInspector } from './SideBySideDiffInspector';
import { UI_STRINGS, UiLang } from '../utils/i18n';
import {
  buildLocalizedConclusion,
  localizeAiClassification,
  localizeCitationStatus,
  localizeExclusionReason,
  localizeLimitationText,
  localizeMatchExplanation,
  localizePlagiarismDisclaimer,
  localizeRefStatus,
  localizeReviewerVerdict,
  localizeSimilarityType,
  REPORT_LABELS,
} from '../utils/reportLocalization';

interface ScanResultsViewProps {
  report: FullScanReport;
  uiLang: UiLang;
  focusTab?: 'overview' | 'plagiarism' | 'ai' | 'integrity';
  onSaveHistory?: (report: FullScanReport) => void;
  savedInHistory?: boolean;
}

export const ScanResultsView: React.FC<ScanResultsViewProps> = ({
  report,
  uiLang,
  focusTab = 'overview',
  onSaveHistory,
  savedInHistory,
}) => {
  const t = UI_STRINGS[uiLang];
  const lbl = REPORT_LABELS[uiLang];
  const isVi = uiLang === 'vi';

  const [liveExclusions, setLiveExclusions] = useState<ExclusionOptions>(report.exclusionsApplied);
  const [detailLevel, setDetailLevel] = useState<ReportDetailLevel>('forensic');
  const [activeTab, setActiveTab] = useState<'overview' | 'plagiarism' | 'ai' | 'integrity' | 'agents'>(
    focusTab
  );
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(
    report.plagiarism.matches[0]?.id ?? null
  );
  const [reviewOverrides, setReviewOverrides] = useState<
    Record<string, { verdict: ReviewerVerdict; note: string }>
  >({});

  // Recalculate similarity dynamically whenever user toggles exclusions, excludes a source, or updates committee annotations
  const liveReport = useMemo<FullScanReport>(() => {
    const matchesWithReviews = report.plagiarism.matches.map((m) => {
      const ov = reviewOverrides[m.id];
      return ov ? { ...m, reviewerVerdict: ov.verdict, reviewerNote: ov.note } : m;
    });
    const recalculated = recalculateSimilarityScores(
      report.rawText,
      report.document,
      matchesWithReviews,
      liveExclusions
    );
    const activeMatchIds = new Set(recalculated.updatedMatches.filter((m) => !m.isExcluded).map((m) => m.id));
    const filteredHighlights: HighlightAnnotation[] = report.highlights.filter(
      (h) => !h.matchId || activeMatchIds.has(h.matchId)
    );
    return {
      ...report,
      exclusionsApplied: liveExclusions,
      highlights: filteredHighlights,
      plagiarism: {
        ...report.plagiarism,
        overallSimilarityScore: recalculated.overallSimilarityScore,
        adjustedSimilarityScore: recalculated.adjustedSimilarityScore,
        exactMatchScore: recalculated.exactMatchScore,
        paraphrasedSimilarityScore: recalculated.paraphrasedSimilarityScore,
        semanticSimilarityScore: recalculated.semanticSimilarityScore,
        crossLanguageSimilarityScore: recalculated.crossLanguageSimilarityScore,
        selfPlagiarismScore: recalculated.selfPlagiarismScore,
        uniqueMatchedWordCount: recalculated.uniqueMatchedWordCount,
        adjustedMatchedWordCount: recalculated.adjustedMatchedWordCount,
        matches: recalculated.updatedMatches,
      },
    };
  }, [report, liveExclusions, reviewOverrides]);

  const similarityChartData = [
    { name: isVi ? 'Tổng thể' : 'Overall', value: liveReport.plagiarism.overallSimilarityScore },
    { name: isVi ? 'Hiệu chỉnh' : 'Adjusted', value: liveReport.plagiarism.adjustedSimilarityScore },
    { name: isVi ? 'Nguyên văn' : 'Exact', value: liveReport.plagiarism.exactMatchScore },
    { name: isVi ? 'Diễn đạt lại' : 'Paraphrase', value: liveReport.plagiarism.paraphrasedSimilarityScore },
    { name: isVi ? 'Ngữ nghĩa' : 'Semantic', value: liveReport.plagiarism.semanticSimilarityScore },
    { name: isVi ? 'EN↔VI' : 'Cross-Lang', value: liveReport.plagiarism.crossLanguageSimilarityScore },
  ];

  const handleExcludeSource = (sourceId: string) => {
    setLiveExclusions((prev) => ({
      ...prev,
      excludedSourceIds: prev.excludedSourceIds.includes(sourceId)
        ? prev.excludedSourceIds
        : [...prev.excludedSourceIds, sourceId],
    }));
  };

  const handleUpdateReview = (matchId: string, verdict: ReviewerVerdict, note: string) => {
    setReviewOverrides((prev) => ({ ...prev, [matchId]: { verdict, note } }));
  };

  const handleJumpToDiff = (matchId: string) => {
    setSelectedMatchId(matchId);
    setActiveTab('plagiarism');
  };

  return (
    <div className="space-y-6">
      {/* Header & 5-Format Localized Export Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                {liveReport.systemVersion} · {liveReport.scanMode.toUpperCase()} · {liveReport.document.language.toUpperCase()} ·{' '}
                {liveReport.document.wordCount.toLocaleString()} {t.words} ·{' '}
                <span className="font-mono tabular-nums">{liveReport.processingTimeMs}ms</span>
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                {liveReport.costGuardStatus || 'ZERO-COST VERIFIED'} · ${(liveReport.estimatedBillableCostUsd ?? 0).toFixed(2)}
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {liveReport.document.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-4xl leading-relaxed">
              {buildLocalizedConclusion(liveReport, uiLang)}
            </p>
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setDetailLevel('summary')}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  detailLevel === 'summary'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.summary_mode}
              </button>
              <button
                type="button"
                onClick={() => setDetailLevel('forensic')}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  detailLevel === 'forensic'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.forensic_mode}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => exportReportPdf(liveReport, detailLevel, uiLang)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                type="button"
                onClick={() => exportReportDocx(liveReport, detailLevel, uiLang)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> DOCX
              </button>
              <button
                type="button"
                onClick={() => exportReportCsv(liveReport, detailLevel, uiLang)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() => exportReportJson(liveReport, detailLevel, uiLang)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> JSON
              </button>
              <button
                type="button"
                onClick={() => exportReportHtml(liveReport, detailLevel, uiLang)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> HTML
              </button>
              {onSaveHistory && !liveReport.privateScanMode && (
                <button
                  type="button"
                  disabled={savedInHistory}
                  onClick={() => onSaveHistory(liveReport)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-blue-700 text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {savedInHistory ? (isVi ? 'Đã lưu' : 'Saved') : isVi ? 'Lưu lịch sử' : 'Save Locally'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Cross-Agent Disagreement Alert (if any) */}
        {liveReport.disagreements.length > 0 && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg p-3.5 text-xs text-amber-950 dark:text-amber-200 space-y-1">
            <div className="font-semibold inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {isVi
                ? 'Phát hiện bất đồng giữa các tầng kiểm chứng — Chuyển sang trạng thái Cần xem xét'
                : 'Cross-Agent Disagreement Flagged — Requires Human Review'}
            </div>
            {liveReport.disagreements.map((d, idx) => (
              <p key={idx}>{d}</p>
            ))}
          </div>
        )}

        {/* All 13 Required Separate Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{lbl.overallSimilarity}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {liveReport.plagiarism.overallSimilarityScore}%
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {liveReport.plagiarism.uniqueMatchedWordCount} / {liveReport.plagiarism.eligibleWordCount} {lbl.words}
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{lbl.adjustedSimilarity}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-0.5">
              {liveReport.plagiarism.adjustedSimilarityScore}%
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">{lbl.afterExclusions}</div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{lbl.aiSignalScore}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-purple-700 dark:text-purple-400 mt-0.5">
              {liveReport.aiContent.aiSignalScore !== null ? `${liveReport.aiContent.aiSignalScore}/100` : 'N/A'}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              {localizeAiClassification(liveReport.aiContent.classification, uiLang)} · {lbl.confidence}{' '}
              {liveReport.aiContent.confidence}%
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{lbl.citationVerification}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {liveReport.citations.verifiedCount}/{liveReport.citations.totalReferences}
            </div>
            <div className="text-[11px] text-slate-500">
              {liveReport.citations.detectedStyle} · {liveReport.citations.integrityFindings.length} {lbl.findings}
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{lbl.coverageAndSources}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {liveReport.documentCoveragePercent}%
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {liveReport.sourcesSuccessfullyChecked} {lbl.providers} · {liveReport.unverifiedFindingsCount}{' '}
              {lbl.unverified}
            </div>
          </div>
        </div>

        {/* Granular Similarity Sub-Scores Strip */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 pt-1">
          <span className="tabular-nums">
            {lbl.exactMatch}:{' '}
            <strong className="text-red-700 dark:text-red-400">{liveReport.plagiarism.exactMatchScore}%</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {lbl.paraphrased}:{' '}
            <strong className="text-orange-700 dark:text-orange-400">
              {liveReport.plagiarism.paraphrasedSimilarityScore}%
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {lbl.semantic}:{' '}
            <strong className="text-orange-700 dark:text-orange-400">
              {liveReport.plagiarism.semanticSimilarityScore}%
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {lbl.crossLanguage}:{' '}
            <strong className="text-orange-700 dark:text-orange-400">
              {liveReport.plagiarism.crossLanguageSimilarityScore}%
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {lbl.selfPlagiarism}: <strong>{liveReport.plagiarism.selfPlagiarismScore}%</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {lbl.integrityFindings}: <strong>{liveReport.citations.integrityFindings.length}</strong>
          </span>
        </div>
      </div>

      {/* Interactive Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            { id: 'overview', en: 'Annotated Document', vi: 'Văn bản & Highlight' },
            {
              id: 'plagiarism',
              en: `Side-by-Side Diff & Exclusions (${liveReport.plagiarism.matches.length})`,
              vi: `Đối chiếu Song song & Loại trừ (${liveReport.plagiarism.matches.length})`,
            },
            { id: 'ai', en: 'AI Signal & Stylometrics', vi: 'Dấu hiệu AI & Văn phong' },
            {
              id: 'integrity',
              en: `Citations & Integrity (${liveReport.citations.integrityFindings.length})`,
              vi: `Trích dẫn & Liêm chính (${liveReport.citations.integrityFindings.length})`,
            },
            { id: 'agents', en: 'Multi-Agent Audit & Scope', vi: 'Kiểm chứng Đa tầng' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {isVi ? tab.vi : tab.en}
          </button>
        ))}
      </div>

      {/* TAB 1: Interactive Highlight Viewer */}
      {activeTab === 'overview' && (
        <HighlightViewer
          report={liveReport}
          uiLang={uiLang}
          onExcludeSource={handleExcludeSource}
          onInspectMatch={handleJumpToDiff}
        />
      )}

      {/* TAB 2: Side-by-Side Source Diff Inspector + Live Exclusion Recalculation */}
      {activeTab === 'plagiarism' && (
        <div className="space-y-5">
          <SideBySideDiffInspector
            matches={liveReport.plagiarism.matches}
            selectedMatchId={selectedMatchId}
            onSelectMatch={setSelectedMatchId}
            uiLang={uiLang}
            onExcludeSource={handleExcludeSource}
            onUpdateReview={handleUpdateReview}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <SlidersHorizontal className="w-4 h-4" />
                {isVi
                  ? 'Bộ lọc Loại trừ Trực tiếp (Tính lại không cộng chồng)'
                  : 'Live Exclusion Controls (Non-Overlapping Recalculation)'}
              </div>
              <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {(
                  [
                    ['excludeReferences', lbl.exclusions.excludeReferences],
                    ['excludeDirectQuotes', lbl.exclusions.excludeDirectQuotes],
                    ['excludeInTextCitations', lbl.exclusions.excludeInTextCitations],
                    ['excludeDomainTerminology', lbl.exclusions.excludeDomainTerminology],
                    ['excludeCommonPhrases', lbl.exclusions.excludeCommonPhrases],
                    ['excludeAcademicTemplates', lbl.exclusions.excludeAcademicTemplates],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={liveExclusions[key]}
                      onChange={(e) => setLiveExclusions((p) => ({ ...p, [key]: e.target.checked }))}
                      className="accent-blue-700"
                    />
                  </label>
                ))}
                <label className="flex items-center justify-between pt-1">
                  <span>{lbl.minMatchWords}</span>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={liveExclusions.excludeShortMatchesWords}
                    onChange={(e) =>
                      setLiveExclusions((p) => ({
                        ...p,
                        excludeShortMatchesWords: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-16 text-right font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-2 py-1"
                  />
                </label>
                {liveExclusions.excludedSourceIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLiveExclusions((p) => ({ ...p, excludedSourceIds: [] }))}
                    className="text-blue-700 dark:text-blue-400 hover:underline pt-1"
                  >
                    {lbl.restoreSources(liveExclusions.excludedSourceIds.length)}
                  </button>
                )}
              </div>

              <div className="h-52 pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={similarityChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                    <Tooltip />
                    <Bar dataKey="value" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {lbl.verifiedMatches} ({liveReport.plagiarism.matches.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {localizePlagiarismDisclaimer(uiLang, liveReport.plagiarism.disclaimer)}
              </p>
              {liveReport.plagiarism.matches.length === 0 ? (
                <p className="text-xs text-slate-500 py-6">{lbl.noMatches}</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                  {liveReport.plagiarism.matches.map((m) => {
                    const isSelected = selectedMatchId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMatchId(m.id)}
                        className={`w-full text-left py-3 px-2 rounded-md space-y-1.5 text-xs transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-950/50'
                        } ${m.isExcluded ? 'opacity-55' : ''}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{m.sourceTitle}</span>
                          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {localizeSimilarityType(m.similarityType, uiLang)} · {m.similarityScore}% · {lbl.confidence}{' '}
                            {m.confidence}%
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.sourceAuthor} ({m.sourceYear}) · {m.scopeChecked} ·{' '}
                          {localizeCitationStatus(m.citationStatus, uiLang)}
                          {m.reviewerVerdict && m.reviewerVerdict !== 'pending' && (
                            <span className="ml-1.5 font-semibold text-blue-700 dark:text-blue-400">
                              · {localizeReviewerVerdict(m.reviewerVerdict, uiLang)}
                            </span>
                          )}
                          {m.isExcluded &&
                            ` · ${isVi ? 'ĐÃ LOẠI TRỪ' : 'EXCLUDED'} (${m.excludedByRules
                              .map((r) => localizeExclusionReason(r, uiLang))
                              .join(', ')})`}
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{localizeMatchExplanation(m, uiLang)}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AI Content Signal & Stylometrics */}
      {activeTab === 'ai' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isVi
                    ? 'Phân tích Văn phong Đa cấp độ & Tín hiệu Nội dung AI'
                    : 'Hybrid Multi-Level Stylometric & AI Signal Analysis'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isVi ? 'Phân loại:' : 'Classification:'}{' '}
                  <strong>{localizeAiClassification(liveReport.aiContent.classification, uiLang)}</strong> ·{' '}
                  {lbl.aiSignalScore}:{' '}
                  <strong className="font-mono tabular-nums">
                    {liveReport.aiContent.aiSignalScore !== null
                      ? `${liveReport.aiContent.aiSignalScore}/100${
                          liveReport.aiContent.uncertaintyMargin !== undefined
                            ? ` (±${liveReport.aiContent.uncertaintyMargin})`
                            : ''
                        }`
                      : isVi
                      ? 'Chưa kết luận'
                      : 'Inconclusive'}
                  </strong>{' '}
                  ({lbl.uncalibratedNotProb}) ·{' '}
                  {liveReport.aiContent.modelAgreementPercent !== undefined && (
                    <>
                      {isVi ? 'Đồng thuận 4 bộ đo:' : '4-Detector Agreement:'}{' '}
                      <strong className="font-mono">{liveReport.aiContent.modelAgreementPercent}%</strong> ·{' '}
                    </>
                  )}
                  {lbl.coverage}: {liveReport.aiContent.coverageRatio}%
                  {liveReport.aiContent.vietnamesePipelineApplied && (
                    <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium text-[10px]">
                      {isVi ? 'Chuyên biệt Tiếng Việt' : 'Vietnamese Pipeline Active'}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {liveReport.aiContent.styleShiftDetected && (
              <div className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-3 text-slate-700 dark:text-slate-300">
                <strong>{lbl.styleShiftDetected}</strong> {liveReport.aiContent.styleShiftDescription}
              </div>
            )}

            {/* 4 Independent Zero-Cost Local Sub-Detectors */}
            {liveReport.aiContent.subDetectorSignals && liveReport.aiContent.subDetectorSignals.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {liveReport.aiContent.subDetectorSignals.map((sd) => (
                  <div
                    key={sd.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{sd.name}</span>
                      <span className="font-mono font-bold tabular-nums text-purple-700 dark:text-purple-400">
                        {sd.score}/100
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {sd.layer} · {Math.round(sd.weight * 100)}% wt
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">{sd.rationale}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
              {[
                [lbl.stylometricMetrics[0], `${liveReport.aiContent.stylometrics.shannonTokenEntropy} bits`],
                [lbl.stylometricMetrics[1], liveReport.aiContent.stylometrics.burstinessIndex.toFixed(3)],
                [
                  lbl.stylometricMetrics[2],
                  `${liveReport.aiContent.stylometrics.meanSentenceLength} ± ${liveReport.aiContent.stylometrics.sentenceLengthStdDev} ${lbl.words}`,
                ],
                [lbl.stylometricMetrics[3], liveReport.aiContent.stylometrics.mattr.toFixed(3)],
                [lbl.stylometricMetrics[4], `${(liveReport.aiContent.stylometrics.hapaxLegomenaRatio * 100).toFixed(1)}%`],
                [
                  lbl.stylometricMetrics[5],
                  `${liveReport.aiContent.stylometrics.yulesK} / ${liveReport.aiContent.stylometrics.guiraudsR}`,
                ],
                [lbl.stylometricMetrics[6], `${liveReport.aiContent.stylometrics.formulaicTransitionDensity} / 100w`],
                [lbl.stylometricMetrics[7], liveReport.aiContent.stylometrics.authorshipConsistencyDrift.toFixed(3)],
                [
                  isVi ? 'Tỷ lệ nén LZ77' : 'LZ77 Compression',
                  liveReport.aiContent.stylometrics.compressionRatio !== undefined
                    ? liveReport.aiContent.stylometrics.compressionRatio.toFixed(3)
                    : '—',
                ],
                [
                  isVi ? 'Đuôi phân bố Zipf' : 'Zipf Tail Ratio',
                  liveReport.aiContent.stylometrics.zipfTailRatio !== undefined
                    ? `${(liveReport.aiContent.stylometrics.zipfTailRatio * 100).toFixed(1)}%`
                    : '—',
                ],
                [
                  isVi ? 'Char-3gram Surprisal' : 'Char-3gram Surprisal',
                  liveReport.aiContent.stylometrics.ngramSurprisalProxy !== undefined
                    ? `${liveReport.aiContent.stylometrics.ngramSurprisalProxy} bits`
                    : '—',
                ],
                [
                  isVi ? 'Mật độ từ ghép VI' : 'VI Compound Density',
                  liveReport.aiContent.stylometrics.vietnameseCompoundDensity !== undefined
                    ? `${liveReport.aiContent.stylometrics.vietnameseCompoundDensity}/100w`
                    : '—',
                ],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{k}</div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {v}
                  </div>
                </div>
              ))}
            </div>

            {/* Paragraph-Level Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">{lbl.paragraphHeaders[0]}</th>
                    <th className="py-2 px-3 font-medium text-right">{lbl.paragraphHeaders[1]}</th>
                    <th className="py-2 px-3 font-medium">{lbl.paragraphHeaders[2]}</th>
                    <th className="py-2 px-3 font-medium text-right">{lbl.paragraphHeaders[3]}</th>
                    <th className="py-2 pl-3 font-medium">{lbl.paragraphHeaders[4]}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {liveReport.aiContent.paragraphSignals.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        P#{p.index + 1}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.wordCount}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                        {localizeAiClassification(p.classification, uiLang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {p.signalScore !== null ? `${p.signalScore}/100` : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-300">
                        {p.contributingFactors[0]}
                        {p.falsePositiveAdjustments.length > 0 && (
                          <span className="text-slate-400"> · {p.falsePositiveAdjustments[0]}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="font-semibold text-slate-700 dark:text-slate-300">{lbl.methodologicalSafeguards}</div>
              {liveReport.aiContent.limitations.map((lim, i) => (
                <p key={i}>• {localizeLimitationText(lim, uiLang)}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Citations & Academic Integrity Findings */}
      {activeTab === 'integrity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lbl.refValidation} ({liveReport.citations.references.length}) · {isVi ? 'Chuẩn:' : 'Style:'}{' '}
              {liveReport.citations.detectedStyle}
            </h3>
            {liveReport.citations.references.length === 0 ? (
              <p className="text-xs text-slate-500">{lbl.noRefSection}</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                {liveReport.citations.references.map((r, i) => (
                  <div key={r.referenceId} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        #{i + 1} · {localizeRefStatus(r.status, uiLang)}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">{lbl.citedTimes(r.citedCount)}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{r.rawText}</p>
                    <p className="text-[11px] text-slate-500">{r.explanation}</p>
                    {r.mismatches.length > 0 && (
                      <p className="text-[11px] text-red-700 dark:text-red-400">{r.mismatches.join(' ')}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lbl.academicIntegrityFindings} ({liveReport.citations.integrityFindings.length})
            </h3>
            {liveReport.citations.integrityFindings.length === 0 ? (
              <p className="text-xs text-slate-500">{lbl.noIntegrityIssues}</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                {liveReport.citations.integrityFindings.map((f) => (
                  <div key={f.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{f.title}</span>
                      <span className="font-mono uppercase text-[11px] text-slate-500">{f.severity}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{f.description}</p>
                    <p className="text-[11px] text-blue-700 dark:text-blue-400">
                      {lbl.action}: {f.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Multi-Agent Trace & Consulted Scope */}
      {activeTab === 'agents' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {lbl.multiAgentTrace}
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {liveReport.multiAgentTrace.map((step) => (
                <div key={step.stage} className="py-2.5 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <div className="space-y-0.5 max-w-3xl">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      0{step.stage}. {step.agentName} ·{' '}
                      <span className="font-normal text-slate-500 uppercase">{step.status.replace('_', ' ')}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{step.summary}</p>
                  </div>
                  <span className="font-mono tabular-nums text-slate-500">{step.durationMs}ms</span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
              {lbl.scopeDisclosure}
            </h4>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {liveReport.overallLimitations.map((l, i) => (
                <li key={i}>• {localizeLimitationText(l, uiLang)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
