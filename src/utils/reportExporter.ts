import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import { FullScanReport } from '../types/integrity';
import { escapeHtml } from '../engine/security';
import { UiLang } from './i18n';
import {
  buildLocalizedConclusion,
  localizeAiClassification,
  localizeCitationStatus,
  localizeLimitationText,
  localizeMatchExplanation,
  localizePlagiarismDisclaimer,
  localizeProviderStatus,
  localizeRefStatus,
  localizeReviewerVerdict,
  localizeSimilarityType,
  REPORT_LABELS,
} from './reportLocalization';

export type ReportDetailLevel = 'summary' | 'forensic';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeSlug(title: string): string {
  return (title || 'academic-report')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

// 1. JSON Export (All 15 mandatory fields + localized executive summary & reviewer annotations preserved cleanly)
export function exportReportJson(report: FullScanReport, detail: ReportDetailLevel, uiLang: UiLang = 'en') {
  const localizedConclusion = buildLocalizedConclusion(report, uiLang);
  const localizedLimitations = report.overallLimitations.map((l) => localizeLimitationText(l, uiLang));

  const payload =
    detail === 'forensic'
      ? {
          reportLanguage: uiLang,
          localizedSummary: {
            aiClassification: localizeAiClassification(report.aiContent.classification, uiLang),
            conclusion: localizedConclusion,
            limitations: localizedLimitations,
          },
          ...report,
        }
      : {
          reportLanguage: uiLang,
          scanId: report.scanId,
          systemVersion: report.systemVersion,
          timestamp: report.timestamp,
          scanMode: report.scanMode,
          documentType: report.documentType,
          documentSummary: {
            title: report.document.title,
            language: report.document.language,
            wordCount: report.document.wordCount,
            eligibleWordCount: report.document.eligibleWordCount,
            coveragePercent: report.documentCoveragePercent,
          },
          similarity: {
            overall: report.plagiarism.overallSimilarityScore,
            adjusted: report.plagiarism.adjustedSimilarityScore,
            exact: report.plagiarism.exactMatchScore,
            paraphrased: report.plagiarism.paraphrasedSimilarityScore,
            semantic: report.plagiarism.semanticSimilarityScore,
            crossLanguage: report.plagiarism.crossLanguageSimilarityScore,
          },
          aiSignal: {
            classification: localizeAiClassification(report.aiContent.classification, uiLang),
            aiSignalScore: report.aiContent.aiSignalScore,
            isCalibratedProbability: report.aiContent.isCalibratedProbability,
            confidence: report.aiContent.confidence,
          },
          citationsSummary: {
            detectedStyle: report.citations.detectedStyle,
            totalReferences: report.citations.totalReferences,
            verifiedCount: report.citations.verifiedCount,
            mismatchCount: report.citations.mismatchCount,
            retractedCount: report.citations.retractedCount,
            unverifiedCount: report.citations.unverifiedCount,
          },
          reviewerAuditDecisions: report.plagiarism.matches
            .filter((m) => (m.reviewerVerdict && m.reviewerVerdict !== 'pending') || m.reviewerNote)
            .map((m) => ({
              matchId: m.id,
              sourceTitle: m.sourceTitle,
              verdict: localizeReviewerVerdict(m.reviewerVerdict, uiLang),
              note: m.reviewerNote || '',
            })),
          limitations: localizedLimitations,
          conclusion: localizedConclusion,
        };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}-${uiLang}.json`);
}

// 2. CSV Export (UTF-8 BOM so Microsoft Excel & Google Sheets open Vietnamese diacritics flawlessly)
export function exportReportCsv(report: FullScanReport, detail: ReportDetailLevel, uiLang: UiLang = 'en') {
  const isVi = uiLang === 'vi';
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows: string[] = [
    (isVi
      ? ['Mục', 'Mã mục', 'Phân loại / Trạng thái', 'Điểm / Độ tin cậy', 'Nguồn / Vị trí', 'Chi tiết & Bằng chứng']
      : ['Section', 'Item ID', 'Category / Status', 'Score / Confidence', 'Source / Location', 'Detail / Evidence']
    )
      .map(esc)
      .join(','),
    [
      isVi ? '1. Siêu dữ liệu' : '1. Metadata',
      report.scanId,
      report.scanMode,
      `${report.documentCoveragePercent}% ${isVi ? 'bao phủ' : 'coverage'}`,
      report.timestamp,
      `${report.document.title} (${report.systemVersion})`,
    ]
      .map(esc)
      .join(','),
    [
      isVi ? '6. Tương đồng' : '6. Similarity',
      'overall',
      isVi ? 'Tổng thể / Hiệu chỉnh' : 'Overall vs Adjusted',
      `${report.plagiarism.overallSimilarityScore}% / ${report.plagiarism.adjustedSimilarityScore}%`,
      `${report.sourcesSuccessfullyChecked} ${isVi ? 'nguồn dữ liệu' : 'source providers'}`,
      localizePlagiarismDisclaimer(uiLang, report.plagiarism.disclaimer),
    ]
      .map(esc)
      .join(','),
    [
      isVi ? '7. Tín hiệu AI' : '7. AI Signal',
      'document',
      localizeAiClassification(report.aiContent.classification, uiLang),
      `${report.aiContent.aiSignalScore ?? 'N/A'} (${isVi ? 'Tin cậy' : 'conf'} ${report.aiContent.confidence}%)`,
      `${isVi ? 'Số từ' : 'Words'}: ${report.aiContent.analyzedWordCount}`,
      isVi ? 'Chỉ số văn phong chưa hiệu chuẩn xác suất' : 'Uncalibrated stylometric signal score',
    ]
      .map(esc)
      .join(','),
  ];

  for (const m of report.plagiarism.matches) {
    const verdictInfo =
      m.reviewerVerdict && m.reviewerVerdict !== 'pending'
        ? ` | ${isVi ? 'Hội đồng' : 'Reviewer'}: ${localizeReviewerVerdict(m.reviewerVerdict, uiLang)}${m.reviewerNote ? ` (${m.reviewerNote})` : ''}`
        : m.reviewerNote
        ? ` | ${isVi ? 'Ghi chú' : 'Note'}: ${m.reviewerNote}`
        : '';
    rows.push(
      [
        isVi ? '10. Bằng chứng tương đồng' : '10. Plagiarism Evidence',
        m.id,
        `${localizeSimilarityType(m.similarityType, uiLang)}${m.isExcluded ? (isVi ? ' (Đã loại trừ)' : ' (Excluded)') : ''}`,
        `${m.similarityScore}% (${isVi ? 'Tin cậy' : 'conf'} ${m.confidence}%)`,
        `${m.sourceTitle} [${m.scopeChecked}] ${m.sourceDoi || m.sourceUrl || ''}`.trim(),
        `${localizeMatchExplanation(m, uiLang)}${verdictInfo} | ${isVi ? 'Đoạn trích' : 'Excerpt'}: ${m.matchedUserText.slice(0, 140)}`,
      ]
        .map(esc)
        .join(',')
    );
  }

  for (const r of report.citations.references) {
    rows.push(
      [
        isVi ? '12. Kiểm định tài liệu tham khảo' : '12. Reference Validation',
        r.referenceId,
        localizeRefStatus(r.status, uiLang),
        isVi ? `Trích dẫn ${r.citedCount} lần` : `Cited ${r.citedCount}x`,
        r.parsedDoi || r.verifiedByProvider || (isVi ? 'Phân tích cục bộ' : 'Local parse'),
        `${r.explanation} | ${r.rawText.slice(0, 140)}`,
      ]
        .map(esc)
        .join(',')
    );
  }

  if (detail === 'forensic') {
    for (const p of report.aiContent.paragraphSignals) {
      rows.push(
        [
          isVi ? '8. Phân tích AI theo đoạn' : '8. Paragraph AI Analysis',
          p.id,
          localizeAiClassification(p.classification, uiLang),
          `${p.signalScore ?? 'N/A'} (${isVi ? 'Tin cậy' : 'conf'} ${p.confidence}%)`,
          `${isVi ? 'Đoạn' : 'Paragraph'} #${p.index + 1} (${p.wordCount} ${isVi ? 'từ' : 'words'})`,
          p.contributingFactors.join('; '),
        ]
          .map(esc)
          .join(',')
      );
    }
    for (const f of report.citations.integrityFindings) {
      rows.push(
        [
          isVi ? '13. Vấn đề liêm chính' : '13. Integrity Review Item',
          f.id,
          `${f.category} (${f.severity})`,
          '-',
          f.title,
          `${f.description} | ${isVi ? 'Khuyến nghị' : 'Action'}: ${f.recommendation}`,
        ]
          .map(esc)
          .join(',')
      );
    }
  }

  rows.push(
    [
      isVi ? '15. Kết luận có bằng chứng' : '15. Conclusion',
      'summary',
      isVi ? 'Dựa trên bằng chứng' : 'Evidence-Backed',
      `${report.unverifiedFindingsCount} ${isVi ? 'chưa xác minh' : 'unverified'}`,
      report.systemVersion,
      buildLocalizedConclusion(report, uiLang),
    ]
      .map(esc)
      .join(',')
  );

  const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}-${uiLang}.csv`);
}

// 3. HTML Export (Standalone XSS-escaped UTF-8 printable academic report in full EN or VI with EN-VI concept pairs & reviewer verdicts)
export function exportReportHtml(report: FullScanReport, detail: ReportDetailLevel, uiLang: UiLang = 'en') {
  const isVi = uiLang === 'vi';
  const lbl = REPORT_LABELS[uiLang];
  const conclusion = buildLocalizedConclusion(report, uiLang);
  const limitations = report.overallLimitations.map((l) => localizeLimitationText(l, uiLang));

  const html = `<!doctype html>
<html lang="${uiLang}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.document.title)} — ${escapeHtml(lbl.reportTitle)}</title>
<style>
  body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #0f172a; max-width: 980px; margin: 32px auto; padding: 0 24px; line-height: 1.65; }
  h1, h2, h3 { color: #0f172a; }
  .meta { color: #475569; font-size: 13px; border-bottom: 1px solid #cbd5e1; padding-bottom: 16px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
  .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #f8fafc; }
  .num { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
  th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
  .note { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; font-size: 13px; }
  .pair { display: inline-block; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 4px; padding: 2px 6px; margin: 2px 4px 2px 0; font-size: 12px; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <h1>${escapeHtml(report.document.title)}</h1>
  <div class="meta">
    <strong>${isVi ? '1. Mã kiểm định' : '1. Scan ID'}:</strong> ${escapeHtml(report.scanId)} &middot;
    <strong>${isVi ? '2. Thời điểm' : '2. Timestamp'}:</strong> ${escapeHtml(report.timestamp)} &middot;
    <strong>${isVi ? '3. Phiên bản' : '3. System Version'}:</strong> ${escapeHtml(report.systemVersion)} &middot;
    <strong>${isVi ? '4. Chế độ' : '4. Mode'}:</strong> ${escapeHtml(report.scanMode.toUpperCase())} (${escapeHtml(detail === 'forensic' ? lbl.forensic : lbl.summary)}) &middot;
    ${isVi ? 'Ngôn ngữ' : 'Language'}: ${escapeHtml(report.document.language.toUpperCase())} &middot; ${isVi ? 'Số từ' : 'Words'}: ${report.document.wordCount} &middot; ${lbl.coverage}: ${report.documentCoveragePercent}%
  </div>

  <h2>${isVi ? '5. Phạm vi Nguồn Dữ liệu đã Tra cứu' : '5. Scope of Consulted Sources'}</h2>
  <table>
    <thead><tr><th>${isVi ? 'Nguồn dữ liệu' : 'Provider'}</th><th>${isVi ? 'Trạng thái' : 'Status'}</th><th>${isVi ? 'Số kết quả' : 'Items Retrieved'}</th><th>${isVi ? 'Phạm vi' : 'Scope'}</th></tr></thead>
    <tbody>
      ${report.plagiarism.sourcesConsulted
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.provider)}</td><td>${escapeHtml(localizeProviderStatus(s.status, uiLang))}</td><td>${s.resultsRetrieved}</td><td>${escapeHtml(s.scope)}${s.note ? `<br/><em>${escapeHtml(s.note)}</em>` : ''}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>${isVi ? '6. Chỉ số Tương đồng & 7. Phân tích Tín hiệu AI' : '6. Similarity Metrics & 7. AI Signal Analysis'}</h2>
  <div class="grid">
    <div class="card"><div>${escapeHtml(lbl.overallSimilarity)}</div><div class="num">${report.plagiarism.overallSimilarityScore}%</div></div>
    <div class="card"><div>${escapeHtml(lbl.adjustedSimilarity)}</div><div class="num">${report.plagiarism.adjustedSimilarityScore}%</div></div>
    <div class="card"><div>${escapeHtml(lbl.aiSignalScore)}</div><div class="num">${report.aiContent.aiSignalScore ?? (isVi ? 'Chưa kết luận' : 'Inconclusive')}</div><div>${escapeHtml(localizeAiClassification(report.aiContent.classification, uiLang))}</div></div>
    <div class="card"><div>${isVi ? 'Độ tin cậy AI' : 'AI Confidence'}</div><div class="num">${report.aiContent.confidence}%</div><div>${escapeHtml(lbl.uncalibratedNotProb)}</div></div>
  </div>

  <h2>${isVi ? '8. Phân tích Văn phong theo Đoạn văn' : '8. Paragraph-Level Analysis'}</h2>
  <table>
    <thead><tr><th>${lbl.paragraphHeaders[0]}</th><th>${lbl.paragraphHeaders[1]}</th><th>${lbl.paragraphHeaders[2]}</th><th>${lbl.paragraphHeaders[3]}</th><th>${lbl.paragraphHeaders[4]}</th></tr></thead>
    <tbody>
      ${report.aiContent.paragraphSignals
        .slice(0, detail === 'forensic' ? 100 : 10)
        .map(
          (p) =>
            `<tr><td>#${p.index + 1}</td><td>${p.wordCount}</td><td>${escapeHtml(localizeAiClassification(p.classification, uiLang))}</td><td>${p.signalScore ?? 'N/A'}</td><td>${escapeHtml(p.contributingFactors.join(' '))}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>${isVi ? '9 & 10. Nguồn Đối chiếu & Bằng chứng Tương đồng Song song' : '9 & 10. Matched Sources & Side-by-Side Evidence'} (${report.plagiarism.matches.length})</h2>
  ${
    report.plagiarism.matches.length === 0
      ? `<p>${escapeHtml(lbl.noMatches)}</p>`
      : `<table><thead><tr><th>${isVi ? 'Loại trùng khớp' : 'Type'}</th><th>${isVi ? 'Mức độ' : 'Score'}</th><th>${isVi ? 'Trích dẫn & Hội đồng' : 'Citation & Reviewer'}</th><th>${isVi ? 'Nguồn đối chiếu' : 'Source & Scope'}</th><th>${isVi ? 'Đối chiếu Bản thảo ↔ Nguồn' : 'Manuscript ↔ Source Comparison'}</th></tr></thead><tbody>${report.plagiarism.matches
          .map((m) => {
            const pairsHtml =
              m.alignedConceptPairs && m.alignedConceptPairs.length > 0
                ? `<div style="margin-top:6px;">${m.alignedConceptPairs
                    .map((cp) => `<span class="pair">${escapeHtml(cp.manuscriptTerm)} ↔ ${escapeHtml(cp.sourceTerm)}</span>`)
                    .join('')}</div>`
                : '';
            const verdictHtml =
              (m.reviewerVerdict && m.reviewerVerdict !== 'pending') || m.reviewerNote
                ? `<br/><strong>${isVi ? 'Hội đồng' : 'Committee'}:</strong> ${escapeHtml(localizeReviewerVerdict(m.reviewerVerdict, uiLang))}${m.reviewerNote ? ` — ${escapeHtml(m.reviewerNote)}` : ''}`
                : '';
            return `<tr><td>${escapeHtml(localizeSimilarityType(m.similarityType, uiLang))}${m.isExcluded ? (isVi ? ' (Đã loại trừ)' : ' (Excluded)') : ''}</td><td>${m.similarityScore}%<br/><small>${lbl.confidence}: ${m.confidence}%</small></td><td>${escapeHtml(localizeCitationStatus(m.citationStatus, uiLang))}${verdictHtml}</td><td>${escapeHtml(m.sourceTitle)} (${escapeHtml(m.sourceAuthor)}, ${escapeHtml(m.sourceYear)})<br/><em>${escapeHtml(m.scopeChecked)}</em></td><td><strong>${isVi ? 'Bản thảo' : 'Doc'}:</strong> ${escapeHtml(m.matchedUserText)}<br/><strong>${isVi ? 'Nguồn' : 'Src'}:</strong> ${escapeHtml(m.matchedSourceText)}<br/><em>${escapeHtml(localizeMatchExplanation(m, uiLang))}</em>${pairsHtml}</td></tr>`;
          })
          .join('')}</tbody></table>`
  }

  <h2>${isVi ? '11 & 12. Kiểm định Trích dẫn & Tài liệu tham khảo' : '11 & 12. Citation & Reference Validation'} (${escapeHtml(report.citations.detectedStyle)})</h2>
  <p>${isVi ? 'Trích dẫn trong bài' : 'Inline Citations'}: ${report.citations.totalInTextCitations} &middot; ${isVi ? 'Tài liệu tham khảo' : 'References'}: ${report.citations.totalReferences} &middot; ${isVi ? 'Đã xác minh' : 'Verified'}: ${report.citations.verifiedCount} &middot; ${isVi ? 'Sai lệch' : 'Mismatch'}: ${report.citations.mismatchCount} &middot; ${isVi ? 'Rút bài' : 'Retracted'}: ${report.citations.retractedCount} &middot; ${isVi ? 'Chưa xác minh' : 'Unverified'}: ${report.citations.unverifiedCount} &middot; ${isVi ? 'Không truy cập được' : 'Inaccessible'}: ${report.citations.inaccessibleCount}</p>
  ${
    report.citations.references.length > 0
      ? `<table><thead><tr><th>#</th><th>${isVi ? 'Trạng thái' : 'Status'}</th><th>${isVi ? 'Số lần trích' : 'Cited'}</th><th>${isVi ? 'Tài liệu tham khảo & Giải thích' : 'Reference & Explanation'}</th></tr></thead><tbody>${report.citations.references
          .map(
            (r, i) =>
              `<tr><td>${i + 1}</td><td>${escapeHtml(localizeRefStatus(r.status, uiLang))}</td><td>${r.citedCount}x</td><td>${escapeHtml(r.rawText)}<br/><em>${escapeHtml(r.explanation)}</em></td></tr>`
          )
          .join('')}</tbody></table>`
      : `<p>${escapeHtml(lbl.noRefSection)}</p>`
  }

  <h2>${isVi ? '13. Các mục Liêm chính Học thuật cần Hội đồng Xem xét' : '13. Academic Integrity Items for Review'} (${report.citations.integrityFindings.length})</h2>
  <ul>
    ${report.citations.integrityFindings
      .map(
        (f) =>
          `<li><strong>[${escapeHtml(f.severity.toUpperCase())}] ${escapeHtml(f.title)}:</strong> ${escapeHtml(f.description)} <em>${escapeHtml(lbl.action)}: ${escapeHtml(f.recommendation)}</em></li>`
      )
      .join('')}
  </ul>

  <h2>${isVi ? '14. Độ tin cậy & Giới hạn Phương pháp' : '14. Confidence & Methodological Limitations'}</h2>
  <div class="note"><ul>${limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul></div>

  <h2>${isVi ? '15. Kết luận dựa trên Bằng chứng' : '15. Evidence-Backed Conclusion'}</h2>
  <p>${escapeHtml(conclusion)}</p>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}-${uiLang}.html`);
}

// 4. DOCX Export (Real OOXML Word Document with native UTF-8 Vietnamese diacritics)
export async function exportReportDocx(report: FullScanReport, detail: ReportDetailLevel, uiLang: UiLang = 'en') {
  const isVi = uiLang === 'vi';
  const lbl = REPORT_LABELS[uiLang];
  const conclusion = buildLocalizedConclusion(report, uiLang);
  const limitations = report.overallLimitations.map((l) => localizeLimitationText(l, uiLang));

  const children: Paragraph[] = [
    new Paragraph({
      text: `${lbl.reportTitle}: ${report.document.title}`,
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: isVi
            ? `1. Mã kiểm định: ${report.scanId} | 2. Thời điểm: ${report.timestamp} | 3. Hệ thống: ${report.systemVersion}`
            : `1. Scan ID: ${report.scanId} | 2. Timestamp: ${report.timestamp} | 3. System: ${report.systemVersion}`,
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      text: isVi
        ? `4. Chế độ kiểm định: ${report.scanMode.toUpperCase()} (${detail === 'forensic' ? lbl.forensic : lbl.summary}) | Ngôn ngữ: ${report.document.language.toUpperCase()} | Số từ: ${report.document.wordCount} | Độ bao phủ: ${report.documentCoveragePercent}%`
        : `4. Method & Mode: ${report.scanMode.toUpperCase()} (${detail.toUpperCase()}) | Language: ${report.document.language.toUpperCase()} | Words: ${report.document.wordCount} | Coverage: ${report.documentCoveragePercent}%`,
    }),
    new Paragraph({
      text: isVi ? '5. Phạm vi Nguồn Dữ liệu đã Tra cứu' : '5. Scope of Consulted Data Sources',
      heading: HeadingLevel.HEADING_2,
    }),
    ...report.plagiarism.sourcesConsulted.map(
      (s) =>
        new Paragraph({
          text: `• ${s.provider}: ${localizeProviderStatus(s.status, uiLang)} (${s.resultsRetrieved} — ${s.scope})`,
        })
    ),
    new Paragraph({
      text: isVi ? '6. Chỉ số Tương đồng' : '6. Similarity Metrics',
      heading: HeadingLevel.HEADING_2,
    }),
    new Paragraph({
      text: `${lbl.overallSimilarity}: ${report.plagiarism.overallSimilarityScore}% | ${lbl.adjustedSimilarity}: ${report.plagiarism.adjustedSimilarityScore}% | ${lbl.exactMatch}: ${report.plagiarism.exactMatchScore}% | ${lbl.paraphrased}: ${report.plagiarism.paraphrasedSimilarityScore}% | ${lbl.semantic}: ${report.plagiarism.semanticSimilarityScore}% | ${lbl.crossLanguage}: ${report.plagiarism.crossLanguageSimilarityScore}%`,
    }),
    new Paragraph({
      text: isVi ? '7. Phân tích Tín hiệu AI (Chưa hiệu chuẩn xác suất)' : '7. AI Signal Analysis (Uncalibrated Stylometric Signal)',
      heading: HeadingLevel.HEADING_2,
    }),
    new Paragraph({
      text: `${isVi ? 'Phân loại' : 'Classification'}: ${localizeAiClassification(report.aiContent.classification, uiLang)} | ${lbl.aiSignalScore}: ${report.aiContent.aiSignalScore ?? (isVi ? 'Chưa kết luận' : 'Inconclusive')}/100 | ${lbl.confidence}: ${report.aiContent.confidence}% | Burstiness CV: ${report.aiContent.stylometrics.burstinessIndex} | MATTR: ${report.aiContent.stylometrics.mattr}`,
    }),
    new Paragraph({
      text: isVi ? '8. Phân tích chi tiết theo Đoạn văn' : '8. Paragraph-Level Breakdown',
      heading: HeadingLevel.HEADING_2,
    }),
    ...report.aiContent.paragraphSignals.slice(0, detail === 'forensic' ? 80 : 8).map(
      (p) =>
        new Paragraph({
          text: `${isVi ? 'Đoạn' : 'Paragraph'} #${p.index + 1} (${p.wordCount} ${lbl.words}): ${localizeAiClassification(p.classification, uiLang)}, ${isVi ? 'Tín hiệu' : 'Signal'} ${p.signalScore ?? 'N/A'} — ${p.contributingFactors.join(' ')}`,
        })
    ),
    new Paragraph({
      text: isVi ? '9 & 10. Nguồn Đối chiếu & Bằng chứng Trùng khớp' : '9 & 10. Matched Sources & Evidence',
      heading: HeadingLevel.HEADING_2,
    }),
    ...(report.plagiarism.matches.length === 0
      ? [new Paragraph({ text: lbl.noMatches })]
      : report.plagiarism.matches.map((m) => {
          const verdictTag =
            m.reviewerVerdict && m.reviewerVerdict !== 'pending'
              ? ` | ${isVi ? 'Hội đồng' : 'Committee'}: ${localizeReviewerVerdict(m.reviewerVerdict, uiLang)}${m.reviewerNote ? ` (${m.reviewerNote})` : ''}`
              : '';
          return new Paragraph({
            text: `[${localizeSimilarityType(m.similarityType, uiLang)} ${m.similarityScore}%${m.isExcluded ? (isVi ? ' - ĐÃ LOẠI TRỪ' : ' - EXCLUDED') : ''}] ${m.sourceTitle} (${m.sourceAuthor}, ${m.sourceYear}, ${m.scopeChecked}) — ${localizeMatchExplanation(m, uiLang)}${verdictTag}`,
          });
        })),
    new Paragraph({
      text: `${isVi ? '11 & 12. Kiểm định Trích dẫn & Tài liệu tham khảo' : '11 & 12. Citation & Reference Audit'} (${report.citations.detectedStyle})`,
      heading: HeadingLevel.HEADING_2,
    }),
    new Paragraph({
      text: isVi
        ? `Trích dẫn trong bài: ${report.citations.totalInTextCitations} | Tài liệu tham khảo: ${report.citations.totalReferences} | Đã xác minh: ${report.citations.verifiedCount} | Sai lệch: ${report.citations.mismatchCount} | Đã rút bài: ${report.citations.retractedCount} | Chưa xác minh: ${report.citations.unverifiedCount}`
        : `Total In-Text Citations: ${report.citations.totalInTextCitations} | References: ${report.citations.totalReferences} | Verified: ${report.citations.verifiedCount} | Mismatch: ${report.citations.mismatchCount} | Retracted: ${report.citations.retractedCount} | Unverified: ${report.citations.unverifiedCount}`,
    }),
    ...report.citations.references.map(
      (r, idx) =>
        new Paragraph({
          text: `${idx + 1}. [${localizeRefStatus(r.status, uiLang)}] (${lbl.citedTimes(r.citedCount)}) ${r.rawText} — ${r.explanation}`,
        })
    ),
    new Paragraph({
      text: isVi ? '13. Các mục Liêm chính Học thuật cần Xem xét' : '13. Integrity Findings for Review',
      heading: HeadingLevel.HEADING_2,
    }),
    ...report.citations.integrityFindings.map(
      (f) => new Paragraph({ text: `[${f.severity.toUpperCase()}] ${f.title}: ${f.description} (${f.recommendation})` })
    ),
    new Paragraph({
      text: isVi ? '14. Độ tin cậy & Giới hạn Phương pháp' : '14. Confidence & Limitations',
      heading: HeadingLevel.HEADING_2,
    }),
    ...limitations.map((l) => new Paragraph({ text: `• ${l}` })),
    new Paragraph({
      text: isVi ? '15. Kết luận dựa trên Bằng chứng' : '15. Evidence-Backed Conclusion',
      heading: HeadingLevel.HEADING_2,
    }),
    new Paragraph({ text: conclusion }),
  ];

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}-${uiLang}.docx`);
}

// 5. PDF Export (Real multi-page PDF via `jspdf`; standard Helvetica uses clean Latin-1 fallback so glyphs never garble; use DOCX/HTML for full Vietnamese diacritics)
function toPdfSafeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

export function exportReportPdf(report: FullScanReport, detail: ReportDetailLevel, uiLang: UiLang = 'en') {
  const isVi = uiLang === 'vi';
  const lbl = REPORT_LABELS[uiLang];
  const conclusion = buildLocalizedConclusion(report, uiLang);
  const limitations = report.overallLimitations.map((l) => localizeLimitationText(l, uiLang));

  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  const maxWidth = 507;
  let y = 52;

  const ensureSpace = (needed = 24) => {
    if (y + needed > 790) {
      pdf.addPage();
      y = 52;
    }
  };

  const addHeading = (title: string) => {
    ensureSpace(32);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(toPdfSafeText(title), margin, y);
    y += 16;
  };

  const addBody = (text: string) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(51, 65, 85);
    const lines = pdf.splitTextToSize(toPdfSafeText(text), maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      pdf.text(line, margin, y);
      y += 13;
    }
    y += 4;
  };

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(15, 23, 42);
  pdf.text(
    toPdfSafeText(`${lbl.reportTitle} — ${detail === 'forensic' ? lbl.forensic : lbl.summary}`),
    margin,
    y
  );
  y += 22;

  addBody(
    `1. ${isVi ? 'Tai lieu' : 'Document'}: ${report.document.title}\n2. ${isVi ? 'Thoi diem' : 'Date/Time'}: ${report.timestamp} | 3. ${isVi ? 'Phien ban' : 'Version'}: ${report.systemVersion} | 4. ${isVi ? 'Che do' : 'Mode'}: ${report.scanMode.toUpperCase()} | ${isVi ? 'Ngon ngu' : 'Language'}: ${report.document.language.toUpperCase()} | ${isVi ? 'So tu' : 'Words'}: ${report.document.wordCount} | ${lbl.coverage}: ${report.documentCoveragePercent}%`
  );

  addHeading(isVi ? '5. Pham vi Nguon Du lieu da Tra cuu' : '5. Consulted Sources & Scope');
  addBody(
    report.plagiarism.sourcesConsulted
      .map((s) => `- ${s.provider}: ${localizeProviderStatus(s.status, uiLang)} (${s.resultsRetrieved}; ${s.scope})`)
      .join('\n')
  );

  addHeading(isVi ? '6. Tuong dong & 7. Tin hieu AI' : '6. Similarity & 7. AI Signal Summary');
  addBody(
    `${lbl.overallSimilarity}: ${report.plagiarism.overallSimilarityScore}% | ${lbl.adjustedSimilarity}: ${report.plagiarism.adjustedSimilarityScore}% | ${lbl.exactMatch}: ${report.plagiarism.exactMatchScore}% | ${lbl.paraphrased}: ${report.plagiarism.paraphrasedSimilarityScore}% | ${lbl.semantic}: ${report.plagiarism.semanticSimilarityScore}% | ${lbl.crossLanguage}: ${report.plagiarism.crossLanguageSimilarityScore}%\n` +
      `${lbl.aiSignalScore}: ${localizeAiClassification(report.aiContent.classification, uiLang)} | ${report.aiContent.aiSignalScore ?? 'N/A'}/100 | ${lbl.confidence}: ${report.aiContent.confidence}%`
  );

  addHeading(isVi ? '8. Phan tich theo Doan van' : '8. Segment & Paragraph Analysis');
  addBody(
    report.aiContent.paragraphSignals
      .slice(0, detail === 'forensic' ? 40 : 6)
      .map(
        (p) =>
          `P#${p.index + 1} (${p.wordCount}w): ${localizeAiClassification(p.classification, uiLang)}, ${p.signalScore ?? 'N/A'} — ${p.contributingFactors[0] || ''}`
      )
      .join('\n') || (isVi ? 'Khong co doan nao duoc cham diem.' : 'No paragraphs scored.')
  );

  addHeading(`${isVi ? '9 & 10. Bang chung Tuong dong' : '9 & 10. Plagiarism Evidence'} (${report.plagiarism.matches.length})`);
  addBody(
    report.plagiarism.matches.length === 0
      ? lbl.noMatches
      : report.plagiarism.matches
          .slice(0, detail === 'forensic' ? 50 : 8)
          .map(
            (m) =>
              `- [${localizeSimilarityType(m.similarityType, uiLang)} ${m.similarityScore}%${m.isExcluded ? ' EXCLUDED' : ''}] ${m.sourceTitle} (${m.scopeChecked}) — ${localizeMatchExplanation(m, uiLang)}`
          )
          .join('\n')
  );

  addHeading(`${isVi ? '11 & 12. Kiem dinh Trich dan' : '11 & 12. Citation & Reference Audit'} (${report.citations.detectedStyle})`);
  addBody(
    `${isVi ? 'Trich dan' : 'In-text'}: ${report.citations.totalInTextCitations} | ${isVi ? 'TLTK' : 'Refs'}: ${report.citations.totalReferences} | ${isVi ? 'Xac minh' : 'Verified'}: ${report.citations.verifiedCount} | ${isVi ? 'Sai lech' : 'Mismatch'}: ${report.citations.mismatchCount} | ${isVi ? 'Rut bai' : 'Retracted'}: ${report.citations.retractedCount}\n` +
      report.citations.references
        .slice(0, detail === 'forensic' ? 40 : 8)
        .map((r, i) => `${i + 1}. [${localizeRefStatus(r.status, uiLang)}] (${r.citedCount}x): ${r.rawText.slice(0, 110)}`)
        .join('\n')
  );

  addHeading(`${isVi ? '13. Van de Liem chinh can Xem xet' : '13. Integrity Review Items'} (${report.citations.integrityFindings.length})`);
  addBody(
    report.citations.integrityFindings
      .slice(0, detail === 'forensic' ? 40 : 8)
      .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.description}`)
      .join('\n') || lbl.noIntegrityIssues
  );

  addHeading(isVi ? '14. Do tin cay & Gioi han Phuong phap' : '14. Confidence & Methodological Limitations');
  addBody(limitations.map((l) => `- ${l}`).join('\n'));

  addHeading(isVi ? '15. Ket luan dua tren Bang chung' : '15. Evidence-Backed Conclusion');
  addBody(conclusion);

  pdf.save(`${safeSlug(report.document.title)}-${detail}-${uiLang}.pdf`);
}
