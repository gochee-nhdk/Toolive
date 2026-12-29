import React, { useState } from 'react';
import { BarChart3, Play } from 'lucide-react';
import { BenchmarkReport } from '../types/integrity';
import { UI_STRINGS, UiLang } from '../utils/i18n';

interface BenchmarkCenterViewProps {
  uiLang: UiLang;
}

export const BenchmarkCenterView: React.FC<BenchmarkCenterViewProps> = ({ uiLang }) => {
  const t = UI_STRINGS[uiLang];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<BenchmarkReport | null>(null);

  const runBenchmarks = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/benchmarks/run', { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) setError(data.error || 'Benchmark run failed.');
      else setReport(data);
    } catch {
      setError('Unable to reach benchmark endpoint.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {uiLang === 'vi'
              ? 'Trung tâm Kiểm định Hiệu suất Khoa học & 14 Cổng Chất lượng'
              : 'Scientific Benchmark Center & 14 Quality Gates'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {uiLang === 'vi'
              ? 'Thực thi trực tiếp bộ kiểm định gồm 12 nhóm đạo văn, phân tách rõ nhóm Tiếng Việt / Tiếng Anh, phân tích tín hiệu AI, kiểm thử bảo mật và kiểm tra trích dẫn. Tuyệt đối không dùng trung bình để che giấu nhóm đạt điểm thấp.'
              : 'Executes live deterministic tests across all 12 Plagiarism categories, EN/VI separated cohorts, stylometric AI-signal benchmarks, security probes, and citation cross-checks. Zero fabricated metrics; low-performing cohorts are reported transparently without average-masking.'}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={runBenchmarks}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50 whitespace-nowrap"
        >
          <Play className="w-4 h-4" />
          {loading ? t.running_benchmark : t.run_benchmark}
        </button>
      </section>

      {error && (
        <div role="alert" className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {!report && !loading && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <BarChart3 className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {uiLang === 'vi' ? 'Chưa chạy kiểm định trong phiên này' : 'No benchmark executed in this session yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
            Click “{t.run_benchmark}” above to execute the live server-side evaluation suite and compute real Precision, Recall, F1, Macro F1, Specificity, FPR, FNR, ROC-AUC, PR-AUC, Confusion Matrix, ECE, Brier Score, and all 14 Quality Gates.
          </p>
        </div>
      )}

      {report && (
        <>
          {/* Dataset Split Transparency Note */}
          <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
            <strong>Evaluation Corpus Disclosure:</strong> {report.datasetSplitNote} · Executed in{' '}
            <span className="font-mono tabular-nums">{report.totalProcessingTimeMs}ms</span> at {report.runAt}.
          </div>

          {/* 14 Quality Gates Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                14 Quality Gates Audit Matrix
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                PASS: {report.qualityGates.filter((g) => g.status === 'PASS').length} · PARTIAL:{' '}
                {report.qualityGates.filter((g) => g.status === 'PARTIAL').length} · FAIL:{' '}
                {report.qualityGates.filter((g) => g.status === 'FAIL').length}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Quality Gate</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium">Threshold</th>
                    <th className="py-2 px-3 font-medium">Measured Result</th>
                    <th className="py-2 pl-3 font-medium">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.qualityGates.map((g) => (
                    <tr key={g.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {g.name}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono font-semibold whitespace-nowrap ${
                          g.status === 'PASS'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : g.status === 'PARTIAL'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {g.status}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{g.threshold}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                        {g.measuredValue}
                      </td>
                      <td className="py-2.5 pl-3 text-slate-500 dark:text-slate-400">{g.evidence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Plagiarism 12-Category Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Plagiarism Detection — 12 Mandatory Test Categories
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 px-3 font-medium text-right">Measured Score</th>
                    <th className="py-2 px-3 font-medium">Expected Range</th>
                    <th className="py-2 pl-3 font-medium text-right">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.plagiarismByCategory.map((c) => (
                    <tr key={c.category}>
                      <td className="py-2 pr-3 text-slate-900 dark:text-slate-100">{c.category}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{c.avgScore}%</td>
                      <td className="py-2 px-3 font-mono text-slate-500">{c.expectedRange}</td>
                      <td
                        className={`py-2 pl-3 text-right font-mono font-semibold ${
                          c.status === 'PASS' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {c.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Disaggregated Language Cohorts (No Average-Masking) */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {report.cohorts.map((cohort) => (
              <div
                key={cohort.cohortId}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{cohort.cohortName}</h4>
                  <span className="text-xs font-mono text-slate-500">
                    {cohort.language.toUpperCase()} · n={cohort.sampleCount}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                  <div>Acc: <strong>{cohort.metrics.accuracy}%</strong></div>
                  <div>Prec: <strong>{cohort.metrics.precision}%</strong></div>
                  <div>Rec: <strong>{cohort.metrics.recall}%</strong></div>
                  <div>F1: <strong>{cohort.metrics.f1Score}%</strong></div>
                  <div>Macro F1: <strong>{cohort.metrics.macroF1Score}%</strong></div>
                  <div>Spec: <strong>{cohort.metrics.specificity}%</strong></div>
                  <div>FPR: <strong>{cohort.metrics.fpr}%</strong></div>
                  <div>FNR: <strong>{cohort.metrics.fnr}%</strong></div>
                  <div>ROC-AUC: <strong>{cohort.metrics.rocAuc}</strong></div>
                  <div>PR-AUC: <strong>{cohort.metrics.prAuc}</strong></div>
                  <div>ECE: <strong>{cohort.metrics.expectedCalibrationError}</strong></div>
                  <div>Brier: <strong>{cohort.metrics.brierScore}</strong></div>
                </div>

                <div className="text-[11px] font-mono text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-2">
                  Confusion Matrix: TP={cohort.metrics.confusionMatrix.tp} · FP={cohort.metrics.confusionMatrix.fp} · TN=
                  {cohort.metrics.confusionMatrix.tn} · FN={cohort.metrics.confusionMatrix.fn} · Avg{' '}
                  {cohort.metrics.avgProcessingTimeMs}ms
                </div>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
};
