import React, { useState } from 'react';
import { GitCompare, Plus, Trash2 } from 'lucide-react';
import { PlagiarismReport, ReferenceDocumentInput, StructuredDocument } from '../types/integrity';
import { UiLang } from '../utils/i18n';

interface DocumentComparisonViewProps {
  uiLang: UiLang;
  privateScanMode: boolean;
  externalApiConsent: boolean;
}

export const DocumentComparisonView: React.FC<DocumentComparisonViewProps> = ({
  uiLang,
  privateScanMode,
  externalApiConsent,
}) => {
  const [candidateTitle, setCandidateTitle] = useState('Candidate Manuscript');
  const [candidateText, setCandidateText] = useState('');
  const [refs, setRefs] = useState<ReferenceDocumentInput[]>([
    {
      id: 'cmp_ref_1',
      title: 'Reference Source #1',
      author: 'Original Author',
      year: '2024',
      text: '',
      isSelfWork: false,
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    document: StructuredDocument;
    plagiarism: PlagiarismReport;
    semanticEmbeddingsUsed: boolean;
  } | null>(null);

  const loadCrossLangDemo = () => {
    setCandidateTitle('English Translated Draft (Cross-Language Test)');
    setCandidateText(
      'Digital transformation in higher education requires transparent academic integrity systems to detect plagiarism and fairly evaluate student research capabilities. Combining artificial intelligence, natural language processing, and independent citation verification helps reduce false positive rates for academic manuscripts.'
    );
    setRefs([
      {
        id: 'cmp_vi_orig',
        title: 'Chuyển đổi số và nâng cao liêm chính học thuật (Vietnamese Source)',
        author: 'Nguyễn Minh Quân & Trần Thị Lan',
        year: '2024',
        text: 'Chuyển đổi số trong giáo dục đại học đòi hỏi hệ thống kiểm soát liêm chính học thuật minh bạch nhằm phát hiện đạo văn và đánh giá công bằng năng lực nghiên cứu của sinh viên. Việc kết hợp trí tuệ nhân tạo, xử lý ngôn ngữ tự nhiên và kiểm định trích dẫn độc lập giúp giảm thiểu dương tính giả đối với các công trình khoa học bằng tiếng Việt.',
        isSelfWork: false,
      },
    ]);
  };

  const handleCompare = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateTitle,
          candidateText,
          referenceDocuments: refs,
          privateScanMode,
          externalApiConsent,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Comparison failed.');
      } else {
        setResult(data);
      }
    } catch {
      setError('Failed to reach comparison service.');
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
                ? 'So sánh Trực tiếp, Xuyên ngôn ngữ (VI↔EN) & Tự đạo văn'
                : 'Direct, Cross-Language (EN↔VI) & Self-Plagiarism Comparison'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {uiLang === 'vi'
                ? 'Đối chiếu toàn văn giữa tài liệu cần kiểm tra và một hoặc nhiều tài liệu nguồn cục bộ.'
                : 'Compare a candidate manuscript against one or multiple local source documents using fingerprinting, LCS, MinHash, and bilingual concept/embedding alignment.'}
            </p>
          </div>
          <button
            type="button"
            onClick={loadCrossLangDemo}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {uiLang === 'vi' ? 'Nạp mẫu đối chiếu EN ↔ VI' : 'Load EN ↔ VI Cross-Language Sample'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2">
            <label htmlFor="cmp-candidate-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {uiLang === 'vi' ? 'Tài liệu cần kiểm tra (Candidate)' : 'Candidate Document'}
            </label>
            <input
              id="cmp-candidate-title"
              type="text"
              value={candidateTitle}
              onChange={(e) => setCandidateTitle(e.target.value)}
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
            />
            <textarea
              rows={9}
              value={candidateText}
              onChange={(e) => setCandidateText(e.target.value)}
              placeholder="Paste candidate text here..."
              aria-label="Candidate document text"
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-3 text-sm"
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {uiLang === 'vi' ? `Tài liệu nguồn đối chiếu (${refs.length})` : `Reference Source Documents (${refs.length})`}
              </span>
              <button
                type="button"
                onClick={() =>
                  setRefs((prev) => [
                    ...prev,
                    {
                      id: `cmp_ref_${Date.now()}`,
                      title: `Reference Source #${prev.length + 1}`,
                      author: 'Source Author',
                      year: '2024',
                      text: '',
                      isSelfWork: false,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add Source
              </button>
            </div>

            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {refs.map((r, idx) => (
                <div
                  key={r.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2 bg-slate-50/70 dark:bg-slate-950/50"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={r.title}
                      onChange={(e) =>
                        setRefs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                        )
                      }
                      aria-label={`Reference source ${idx + 1} title`}
                      className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1 text-xs"
                    />
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={Boolean(r.isSelfWork)}
                        onChange={(e) =>
                          setRefs((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, isSelfWork: e.target.checked } : item))
                          )
                        }
                      />
                      Self-Work
                    </label>
                    {refs.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete source ${idx + 1}`}
                        onClick={() => setRefs((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={5}
                    value={r.text}
                    onChange={(e) =>
                      setRefs((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item))
                      )
                    }
                    placeholder="Paste source document text..."
                    aria-label={`Reference source ${idx + 1} text`}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div role="alert" className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={loading || candidateText.trim().length < 20}
            onClick={handleCompare}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
          >
            <GitCompare className="w-4 h-4" />
            {loading ? 'Comparing…' : uiLang === 'vi' ? 'Chạy So sánh Tài liệu' : 'Compare Documents'}
          </button>
        </div>
      </section>

      {result && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Comparison Findings</h3>
              <p className="text-xs text-slate-500">
                Candidate Language: {result.document.language.toUpperCase()} · Semantic Embeddings:{' '}
                {result.semanticEmbeddingsUsed ? 'gemini-embedding-2 active' : 'Lexical & Bilingual Concept Alignment'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <span>
                Overall: <strong>{result.plagiarism.overallSimilarityScore}%</strong>
              </span>
              <span>
                Adjusted: <strong className="text-blue-700 dark:text-blue-400">{result.plagiarism.adjustedSimilarityScore}%</strong>
              </span>
              <span>
                Cross-Lang: <strong>{result.plagiarism.crossLanguageSimilarityScore}%</strong>
              </span>
              <span>
                Self-Plag: <strong>{result.plagiarism.selfPlagiarismScore}%</strong>
              </span>
            </div>
          </div>

          {result.plagiarism.matches.length === 0 ? (
            <p className="text-xs text-slate-500">No overlapping passages detected between the submitted documents.</p>
          ) : (
            <div className="space-y-3">
              {result.plagiarism.matches.map((m) => (
                <div
                  key={m.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {m.sourceTitle} · {m.similarityType.toUpperCase().replace('_', ' ')}
                    </span>
                    <span className="font-mono tabular-nums">
                      Score {m.similarityScore}% · Confidence {m.confidence}%
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-slate-50 dark:bg-slate-950 p-2.5 rounded border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Candidate Passage</div>
                      <p className="text-slate-800 dark:text-slate-200">{m.matchedUserText}</p>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-950 p-2.5 rounded border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Reference Passage</div>
                      <p className="text-slate-800 dark:text-slate-200">{m.matchedSourceText}</p>
                    </div>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{m.explanation}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
