import React, { useMemo, useState } from 'react';
import { ExternalLink, EyeOff, Scale } from 'lucide-react';
import {
  FullScanReport,
  HighlightAnnotation,
  HighlightCategory,
} from '../types/integrity';
import { computeTokenLevelDiff } from '../engine/plagiarismEngine';
import { isSafeDisplayUrl } from '../engine/security';
import { UiLang } from '../utils/i18n';
import {
  localizeAiClassification,
  localizeCitationStatus,
  localizeMatchExplanation,
  localizeSimilarityType,
} from '../utils/reportLocalization';

interface HighlightViewerProps {
  report: FullScanReport;
  uiLang: UiLang;
  onExcludeSource?: (sourceId: string) => void;
  onInspectMatch?: (matchId: string) => void;
}

const CATEGORY_STYLES: Record<HighlightCategory, { bg: string; labelEn: string; labelVi: string; swatch: string }> = {
  exact_match: {
    bg: 'bg-red-100/90 dark:bg-red-950/60 border-b-2 border-red-600 text-slate-950 dark:text-red-100',
    labelEn: 'Direct Verified Similarity',
    labelVi: 'Tương đồng trực tiếp đã xác minh',
    swatch: 'bg-red-500',
  },
  semantic_or_paraphrase: {
    bg: 'bg-orange-100/90 dark:bg-orange-950/60 border-b-2 border-orange-500 text-slate-950 dark:text-orange-100',
    labelEn: 'Paraphrase / Semantic Review',
    labelVi: 'Diễn đạt lại / Ngữ nghĩa cần xem xét',
    swatch: 'bg-orange-500',
  },
  ai_signal: {
    bg: 'bg-purple-100/80 dark:bg-purple-950/60 border-b-2 border-purple-500 text-slate-950 dark:text-purple-100',
    labelEn: 'AI Stylometric Signal',
    labelVi: 'Dấu hiệu AI cần xem xét',
    swatch: 'bg-purple-500',
  },
  citation_issue: {
    bg: 'bg-amber-100/90 dark:bg-amber-950/60 border-b-2 border-amber-500 text-slate-950 dark:text-amber-100',
    labelEn: 'Citation / Integrity Issue',
    labelVi: 'Vấn đề trích dẫn / Liêm chính',
    swatch: 'bg-amber-500',
  },
  unverified_or_unchecked: {
    bg: 'bg-slate-200/80 dark:bg-slate-800/80 border-b-2 border-slate-400 text-slate-900 dark:text-slate-200',
    labelEn: 'Inconclusive / Insufficient Data',
    labelVi: 'Chưa đủ bằng chứng / Chưa kiểm tra',
    swatch: 'bg-slate-400',
  },
};

function renderDiffTokens(userText: string, sourceText: string, foldDiacritics = false) {
  const tokens = computeTokenLevelDiff(userText, sourceText, foldDiacritics);
  return tokens.map((tok, idx) => {
    if (tok.status === 'space') return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
    if (tok.status === 'matched') {
      return (
        <span
          key={idx}
          className="bg-red-200/80 dark:bg-red-900/70 rounded px-0.5 font-medium"
        >
          {tok.text}
        </span>
      );
    }
    if (tok.status === 'reordered') {
      return (
        <span
          key={idx}
          className="bg-amber-200/70 dark:bg-amber-900/50 border-b border-dashed border-amber-500 rounded px-0.5"
        >
          {tok.text}
        </span>
      );
    }
    return <span key={idx}>{tok.text}</span>;
  });
}

export const HighlightViewer: React.FC<HighlightViewerProps> = ({
  report,
  uiLang,
  onExcludeSource,
  onInspectMatch,
}) => {
  const [activeFilter, setActiveFilter] = useState<'all' | HighlightCategory>('all');
  const [selectedHighlightId, setSelectedHighlightId] = useState<string | null>(
    report.highlights[0]?.id ?? null
  );

  const visibleHighlights = useMemo(() => {
    const base =
      activeFilter === 'all'
        ? report.highlights
        : report.highlights.filter((h) => h.category === activeFilter);
    // Priority order when spans overlap: exact > semantic > citation > ai > unverified
    const priority: Record<HighlightCategory, number> = {
      exact_match: 5,
      semantic_or_paraphrase: 4,
      citation_issue: 3,
      ai_signal: 2,
      unverified_or_unchecked: 1,
    };
    return [...base].sort((a, b) => a.start - b.start || priority[b.category] - priority[a.category]);
  }, [report.highlights, activeFilter]);

  // Build non-overlapping display segments from rawText
  const segments = useMemo(() => {
    const text = report.rawText;
    const out: Array<{ text: string; highlight?: HighlightAnnotation }> = [];
    let cursor = 0;

    for (const hl of visibleHighlights) {
      if (hl.end <= cursor) continue;
      const segStart = Math.max(cursor, hl.start);
      if (segStart > cursor) {
        out.push({ text: text.slice(cursor, segStart) });
      }
      const segEnd = Math.min(text.length, hl.end);
      if (segEnd > segStart) {
        out.push({ text: text.slice(segStart, segEnd), highlight: hl });
        cursor = segEnd;
      }
    }
    if (cursor < text.length) {
      out.push({ text: text.slice(cursor) });
    }
    return out;
  }, [report.rawText, visibleHighlights]);

  const selectedHighlight =
    report.highlights.find((h) => h.id === selectedHighlightId) ?? visibleHighlights[0] ?? null;

  const linkedMatch = selectedHighlight?.matchId
    ? report.plagiarism.matches.find((m) => m.id === selectedHighlight.matchId)
    : undefined;
  const linkedFinding = selectedHighlight?.findingId
    ? report.citations.integrityFindings.find((f) => f.id === selectedHighlight.findingId)
    : undefined;
  const linkedAiSegment = selectedHighlight?.segmentId
    ? report.aiContent.paragraphSignals.find((p) => p.id === selectedHighlight.segmentId)
    : undefined;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Legend & Interactive Filter Bar */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
              activeFilter === 'all'
                ? 'bg-slate-900 dark:bg-blue-700 text-white font-medium'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {uiLang === 'vi' ? 'Tất cả' : 'All'} ({report.highlights.length})
          </button>
          {(Object.keys(CATEGORY_STYLES) as HighlightCategory[]).map((cat) => {
            const count = report.highlights.filter((h) => h.category === cat).length;
            const meta = CATEGORY_STYLES[cat];
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveFilter(cat)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                  activeFilter === cat
                    ? 'bg-slate-900 dark:bg-blue-700 text-white font-medium'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-xs shrink-0 ${meta.swatch}`} aria-hidden="true" />
                <span>{uiLang === 'vi' ? meta.labelVi : meta.labelEn}</span>
                <span className="tabular-nums opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {uiLang === 'vi'
            ? 'Vùng không tô màu chỉ thể hiện chưa có dấu hiệu trong phạm vi đã kiểm tra, không đồng nghĩa an toàn tuyệt đối.'
            : 'Unhighlighted text reflects no trigger in the checked scope only—not an absolute guarantee of originality.'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Annotated Document Canvas */}
        <div className="lg:col-span-7 p-5 max-h-[540px] overflow-y-auto whitespace-pre-wrap text-sm leading-7 text-slate-800 dark:text-slate-200">
          {segments.map((seg, i) => {
            if (!seg.highlight) {
              return <React.Fragment key={i}>{seg.text}</React.Fragment>;
            }
            const hl = seg.highlight;
            const isSelected = selectedHighlight?.id === hl.id;
            return (
              <button
                key={`${hl.id}_${i}`}
                type="button"
                onClick={() => setSelectedHighlightId(hl.id)}
                className={`inline text-left rounded-xs px-0.5 transition-all cursor-pointer ${CATEGORY_STYLES[hl.category].bg} ${
                  isSelected ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-900' : ''
                }`}
              >
                {seg.text}
              </button>
            );
          })}
        </div>

        {/* Evidence Inspector & Side-by-Side Comparison */}
        <div className="lg:col-span-5 p-5 bg-slate-50/70 dark:bg-slate-950/40 max-h-[540px] overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {uiLang === 'vi' ? 'Kiểm chứng Bằng chứng Chi tiết' : 'Evidence & Side-by-Side Inspector'}
            </h3>
            {selectedHighlight && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {uiLang === 'vi' ? 'Độ tin cậy' : 'Confidence'} {selectedHighlight.confidence}%
              </span>
            )}
          </div>

          {!selectedHighlight ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {uiLang === 'vi'
                ? 'Chọn một đoạn văn được tô màu bên trái để xem bằng chứng, nguồn đối chiếu và giải thích.'
                : 'Click any highlighted passage on the left to inspect matched evidence, source metadata, and rationale.'}
            </p>
          ) : linkedMatch ? (
            <div className="space-y-3.5 text-xs">
              <div>
                <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {linkedMatch.sourceTitle}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {linkedMatch.sourceAuthor} · {linkedMatch.sourceYear} · {linkedMatch.scopeChecked} ·{' '}
                  {localizeCitationStatus(linkedMatch.citationStatus, uiLang)}
                </div>
                {(linkedMatch.sourceDoi || isSafeDisplayUrl(linkedMatch.sourceUrl)) && (
                  <div className="mt-1.5 flex items-center gap-3">
                    {linkedMatch.sourceDoi && (
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        DOI: {linkedMatch.sourceDoi}
                      </span>
                    )}
                    {isSafeDisplayUrl(linkedMatch.sourceUrl) && (
                      <a
                        href={linkedMatch.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {uiLang === 'vi' ? 'Mở nguồn' : 'Open Source'} <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 border-y border-slate-200 dark:border-slate-800 py-2">
                <span>
                  {uiLang === 'vi' ? 'Loại:' : 'Type:'}{' '}
                  <strong>{localizeSimilarityType(linkedMatch.similarityType, uiLang)}</strong>
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {uiLang === 'vi' ? 'Mức trùng:' : 'Match:'} <strong>{linkedMatch.similarityScore}%</strong> (
                  {linkedMatch.matchedWordCount} {uiLang === 'vi' ? 'từ' : 'words'})
                </span>
                <span>·</span>
                <span>
                  {uiLang === 'vi' ? 'Thuật toán:' : 'Algorithms:'} {linkedMatch.algorithmsTriggered.join(', ')}
                </span>
              </div>

              {/* Side-by-side comparison */}
              <div className="grid grid-cols-1 gap-2.5">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {uiLang === 'vi' ? 'Văn bản bản thảo (tô đậm chuỗi LCS trùng khớp)' : 'Submitted Passage (LCS overlapping tokens highlighted)'}
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    {renderDiffTokens(
                      linkedMatch.matchedUserText,
                      linkedMatch.matchedSourceText,
                      Boolean(linkedMatch.diacriticNormalizationTriggered)
                    )}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {uiLang === 'vi' ? 'Đoạn đối chiếu từ nguồn gốc' : 'Matched Source Passage'}
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    {renderDiffTokens(
                      linkedMatch.matchedSourceText,
                      linkedMatch.matchedUserText,
                      Boolean(linkedMatch.diacriticNormalizationTriggered)
                    )}
                  </p>
                </div>
              </div>

              {linkedMatch.alignedConceptPairs && linkedMatch.alignedConceptPairs.length > 0 && (
                <div className="bg-orange-50/70 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 rounded-lg p-2.5 space-y-1">
                  <div className="text-[11px] font-semibold text-orange-900 dark:text-orange-200">
                    {uiLang === 'vi' ? 'Điểm đối ứng song ngữ EN↔VI:' : 'Bilingual EN↔VI Concept Pairs:'}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {linkedMatch.alignedConceptPairs.slice(0, 6).map((cp, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800"
                      >
                        {cp.manuscriptTerm} ↔ {cp.sourceTerm}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {localizeMatchExplanation(linkedMatch, uiLang)}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {onInspectMatch && (
                  <button
                    type="button"
                    onClick={() => onInspectMatch(linkedMatch.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium"
                  >
                    <Scale className="w-3.5 h-3.5" />
                    {uiLang === 'vi' ? 'Mở Đối chiếu Song song Chi tiết' : 'Open Side-by-Side Diff'}
                  </button>
                )}
                {onExcludeSource && (
                  <button
                    type="button"
                    onClick={() => onExcludeSource(linkedMatch.sourceId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    {uiLang === 'vi' ? 'Loại trừ nguồn này' : 'Exclude This Source'}
                  </button>
                )}
              </div>
            </div>
          ) : linkedAiSegment ? (
            <div className="space-y-3 text-xs">
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                {uiLang === 'vi' ? 'Đoạn' : 'Paragraph'} #{linkedAiSegment.index + 1} ·{' '}
                {localizeAiClassification(linkedAiSegment.classification, uiLang)}
              </div>
              <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                {uiLang === 'vi' ? 'Điểm tín hiệu AI:' : 'AI Signal Score:'}{' '}
                {linkedAiSegment.signalScore ?? (uiLang === 'vi' ? 'Chưa kết luận' : 'Inconclusive')}/100 (
                {uiLang === 'vi' ? 'Chưa hiệu chuẩn' : 'Uncalibrated'}) ·{' '}
                {uiLang === 'vi' ? 'Số từ:' : 'Words:'} {linkedAiSegment.wordCount}
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  {uiLang === 'vi' ? 'Các yếu tố văn phong cấu thành' : 'Contributing Stylometric Factors'}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                  {linkedAiSegment.contributingFactors.map((f, idx) => (
                    <li key={idx}>{f}</li>
                  ))}
                </ul>
              </div>
              {linkedAiSegment.falsePositiveAdjustments.length > 0 && (
                <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                    {uiLang === 'vi' ? 'Cơ chế chống dương tính giả đã áp dụng' : 'False Positive Safeguards Applied'}
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-500 dark:text-slate-400">
                    {linkedAiSegment.falsePositiveAdjustments.map((m, idx) => (
                      <li key={idx}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : linkedFinding ? (
            <div className="space-y-3 text-xs">
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{linkedFinding.title}</div>
              <div className="text-slate-500 dark:text-slate-400">
                {uiLang === 'vi' ? 'Nhóm:' : 'Category:'} {linkedFinding.category.replace(/_/g, ' ')} ·{' '}
                {uiLang === 'vi' ? 'Mức độ:' : 'Severity:'} {linkedFinding.severity.toUpperCase()}
              </div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{linkedFinding.description}</p>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  {uiLang === 'vi' ? 'Khuyến nghị xử lý' : 'Recommended Action'}
                </div>
                <p className="text-slate-600 dark:text-slate-300">{linkedFinding.recommendation}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-sm">{selectedHighlight.label}</div>
              <p className="text-slate-600 dark:text-slate-300">{selectedHighlight.summary}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
