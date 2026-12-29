import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  EyeOff,
  Languages,
  Scale,
} from 'lucide-react';
import { PlagiarismMatch, ReviewerVerdict } from '../types/integrity';
import { computeTokenLevelDiff } from '../engine/plagiarismEngine';
import { isSafeDisplayUrl } from '../engine/security';
import { UiLang } from '../utils/i18n';
import {
  localizeCitationStatus,
  localizeMatchExplanation,
  localizeProviderName,
  localizeReviewerVerdict,
  localizeSimilarityType,
} from '../utils/reportLocalization';

interface SideBySideDiffInspectorProps {
  matches: PlagiarismMatch[];
  selectedMatchId: string | null;
  onSelectMatch: (id: string) => void;
  uiLang: UiLang;
  onExcludeSource?: (sourceId: string) => void;
  onUpdateReview?: (matchId: string, verdict: ReviewerVerdict, note: string) => void;
}

export const SideBySideDiffInspector: React.FC<SideBySideDiffInspectorProps> = ({
  matches,
  selectedMatchId,
  onSelectMatch,
  uiLang,
  onExcludeSource,
  onUpdateReview,
}) => {
  const isVi = uiLang === 'vi';
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'cross_or_para'>('all');

  const filteredMatches = useMemo(() => {
    if (filterMode === 'active') return matches.filter((m) => !m.isExcluded);
    if (filterMode === 'cross_or_para') {
      return matches.filter(
        (m) =>
          m.similarityType === 'cross_language' ||
          m.similarityType === 'paraphrased' ||
          m.diacriticNormalizationTriggered
      );
    }
    return matches;
  }, [matches, filterMode]);

  const currentIdx = useMemo(() => {
    if (filteredMatches.length === 0) return -1;
    const idx = filteredMatches.findIndex((m) => m.id === selectedMatchId);
    return idx >= 0 ? idx : 0;
  }, [filteredMatches, selectedMatchId]);

  const activeMatch = currentIdx >= 0 ? filteredMatches[currentIdx] : null;

  const userDiffTokens = useMemo(() => {
    if (!activeMatch) return [];
    return computeTokenLevelDiff(
      activeMatch.matchedUserText,
      activeMatch.matchedSourceText,
      Boolean(activeMatch.diacriticNormalizationTriggered)
    );
  }, [activeMatch]);

  const sourceDiffTokens = useMemo(() => {
    if (!activeMatch) return [];
    return computeTokenLevelDiff(
      activeMatch.matchedSourceText,
      activeMatch.matchedUserText,
      Boolean(activeMatch.diacriticNormalizationTriggered)
    );
  }, [activeMatch]);

  if (matches.length === 0) {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
        {isVi
          ? 'Không có đoạn trùng khớp nào cần đối chiếu song song trong phạm vi nguồn đã kiểm tra.'
          : 'No similarity matches to compare side-by-side within the consulted source scope.'}
      </section>
    );
  }

  const goPrev = () => {
    if (filteredMatches.length === 0) return;
    const prevIdx = (currentIdx - 1 + filteredMatches.length) % filteredMatches.length;
    onSelectMatch(filteredMatches[prevIdx].id);
  };

  const goNext = () => {
    if (filteredMatches.length === 0) return;
    const nextIdx = (currentIdx + 1) % filteredMatches.length;
    onSelectMatch(filteredMatches[nextIdx].id);
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Header & Committee Navigation Bar */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isVi
              ? 'Trình Đối chiếu Song song & Thẩm định Câu (Dành cho Hội đồng)'
              : 'Side-by-Side Source Diff & Sentence Evidence Inspector'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                ['all', isVi ? 'Tất cả' : 'All'],
                ['active', isVi ? 'Đang tính điểm' : 'Active Only'],
                ['cross_or_para', isVi ? 'EN↔VI / Paraphrase' : 'EN↔VI / Paraphrase'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  filterMode === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredMatches.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={goPrev}
                aria-label={isVi ? 'Đoạn trước' : 'Previous match'}
                className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums px-2 text-slate-600 dark:text-slate-300">
                {currentIdx + 1} / {filteredMatches.length}
              </span>
              <button
                type="button"
                onClick={goNext}
                aria-label={isVi ? 'Đoạn tiếp theo' : 'Next match'}
                className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {!activeMatch ? (
        <div className="p-6 text-xs text-slate-500 text-center">
          {isVi
            ? 'Không có đoạn trùng khớp nào thỏa điều kiện lọc hiện tại.'
            : 'No matches fit the current filter.'}
        </div>
      ) : (
        <div className="p-5 space-y-4">
          {/* Source Provenance & Classification Strip */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeMatch.sourceTitle}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  {activeMatch.sourceAuthor} ({activeMatch.sourceYear})
                </span>
                <span>·</span>
                <span>{activeMatch.scopeChecked}</span>
                <span>·</span>
                <span>{localizeCitationStatus(activeMatch.citationStatus, uiLang)}</span>
                {activeMatch.sourceDoi && (
                  <>
                    <span>·</span>
                    <span className="font-mono text-[11px]">DOI: {activeMatch.sourceDoi}</span>
                  </>
                )}
                {isSafeDisplayUrl(activeMatch.sourceUrl) && (
                  <a
                    href={activeMatch.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    {isVi ? 'Mở nguồn' : 'Open Source'} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold text-slate-800 dark:text-slate-200">
                {localizeSimilarityType(activeMatch.similarityType, uiLang)}
              </span>
              <span className="font-mono tabular-nums font-bold text-red-700 dark:text-red-400">
                {activeMatch.similarityScore}%
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {isVi ? 'Tin cậy' : 'Conf'} {activeMatch.confidence}%
              </span>
              {activeMatch.isExcluded && (
                <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px]">
                  {isVi ? 'Đã loại trừ' : 'Excluded'}
                </span>
              )}
            </div>
          </div>

          {/* True Side-by-Side Token-Level LCS Diff Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span>
                  {isVi ? 'Đoạn trong Bản thảo nộp' : 'Submitted Manuscript Segment'}
                </span>
                <span className="font-mono tabular-nums">
                  {activeMatch.matchedWordCount} {isVi ? 'từ' : 'words'}
                </span>
              </div>
              <p className="text-sm leading-7 text-slate-900 dark:text-slate-100">
                {userDiffTokens.map((tok, i) => {
                  if (tok.status === 'space') return <React.Fragment key={i}>{tok.text}</React.Fragment>;
                  if (tok.status === 'matched') {
                    return (
                      <span
                        key={i}
                        className="bg-red-100 dark:bg-red-900/60 text-red-950 dark:text-red-100 rounded-xs px-0.5 font-medium"
                      >
                        {tok.text}
                      </span>
                    );
                  }
                  if (tok.status === 'reordered') {
                    return (
                      <span
                        key={i}
                        className="bg-amber-100/90 dark:bg-amber-900/50 text-amber-950 dark:text-amber-100 border-b border-dashed border-amber-500 rounded-xs px-0.5"
                      >
                        {tok.text}
                      </span>
                    );
                  }
                  return <span key={i}>{tok.text}</span>;
                })}
              </p>
            </div>

            <div className="bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span>
                  {isVi ? 'Đoạn đối chiếu từ Nguồn gốc' : 'Matched Source Passage'}
                </span>
                <span>{localizeProviderName(activeMatch.sourceProvider, uiLang)}</span>
              </div>
              <p className="text-sm leading-7 text-slate-900 dark:text-slate-100">
                {sourceDiffTokens.map((tok, i) => {
                  if (tok.status === 'space') return <React.Fragment key={i}>{tok.text}</React.Fragment>;
                  if (tok.status === 'matched') {
                    return (
                      <span
                        key={i}
                        className="bg-blue-100 dark:bg-blue-900/60 text-blue-950 dark:text-blue-100 rounded-xs px-0.5 font-medium"
                      >
                        {tok.text}
                      </span>
                    );
                  }
                  if (tok.status === 'reordered') {
                    return (
                      <span
                        key={i}
                        className="bg-amber-100/90 dark:bg-amber-900/50 text-amber-950 dark:text-amber-100 border-b border-dashed border-amber-500 rounded-xs px-0.5"
                      >
                        {tok.text}
                      </span>
                    );
                  }
                  return <span key={i}>{tok.text}</span>;
                })}
              </p>
            </div>
          </div>

          {/* Diff Legend */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-200 dark:bg-red-800 inline-block" />
              {isVi ? 'Trùng khớp chuỗi LCS' : 'LCS Aligned Tokens'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-200 dark:bg-amber-800 inline-block" />
              {isVi ? 'Từ trùng lặp nhưng đảo trật tự' : 'Reordered Shared Tokens'}
            </span>
            {activeMatch.diacriticNormalizationTriggered && (
              <span className="font-medium text-amber-700 dark:text-amber-400">
                {isVi
                  ? '• Đã kích hoạt chuẩn hóa dấu thanh tiếng Việt (phát hiện lược/đổi dấu)'
                  : '• Vietnamese diacritic-folding alignment triggered (missing/altered tone marks)'}
              </span>
            )}
          </div>

          {/* Cross-Language EN <-> VI Concept Alignment Table (when present) */}
          {activeMatch.alignedConceptPairs && activeMatch.alignedConceptPairs.length > 0 && (
            <div className="bg-orange-50/60 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900 rounded-lg p-3.5 space-y-2">
              <div className="text-xs font-semibold text-orange-950 dark:text-orange-200 inline-flex items-center gap-1.5">
                <Languages className="w-4 h-4 shrink-0" />
                {isVi
                  ? `Bằng chứng Khái niệm Song ngữ EN↔VI (${activeMatch.alignedConceptPairs.length} điểm đối ứng)`
                  : `Bilingual EN↔VI Concept Alignment Evidence (${activeMatch.alignedConceptPairs.length} anchors)`}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {activeMatch.alignedConceptPairs.map((pair, idx) => (
                  <div
                    key={idx}
                    className="bg-white dark:bg-slate-900 border border-orange-200/80 dark:border-orange-900/60 rounded px-2.5 py-1.5 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {pair.manuscriptTerm}
                    </span>
                    <span className="text-orange-600 dark:text-orange-400 shrink-0">↔</span>
                    <span className="text-slate-600 dark:text-slate-300 truncate">{pair.sourceTerm}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Forensic Algorithm Metrics Breakdown (Upgraded Zero-Cost Hybrid Engine) */}
          {activeMatch.algorithmMetrics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2 text-xs">
              {[
                [isVi ? 'Chuỗi LCS' : 'Token LCS', `${activeMatch.algorithmMetrics.lcsPercent}%`],
                [
                  'Smith-Waterman',
                  activeMatch.algorithmMetrics.smithWatermanPercent !== undefined
                    ? `${activeMatch.algorithmMetrics.smithWatermanPercent}%`
                    : `${activeMatch.algorithmMetrics.editSimilarityPercent}%`,
                ],
                [
                  'SimHash 64-bit',
                  activeMatch.algorithmMetrics.simHashSimilarityPercent !== undefined
                    ? `${activeMatch.algorithmMetrics.simHashSimilarityPercent}%`
                    : '—',
                ],
                [
                  isVi ? 'Vector Ngữ nghĩa 0đ' : 'Local Semantic Vec',
                  activeMatch.algorithmMetrics.localSemanticCosinePercent !== undefined
                    ? `${activeMatch.algorithmMetrics.localSemanticCosinePercent}%`
                    : '—',
                ],
                [
                  'Okapi BM25',
                  activeMatch.algorithmMetrics.bm25Score !== undefined
                    ? `${activeMatch.algorithmMetrics.bm25Score}`
                    : '—',
                ],
                [isVi ? 'Tương đồng Edit' : 'Edit Sim', `${activeMatch.algorithmMetrics.editSimilarityPercent}%`],
                ['3-gram Jaccard', `${activeMatch.algorithmMetrics.triGramJaccardPercent}%`],
                [isVi ? 'Từ vựng Jaccard' : 'Lexical Jaccard', `${activeMatch.algorithmMetrics.uniGramJaccardPercent}%`],
                [isVi ? 'Dấu vân tay RK' : 'RK Fingerprint', `${activeMatch.algorithmMetrics.fingerprintOverlapPercent}%`],
                activeMatch.algorithmMetrics.crossLanguageAlignmentPercent !== undefined
                  ? [
                      isVi ? 'Đối ứng EN↔VI' : 'EN↔VI Align',
                      `${activeMatch.algorithmMetrics.crossLanguageAlignmentPercent}%`,
                    ]
                  : activeMatch.algorithmMetrics.diacriticFoldedSimilarityPercent !== undefined
                  ? [
                      isVi ? 'Chuẩn hóa dấu VI' : 'VI Folded Sim',
                      `${activeMatch.algorithmMetrics.diacriticFoldedSimilarityPercent}%`,
                    ]
                  : [
                      'RRF Fusion',
                      activeMatch.algorithmMetrics.rrfScore !== undefined
                        ? `${activeMatch.algorithmMetrics.rrfScore}`
                        : '—',
                    ],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-2"
                >
                  <div className="text-[11px] text-slate-500">{label}</div>
                  <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {val}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Rationale Explanation */}
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <strong>{isVi ? 'Giải thích thuật toán:' : 'Forensic Rationale:'}</strong>{' '}
            {localizeMatchExplanation(activeMatch, uiLang)}
          </p>

          {/* Faculty / Committee Verdict & Local Audit Note */}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-slate-500" />
                  {isVi ? 'Nhận định Hội đồng / Phản biện:' : 'Reviewer Audit Decision:'}
                </span>
                {(['pending', 'confirmed', 'acceptable'] as ReviewerVerdict[]).map((v) => {
                  const isSelected = (activeMatch.reviewerVerdict || 'pending') === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onUpdateReview?.(activeMatch.id, v, activeMatch.reviewerNote || '')}
                      className={`px-2.5 py-1 rounded-md border text-xs transition-colors whitespace-nowrap ${
                        isSelected
                          ? v === 'confirmed'
                            ? 'bg-red-700 border-red-700 text-white font-medium'
                            : v === 'acceptable'
                            ? 'bg-emerald-700 border-emerald-700 text-white font-medium'
                            : 'bg-slate-900 dark:bg-blue-700 border-slate-900 dark:border-blue-700 text-white font-medium'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {localizeReviewerVerdict(v, uiLang)}
                    </button>
                  );
                })}
              </div>

              {onExcludeSource && (
                <button
                  type="button"
                  onClick={() => onExcludeSource(activeMatch.sourceId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  {isVi ? 'Loại trừ nguồn' : 'Exclude Source'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={activeMatch.reviewerNote || ''}
                onChange={(e) =>
                  onUpdateReview?.(
                    activeMatch.id,
                    activeMatch.reviewerVerdict || 'pending',
                    e.target.value
                  )
                }
                placeholder={
                  isVi
                    ? 'Nhập ghi chú thẩm định của giảng viên / hội đồng (lưu cục bộ & xuất kèm báo cáo)...'
                    : 'Enter committee review note (stored locally & included in exported reports)...'
                }
                aria-label={isVi ? 'Ghi chú phản biện' : 'Reviewer note'}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
