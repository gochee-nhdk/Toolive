import React, { useState } from 'react';
import { BookCheck, ExternalLink } from 'lucide-react';
import { CitationStyle, CitationVerificationReport } from '../types/integrity';
import { isSafeDisplayUrl } from '../engine/security';
import { SAMPLE_EN_MANUSCRIPT, UiLang } from '../utils/i18n';

interface CitationCheckerViewProps {
  uiLang: UiLang;
  privateScanMode: boolean;
  externalApiConsent: boolean;
}

export const CitationCheckerView: React.FC<CitationCheckerViewProps> = ({
  uiLang,
  privateScanMode,
  externalApiConsent,
}) => {
  const [text, setText] = useState('');
  const [style, setStyle] = useState<CitationStyle>('APA7');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<CitationVerificationReport | null>(null);

  const handleVerify = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/citations/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          citationStyle: style,
          privateScanMode,
          externalApiConsent,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) setError(data.error || 'Verification failed.');
      else setReport(data.citations);
    } catch {
      setError('Failed to connect to citation verification service.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {uiLang === 'vi'
                ? 'Kiểm tra Trích dẫn, DOI, Tài liệu tham khảo & Rút bài'
                : 'Citation, DOI, Retraction & Bibliographic Style Checker'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Supports APA 7, Harvard, IEEE, MLA, Chicago, and Vancouver. Strictly distinguishes Verified, Partially Verified, Metadata Mismatch, Unverified, Retracted, and Source Inaccessible.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Citation style"
              value={style}
              onChange={(e) => setStyle(e.target.value as CitationStyle)}
              className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs"
            >
              {(['Auto', 'APA7', 'Harvard', 'IEEE', 'MLA', 'Chicago', 'Vancouver'] as CitationStyle[]).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setText(SAMPLE_EN_MANUSCRIPT.text)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Load Sample Citations
            </button>
          </div>
        </div>

        <textarea
          rows={9}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste full manuscript with inline citations + References section, or paste a standalone list of references with DOIs..."
          aria-label="Manuscript or reference list"
          className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-3.5 text-sm"
        />

        {error && (
          <div role="alert" className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {privateScanMode || !externalApiConsent
              ? 'Offline structural audit only (enable External API Consent in Settings/Intake to verify DOIs against Crossref & OpenAlex).'
              : 'Live DOI, metadata, and retraction lookups active via Crossref & OpenAlex.'}
          </span>
          <button
            type="button"
            disabled={loading || text.trim().length < 15}
            onClick={handleVerify}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
          >
            <BookCheck className="w-4 h-4" />
            {loading ? 'Verifying…' : uiLang === 'vi' ? 'Kiểm tra Trích dẫn' : 'Verify Citations & References'}
          </button>
        </div>
      </section>

      {report && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            {[
              ['Verified', report.verifiedCount, 'text-emerald-700 dark:text-emerald-400'],
              ['Partially Verified', report.partiallyVerifiedCount, 'text-blue-700 dark:text-blue-400'],
              ['Metadata Mismatch', report.mismatchCount, 'text-red-700 dark:text-red-400'],
              ['Retracted', report.retractedCount, 'text-red-700 dark:text-red-400'],
              ['Unverified', report.unverifiedCount, 'text-amber-700 dark:text-amber-400'],
              ['Inaccessible', report.inaccessibleCount, 'text-slate-600 dark:text-slate-400'],
            ].map(([label, val, color]) => (
              <div key={String(label)} className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-500">{label}</div>
                <div className={`text-2xl font-bold font-mono tabular-nums mt-0.5 ${color}`}>{val}</div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">In-Text</th>
                  <th className="py-2 px-3">Parsed Entry & Verification Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.references.map((r, i) => (
                  <tr key={r.referenceId}>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{i + 1}</td>
                    <td className="py-2.5 px-3 font-semibold whitespace-nowrap">{r.status}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.citedCount}x</td>
                    <td className="py-2.5 px-3 space-y-1">
                      <div className="text-slate-900 dark:text-slate-100">{r.rawText}</div>
                      <div className="text-[11px] text-slate-500">{r.explanation}</div>
                      {r.mismatches.length > 0 && (
                        <div className="text-[11px] text-red-700 dark:text-red-400">{r.mismatches.join(' ')}</div>
                      )}
                      {r.styleIssues.length > 0 && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-400">
                          Style ({report.detectedStyle}): {r.styleIssues.join(' ')}
                        </div>
                      )}
                      {isSafeDisplayUrl(r.matchedMetadata?.url) && (
                        <a
                          href={r.matchedMetadata?.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          Registry Record ({r.verifiedByProvider}) <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {report.integrityFindings.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cross-Reference & Claim Integrity Findings ({report.integrityFindings.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {report.integrityFindings.map((f) => (
                  <div key={f.id} className="py-2 space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      [{f.severity.toUpperCase()}] {f.title}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{f.description}</p>
                    <p className="text-[11px] text-blue-700 dark:text-blue-400">{f.recommendation}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
