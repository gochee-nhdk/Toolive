import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import { FullScanReport } from '../types/integrity';
import { escapeHtml } from '../engine/security';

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
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

// 1. JSON Export (All 15 mandatory fields preserved cleanly)
export function exportReportJson(report: FullScanReport, detail: ReportDetailLevel) {
  const payload =
    detail === 'forensic'
      ? report
      : {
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
            classification: report.aiContent.classification,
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
          limitations: report.overallLimitations,
          conclusion: report.evidenceBackedConclusion,
        };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}.json`);
}

// 2. CSV Export (Structured audit ledger of matches, AI segments, references, and findings)
export function exportReportCsv(report: FullScanReport, detail: ReportDetailLevel) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows: string[] = [
    ['Section', 'Item ID', 'Category / Status', 'Score / Confidence', 'Source / Location', 'Detail / Evidence'].map(esc).join(','),
    ['1. Metadata', report.scanId, report.scanMode, `${report.documentCoveragePercent}% coverage`, report.timestamp, `${report.document.title} (${report.systemVersion})`].map(esc).join(','),
    ['6. Similarity', 'overall', 'Overall vs Adjusted', `${report.plagiarism.overallSimilarityScore}% / ${report.plagiarism.adjustedSimilarityScore}%`, `${report.sourcesSuccessfullyChecked} source providers`, report.plagiarism.disclaimer].map(esc).join(','),
    ['7. AI Signal', 'document', report.aiContent.classification, `${report.aiContent.aiSignalScore ?? 'N/A'} (conf ${report.aiContent.confidence}%)`, `Words: ${report.aiContent.analyzedWordCount}`, 'Uncalibrated stylometric signal score'].map(esc).join(','),
  ];

  for (const m of report.plagiarism.matches) {
    rows.push(
      [
        '10. Plagiarism Evidence',
        m.id,
        `${m.similarityType}${m.isExcluded ? ' (Excluded)' : ''}`,
        `${m.similarityScore}% (conf ${m.confidence}%)`,
        `${m.sourceTitle} [${m.scopeChecked}] ${m.sourceDoi || m.sourceUrl || ''}`.trim(),
        `${m.explanation} | Excerpt: ${m.matchedUserText.slice(0, 140)}`,
      ]
        .map(esc)
        .join(',')
    );
  }

  for (const r of report.citations.references) {
    rows.push(
      [
        '12. Reference Validation',
        r.referenceId,
        r.status,
        `Cited ${r.citedCount}x`,
        r.parsedDoi || r.verifiedByProvider || 'Local parse',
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
          '8. Paragraph AI Analysis',
          p.id,
          p.classification,
          `${p.signalScore ?? 'N/A'} (conf ${p.confidence}%)`,
          `Paragraph #${p.index + 1} (${p.wordCount} words)`,
          p.contributingFactors.join('; '),
        ]
          .map(esc)
          .join(',')
      );
    }
    for (const f of report.citations.integrityFindings) {
      rows.push(
        [
          '13. Integrity Review Item',
          f.id,
          `${f.category} (${f.severity})`,
          '-',
          f.title,
          `${f.description} | Action: ${f.recommendation}`,
        ]
          .map(esc)
          .join(',')
      );
    }
  }

  rows.push(['15. Conclusion', 'summary', 'Evidence-Backed', `${report.unverifiedFindingsCount} unverified`, report.systemVersion, report.evidenceBackedConclusion].map(esc).join(','));

  const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}.csv`);
}

// 3. HTML Export (Standalone XSS-escaped printable academic report with all 15 sections)
export function exportReportHtml(report: FullScanReport, detail: ReportDetailLevel) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.document.title)} — ${escapeHtml(report.systemVersion)} Report</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 960px; margin: 32px auto; padding: 0 24px; line-height: 1.6; }
  h1, h2, h3 { color: #0f172a; }
  .meta { color: #475569; font-size: 13px; border-bottom: 1px solid #cbd5e1; padding-bottom: 16px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
  .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #f8fafc; }
  .num { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
  th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
  .note { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; font-size: 13px; }
</style>
</head>
<body>
  <h1>${escapeHtml(report.document.title)}</h1>
  <div class="meta">
    <strong>1. Document &amp; Scan Info:</strong> Scan ID ${escapeHtml(report.scanId)} &middot;
    <strong>2. Timestamp:</strong> ${escapeHtml(report.timestamp)} &middot;
    <strong>3. System Version:</strong> ${escapeHtml(report.systemVersion)} &middot;
    <strong>4. Mode:</strong> ${escapeHtml(report.scanMode.toUpperCase())} (${escapeHtml(detail.toUpperCase())}) &middot;
    Language: ${escapeHtml(report.document.language.toUpperCase())} &middot; Words: ${report.document.wordCount} &middot; Coverage: ${report.documentCoveragePercent}%
  </div>

  <h2>5. Scope of Consulted Sources</h2>
  <table>
    <thead><tr><th>Provider</th><th>Status</th><th>Items Retrieved</th><th>Scope</th></tr></thead>
    <tbody>
      ${report.plagiarism.sourcesConsulted
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.provider)}</td><td>${escapeHtml(s.status)}</td><td>${s.resultsRetrieved}</td><td>${escapeHtml(s.scope)}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>6. Similarity Metrics &amp; 7. AI Signal Analysis</h2>
  <div class="grid">
    <div class="card"><div>Overall Similarity</div><div class="num">${report.plagiarism.overallSimilarityScore}%</div></div>
    <div class="card"><div>Adjusted Similarity</div><div class="num">${report.plagiarism.adjustedSimilarityScore}%</div></div>
    <div class="card"><div>AI Signal Score</div><div class="num">${report.aiContent.aiSignalScore ?? 'Inconclusive'}</div><div>${escapeHtml(report.aiContent.classification)}</div></div>
    <div class="card"><div>AI Confidence</div><div class="num">${report.aiContent.confidence}%</div><div>Uncalibrated signal</div></div>
  </div>

  <h2>8. Paragraph-Level Analysis</h2>
  <table>
    <thead><tr><th>Paragraph</th><th>Words</th><th>Classification</th><th>AI Signal</th><th>Factors</th></tr></thead>
    <tbody>
      ${report.aiContent.paragraphSignals
        .slice(0, detail === 'forensic' ? 100 : 10)
        .map(
          (p) =>
            `<tr><td>#${p.index + 1}</td><td>${p.wordCount}</td><td>${escapeHtml(p.classification)}</td><td>${p.signalScore ?? 'N/A'}</td><td>${escapeHtml(p.contributingFactors.join(' '))}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>9 &amp; 10. Matched Sources &amp; Detailed Plagiarism Evidence (${report.plagiarism.matches.length})</h2>
  ${
    report.plagiarism.matches.length === 0
      ? '<p>No matched passages above threshold within the consulted source scope.</p>'
      : `<table><thead><tr><th>Type</th><th>Score</th><th>Citation Status</th><th>Source &amp; Scope</th><th>Document Excerpt vs Source</th></tr></thead><tbody>${report.plagiarism.matches
          .map(
            (m) =>
              `<tr><td>${escapeHtml(m.similarityType)}${m.isExcluded ? ' (Excluded)' : ''}</td><td>${m.similarityScore}%</td><td>${escapeHtml(m.citationStatus)}</td><td>${escapeHtml(m.sourceTitle)} (${escapeHtml(m.sourceAuthor)}, ${escapeHtml(m.sourceYear)})<br/><em>${escapeHtml(m.scopeChecked)}</em></td><td><strong>Doc:</strong> ${escapeHtml(m.matchedUserText)}<br/><strong>Src:</strong> ${escapeHtml(m.matchedSourceText)}</td></tr>`
          )
          .join('')}</tbody></table>`
  }

  <h2>11 &amp; 12. Citation &amp; Reference Validation (${escapeHtml(report.citations.detectedStyle)})</h2>
  <p>Inline Citations: ${report.citations.totalInTextCitations} &middot; References: ${report.citations.totalReferences} &middot; Verified: ${report.citations.verifiedCount} &middot; Mismatch: ${report.citations.mismatchCount} &middot; Retracted: ${report.citations.retractedCount} &middot; Unverified: ${report.citations.unverifiedCount} &middot; Inaccessible: ${report.citations.inaccessibleCount}</p>
  ${
    report.citations.references.length > 0
      ? `<table><thead><tr><th>#</th><th>Status</th><th>Cited</th><th>Reference &amp; Explanation</th></tr></thead><tbody>${report.citations.references
          .map(
            (r, i) =>
              `<tr><td>${i + 1}</td><td>${escapeHtml(r.status)}</td><td>${r.citedCount}x</td><td>${escapeHtml(r.rawText)}<br/><em>${escapeHtml(r.explanation)}</em></td></tr>`
          )
          .join('')}</tbody></table>`
      : '<p>No formal References section detected.</p>'
  }

  <h2>13. Academic Integrity Items for Review (${report.citations.integrityFindings.length})</h2>
  <ul>
    ${report.citations.integrityFindings
      .map((f) => `<li><strong>[${escapeHtml(f.severity.toUpperCase())}] ${escapeHtml(f.title)}:</strong> ${escapeHtml(f.description)} <em>Recommendation: ${escapeHtml(f.recommendation)}</em></li>`)
      .join('')}
  </ul>

  <h2>14. Confidence &amp; Methodological Limitations</h2>
  <div class="note"><ul>${report.overallLimitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul></div>

  <h2>15. Evidence-Backed Conclusion</h2>
  <p>${escapeHtml(report.evidenceBackedConclusion)}</p>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}.html`);
}

// 4. DOCX Export (Real OOXML Word Document via `docx`)
export async function exportReportDocx(report: FullScanReport, detail: ReportDetailLevel) {
  const children: Paragraph[] = [
    new Paragraph({
      text: `Academic Integrity Report: ${report.document.title}`,
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      children: [
        new TextRun({ text: `1. Scan ID: ${report.scanId} | 2. Timestamp: ${report.timestamp} | 3. System: ${report.systemVersion}`, size: 20 }),
      ],
    }),
    new Paragraph({
      text: `4. Method & Mode: ${report.scanMode.toUpperCase()} (${detail.toUpperCase()}) | Language: ${report.document.language.toUpperCase()} | Words: ${report.document.wordCount} | Coverage: ${report.documentCoveragePercent}%`,
    }),
    new Paragraph({ text: '5. Scope of Consulted Data Sources', heading: HeadingLevel.HEADING_2 }),
    ...report.plagiarism.sourcesConsulted.map(
      (s) => new Paragraph({ text: `• ${s.provider}: ${s.status} (${s.resultsRetrieved} items — ${s.scope})` })
    ),
    new Paragraph({ text: '6. Similarity Metrics', heading: HeadingLevel.HEADING_2 }),
    new Paragraph({
      text: `Overall Similarity: ${report.plagiarism.overallSimilarityScore}% | Adjusted Similarity: ${report.plagiarism.adjustedSimilarityScore}% | Exact: ${report.plagiarism.exactMatchScore}% | Paraphrased: ${report.plagiarism.paraphrasedSimilarityScore}% | Semantic: ${report.plagiarism.semanticSimilarityScore}% | Cross-Language: ${report.plagiarism.crossLanguageSimilarityScore}%`,
    }),
    new Paragraph({ text: '7. AI Signal Analysis (Uncalibrated Stylometric Signal)', heading: HeadingLevel.HEADING_2 }),
    new Paragraph({
      text: `Classification: ${report.aiContent.classification} | AI Signal Score: ${report.aiContent.aiSignalScore ?? 'Inconclusive'}/100 | Confidence: ${report.aiContent.confidence}% | Burstiness CV: ${report.aiContent.stylometrics.burstinessIndex} | MATTR: ${report.aiContent.stylometrics.mattr}`,
    }),
    new Paragraph({ text: '8. Paragraph-Level Breakdown', heading: HeadingLevel.HEADING_2 }),
    ...report.aiContent.paragraphSignals
      .slice(0, detail === 'forensic' ? 80 : 8)
      .map(
        (p) =>
          new Paragraph({
            text: `Paragraph #${p.index + 1} (${p.wordCount} words): ${p.classification}, Signal ${p.signalScore ?? 'N/A'} — ${p.contributingFactors.join(' ')}`,
          })
      ),
    new Paragraph({ text: '9 & 10. Matched Sources & Evidence', heading: HeadingLevel.HEADING_2 }),
    ...(report.plagiarism.matches.length === 0
      ? [new Paragraph({ text: 'No matched passages detected within consulted scope.' })]
      : report.plagiarism.matches.map(
          (m) =>
            new Paragraph({
              text: `[${m.similarityType.toUpperCase()} ${m.similarityScore}%${m.isExcluded ? ' - EXCLUDED' : ''}] ${m.sourceTitle} (${m.sourceAuthor}, ${m.sourceYear}, ${m.scopeChecked}) — ${m.explanation}`,
            })
        )),
    new Paragraph({ text: `11 & 12. Citation & Reference Audit (${report.citations.detectedStyle})`, heading: HeadingLevel.HEADING_2 }),
    new Paragraph({
      text: `Total In-Text Citations: ${report.citations.totalInTextCitations} | References: ${report.citations.totalReferences} | Verified: ${report.citations.verifiedCount} | Mismatch: ${report.citations.mismatchCount} | Retracted: ${report.citations.retractedCount} | Unverified: ${report.citations.unverifiedCount}`,
    }),
    ...report.citations.references.map(
      (r, idx) => new Paragraph({ text: `${idx + 1}. [${r.status}] (Cited ${r.citedCount}x) ${r.rawText} — ${r.explanation}` })
    ),
    new Paragraph({ text: '13. Integrity Findings for Review', heading: HeadingLevel.HEADING_2 }),
    ...report.citations.integrityFindings.map(
      (f) => new Paragraph({ text: `[${f.severity.toUpperCase()}] ${f.title}: ${f.description} (${f.recommendation})` })
    ),
    new Paragraph({ text: '14. Confidence & Limitations', heading: HeadingLevel.HEADING_2 }),
    ...report.overallLimitations.map((l) => new Paragraph({ text: `• ${l}` })),
    new Paragraph({ text: '15. Evidence-Backed Conclusion', heading: HeadingLevel.HEADING_2 }),
    new Paragraph({ text: report.evidenceBackedConclusion }),
  ];

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${safeSlug(report.document.title)}-${detail}.docx`);
}

// 5. PDF Export (Real multi-page PDF via `jspdf` with ASCII-safe transliteration helper for built-in Helvetica font)
function toPdfSafeText(str: string): string {
  // jsPDF standard Helvetica supports Latin-1; normalize Vietnamese diacritics cleanly if outside Latin-1 so glyphs never garble
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

export function exportReportPdf(report: FullScanReport, detail: ReportDetailLevel) {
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
  pdf.text(toPdfSafeText(`Academic Integrity Pro — ${detail === 'forensic' ? 'Forensic' : 'Summary'} Report`), margin, y);
  y += 22;

  addBody(
    `1. Document: ${report.document.title}\n2. Date/Time: ${report.timestamp} | 3. Version: ${report.systemVersion} | 4. Mode: ${report.scanMode.toUpperCase()} | Language: ${report.document.language.toUpperCase()} | Words: ${report.document.wordCount} | Coverage: ${report.documentCoveragePercent}%`
  );

  addHeading('5. Consulted Sources & Scope');
  addBody(
    report.plagiarism.sourcesConsulted
      .map((s) => `- ${s.provider}: ${s.status} (${s.resultsRetrieved} items; ${s.scope})`)
      .join('\n')
  );

  addHeading('6. Similarity & 7. AI Signal Summary');
  addBody(
    `Overall Similarity: ${report.plagiarism.overallSimilarityScore}% | Adjusted Similarity: ${report.plagiarism.adjustedSimilarityScore}% | Exact: ${report.plagiarism.exactMatchScore}% | Paraphrased: ${report.plagiarism.paraphrasedSimilarityScore}% | Semantic: ${report.plagiarism.semanticSimilarityScore}% | Cross-Language: ${report.plagiarism.crossLanguageSimilarityScore}%\n` +
      `AI Signal Classification: ${report.aiContent.classification} | AI Signal Score: ${report.aiContent.aiSignalScore ?? 'Inconclusive'}/100 (Uncalibrated) | Confidence: ${report.aiContent.confidence}%`
  );

  addHeading('8. Segment & Paragraph Analysis');
  addBody(
    report.aiContent.paragraphSignals
      .slice(0, detail === 'forensic' ? 40 : 6)
      .map((p) => `P#${p.index + 1} (${p.wordCount}w): ${p.classification}, Signal ${p.signalScore ?? 'N/A'} — ${p.contributingFactors[0] || ''}`)
      .join('\n') || 'No paragraphs scored.'
  );

  addHeading(`9 & 10. Plagiarism Evidence (${report.plagiarism.matches.length})`);
  addBody(
    report.plagiarism.matches.length === 0
      ? 'No verified matches within consulted source scope.'
      : report.plagiarism.matches
          .slice(0, detail === 'forensic' ? 50 : 8)
          .map(
            (m) =>
              `- [${m.similarityType.toUpperCase()} ${m.similarityScore}%${m.isExcluded ? ' EXCLUDED' : ''}] ${m.sourceTitle} (${m.scopeChecked}) — ${m.explanation}`
          )
          .join('\n')
  );

  addHeading(`11 & 12. Citation & Reference Audit (${report.citations.detectedStyle})`);
  addBody(
    `In-text: ${report.citations.totalInTextCitations} | Refs: ${report.citations.totalReferences} | Verified: ${report.citations.verifiedCount} | Mismatch: ${report.citations.mismatchCount} | Retracted: ${report.citations.retractedCount} | Unverified: ${report.citations.unverifiedCount}\n` +
      report.citations.references
        .slice(0, detail === 'forensic' ? 40 : 8)
        .map((r, i) => `${i + 1}. [${r.status}] Cited ${r.citedCount}x: ${r.rawText.slice(0, 110)}`)
        .join('\n')
  );

  addHeading(`13. Integrity Review Items (${report.citations.integrityFindings.length})`);
  addBody(
    report.citations.integrityFindings
      .slice(0, detail === 'forensic' ? 40 : 8)
      .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.description}`)
      .join('\n') || 'No integrity flags.'
  );

  addHeading('14. Confidence & Methodological Limitations');
  addBody(report.overallLimitations.map((l) => `- ${l}`).join('\n'));

  addHeading('15. Evidence-Backed Conclusion');
  addBody(report.evidenceBackedConclusion);

  pdf.save(`${safeSlug(report.document.title)}-${detail}.pdf`);
}
