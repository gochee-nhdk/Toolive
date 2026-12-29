import React, { useMemo, useRef, useState } from 'react';
import {
  FileUp,
  Globe,
  Lock,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  CitationStyle,
  DocumentType,
  ExclusionOptions,
  ReferenceDocumentInput,
  ScanMode,
  SourceProviderId,
} from '../types/integrity';
import { detectLanguage, tokenizeWordsWithOffsets } from '../engine/documentProcessor';
import {
  DOCUMENT_TYPE_OPTIONS,
  SAMPLE_EN_MANUSCRIPT,
  SAMPLE_VI_MANUSCRIPT,
  SCAN_MODE_OPTIONS,
  UI_STRINGS,
  UiLang,
} from '../utils/i18n';

interface DocumentInputPanelProps {
  uiLang: UiLang;
  title: string;
  setTitle: (v: string) => void;
  text: string;
  setText: (v: string) => void;
  documentType: DocumentType;
  setDocumentType: (v: DocumentType) => void;
  scanMode: ScanMode;
  setScanMode: (v: ScanMode) => void;
  citationStyle: CitationStyle;
  setCitationStyle: (v: CitationStyle) => void;
  exclusions: ExclusionOptions;
  setExclusions: React.Dispatch<React.SetStateAction<ExclusionOptions>>;
  enabledSources: SourceProviderId[];
  setEnabledSources: React.Dispatch<React.SetStateAction<SourceProviderId[]>>;
  privateScanMode: boolean;
  setPrivateScanMode: (v: boolean) => void;
  externalApiConsent: boolean;
  setExternalApiConsent: (v: boolean) => void;
  referenceDocuments: ReferenceDocumentInput[];
  setReferenceDocuments: React.Dispatch<React.SetStateAction<ReferenceDocumentInput[]>>;
  isScanning: boolean;
  error: string | null;
  onStartAnalysis: () => void;
  focusLabel?: string;
}

const SOURCE_PROVIDERS: Array<{ id: SourceProviderId; label: string; scope: string }> = [
  { id: 'user_corpus', label: 'Uploaded Reference Docs', scope: 'Full Text (Local)' },
  { id: 'semantic_scholar', label: 'Semantic Scholar', scope: 'Dual-Mode Public / API Key' },
  { id: 'openalex', label: 'OpenAlex', scope: 'Metadata & Abstracts' },
  { id: 'crossref', label: 'Crossref', scope: 'DOI & Metadata' },
  { id: 'core', label: 'CORE', scope: 'Open Repository Abstracts' },
  { id: 'arxiv', label: 'arXiv', scope: 'Preprint Abstracts' },
  { id: 'europe_pmc', label: 'Europe PMC / PubMed', scope: 'Biomedical Abstracts' },
  { id: 'google_search_grounding', label: 'Google Search Grounding', scope: 'Public Web Snippets' },
];

export const DocumentInputPanel: React.FC<DocumentInputPanelProps> = ({
  uiLang,
  title,
  setTitle,
  text,
  setText,
  documentType,
  setDocumentType,
  scanMode,
  setScanMode,
  citationStyle,
  setCitationStyle,
  exclusions,
  setExclusions,
  enabledSources,
  setEnabledSources,
  privateScanMode,
  setPrivateScanMode,
  externalApiConsent,
  setExternalApiConsent,
  referenceDocuments,
  setReferenceDocuments,
  isScanning,
  error,
  onStartAnalysis,
  focusLabel,
}) => {
  const t = UI_STRINGS[uiLang];
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [showRefModal, setShowRefModal] = useState(false);
  const [newRefTitle, setNewRefTitle] = useState('');
  const [newRefAuthor, setNewRefAuthor] = useState('');
  const [newRefText, setNewRefText] = useState('');
  const [newRefSelf, setNewRefSelf] = useState(false);

  const liveMetrics = useMemo(() => {
    const words = tokenizeWordsWithOffsets(text).length;
    const lang = text.trim().length >= 12 ? detectLanguage(text) : null;
    return { words, chars: text.length, lang };
  }, [text]);

  const handleFileUpload = async (file: File) => {
    setUploadStatus(uiLang === 'vi' ? `Đang trích xuất ${file.name}…` : `Extracting ${file.name}…`);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('allowOcr', String(externalApiConsent && !privateScanMode));
      form.append('privateScanMode', String(privateScanMode));

      const resp = await fetch('/api/upload/extract', { method: 'POST', body: form });
      const data = await resp.json();
      if (!resp.ok) {
        setUploadStatus(data.error || 'File upload failed.');
        return;
      }
      setText(data.text);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      setUploadStatus(
        `${data.filename} (${data.extractionMethod.toUpperCase()} · ${data.charCount.toLocaleString()} chars)`
      );
    } catch {
      setUploadStatus('Network error while extracting file.');
    }
  };

  const handleFetchUrl = async () => {
    if (!urlInput.trim()) return;
    setFetchingUrl(true);
    setUploadStatus(null);
    try {
      const resp = await fetch('/api/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.trim(), privateScanMode }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setUploadStatus(data.error || 'Failed to fetch URL.');
      } else {
        setText(data.text);
        if (!title.trim()) setTitle(urlInput.trim());
        setUploadStatus(`Loaded ${data.charCount.toLocaleString()} characters from public URL.`);
        setShowUrlBar(false);
        setUrlInput('');
      }
    } catch {
      setUploadStatus('Failed to connect to URL fetch route.');
    } finally {
      setFetchingUrl(false);
    }
  };

  const toggleSource = (id: SourceProviderId) => {
    setEnabledSources((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const addReferenceDoc = () => {
    if (!newRefText.trim()) return;
    setReferenceDocuments((prev) => [
      ...prev,
      {
        id: `refdoc_${Date.now()}`,
        title: newRefTitle.trim() || `Reference Document #${prev.length + 1}`,
        author: newRefAuthor.trim() || 'User-provided',
        year: String(new Date().getFullYear()),
        text: newRefText.trim(),
        isSelfWork: newRefSelf,
      },
    ]);
    setNewRefTitle('');
    setNewRefAuthor('');
    setNewRefText('');
    setNewRefSelf(false);
    setShowRefModal(false);
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {focusLabel || (uiLang === 'vi' ? 'Nhập & Cấu hình Kiểm định Tài liệu' : 'Document Intake & Scan Configuration')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {liveMetrics.words.toLocaleString()} {t.words} · {liveMetrics.chars.toLocaleString()} {t.characters}
            {liveMetrics.lang && (
              <>
                {' '}
                · {uiLang === 'vi' ? 'Ngôn ngữ phát hiện' : 'Detected'}:{' '}
                <strong className="font-medium text-slate-700 dark:text-slate-200">
                  {liveMetrics.lang.language.toUpperCase()} ({liveMetrics.lang.confidence}%)
                </strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTitle(SAMPLE_EN_MANUSCRIPT.title);
              setText(SAMPLE_EN_MANUSCRIPT.text);
              setReferenceDocuments(SAMPLE_EN_MANUSCRIPT.referenceDocuments);
              setDocumentType('scientific_paper');
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {t.load_sample_en}
          </button>
          <button
            type="button"
            onClick={() => {
              setTitle(SAMPLE_VI_MANUSCRIPT.title);
              setText(SAMPLE_VI_MANUSCRIPT.text);
              setReferenceDocuments(SAMPLE_VI_MANUSCRIPT.referenceDocuments);
              setDocumentType('masters_thesis');
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {t.load_sample_vi}
          </button>
          <button
            type="button"
            onClick={() => setShowUrlBar((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            {t.fetch_url}
          </button>
          {text.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setText('');
                setTitle('');
                setUploadStatus(null);
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap"
            >
              {t.clear_text}
            </button>
          )}
        </div>
      </div>

      {showUrlBar && (
        <div className="flex flex-col sm:flex-row gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://arxiv.org/abs/... or public academic HTML page"
            aria-label="Public document URL"
            className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={fetchingUrl || privateScanMode}
            onClick={handleFetchUrl}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-700 text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            {fetchingUrl ? 'Fetching…' : 'Load URL'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="doc-title-input" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.document_title}
              </label>
              <input
                id="doc-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={uiLang === 'vi' ? 'Ví dụ: Luận văn Thạc sĩ Kinh tế học...' : 'e.g., Empirical Analysis of Urban Microgrids'}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="doc-type-select" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.document_type}
                </label>
                <select
                  id="doc-type-select"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {uiLang === 'vi' ? opt.vi : opt.en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="citation-style-select" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.citation_style}
                </label>
                <select
                  id="citation-style-select"
                  value={citationStyle}
                  onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {(['Auto', 'APA7', 'Harvard', 'IEEE', 'MLA', 'Chicago', 'Vancouver'] as CitationStyle[]).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Drag & Drop File Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileUpload(f);
            }}
            className={`border border-dashed rounded-lg px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileUp className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {uploadStatus || t.upload_prompt}
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileUpload(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
            >
              {uiLang === 'vi' ? 'Chọn tệp' : 'Browse File'}
            </button>
          </div>

          {/* Main Manuscript Textarea */}
          <div>
            <label htmlFor="manuscript-textarea" className="sr-only">
              Manuscript text
            </label>
            <textarea
              id="manuscript-textarea"
              rows={11}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                uiLang === 'vi'
                  ? 'Dán toàn văn bài nghiên cứu, tiểu luận, khóa luận hoặc tải tệp PDF / DOCX / TXT / Markdown lên...'
                  : 'Paste manuscript text (English or Vietnamese), including inline citations and References section, or upload a PDF / DOCX / TXT / Markdown file...'
              }
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-3.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 font-sans resize-y"
            />
          </div>
        </div>

        {/* Right Column: Scan Mode, Privacy Consent, Exclusions & Sources */}
        <div className="space-y-4">
          {/* Scan Mode Selector */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              {t.scan_mode}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {SCAN_MODE_OPTIONS.map((m) => {
                const active = scanMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setScanMode(m.value)}
                    className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}
                  >
                    <div className="truncate">{uiLang === 'vi' ? m.vi : m.en}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
              {uiLang === 'vi'
                ? SCAN_MODE_OPTIONS.find((m) => m.value === scanMode)?.descVi
                : SCAN_MODE_OPTIONS.find((m) => m.value === scanMode)?.descEn}
            </p>
          </div>

          {/* Privacy & Consent Controls */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={privateScanMode}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setPrivateScanMode(checked);
                  if (checked) setExternalApiConsent(false);
                }}
                className="mt-0.5 accent-slate-900"
              />
              <span className="text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                  {t.private_mode}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.private_mode_desc}
                </span>
              </span>
            </label>

            <label className={`flex items-start gap-2.5 ${privateScanMode ? 'opacity-50' : 'cursor-pointer'}`}>
              <input
                type="checkbox"
                disabled={privateScanMode}
                checked={externalApiConsent && !privateScanMode}
                onChange={(e) => setExternalApiConsent(e.target.checked)}
                className="mt-0.5 accent-blue-700"
              />
              <span className="text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  {t.external_consent}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.external_consent_desc}
                </span>
              </span>
            </label>
          </div>

          {/* Reference Corpus & Source Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {uiLang === 'vi' ? 'Nguồn đối chiếu' : 'Comparison Sources'}
              </span>
              <button
                type="button"
                onClick={() => setShowRefModal(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {uiLang === 'vi' ? `Thêm tài liệu mẫu (${referenceDocuments.length})` : `Add Ref Doc (${referenceDocuments.length})`}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 text-xs">
              {SOURCE_PROVIDERS.map((sp) => (
                <label key={sp.id} className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={enabledSources.includes(sp.id)}
                      disabled={sp.id !== 'user_corpus' && (privateScanMode || !externalApiConsent)}
                      onChange={() => toggleSource(sp.id)}
                      className="accent-blue-700"
                    />
                    <span className="truncate">{sp.label}</span>
                  </span>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">{sp.scope}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Quick Exclusions */}
          <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-3">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {uiLang === 'vi' ? 'Tùy chọn loại trừ' : 'Exclusions'}
            </span>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={exclusions.excludeReferences}
                  onChange={(e) => setExclusions((p) => ({ ...p, excludeReferences: e.target.checked }))}
                />
                {uiLang === 'vi' ? 'Tài liệu tham khảo' : 'References'}
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={exclusions.excludeDirectQuotes}
                  onChange={(e) => setExclusions((p) => ({ ...p, excludeDirectQuotes: e.target.checked }))}
                />
                {uiLang === 'vi' ? 'Trích dẫn trực tiếp' : 'Direct Quotes'}
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={exclusions.excludeInTextCitations}
                  onChange={(e) => setExclusions((p) => ({ ...p, excludeInTextCitations: e.target.checked }))}
                />
                {uiLang === 'vi' ? 'Trích dẫn trong bài' : 'In-text Citations'}
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={exclusions.excludeDomainTerminology}
                  onChange={(e) => setExclusions((p) => ({ ...p, excludeDomainTerminology: e.target.checked }))}
                />
                {uiLang === 'vi' ? 'Thuật ngữ ngành' : 'Domain Terms'}
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Reference Docs Attached Strip */}
      {referenceDocuments.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {uiLang === 'vi' ? 'Tài liệu đối chiếu cục bộ:' : 'Local Reference Corpus:'}
          </span>
          {referenceDocuments.map((rd) => (
            <span key={rd.id} className="inline-flex items-center gap-1.5 border-b border-slate-300 dark:border-slate-700 pb-0.5">
              <span>{rd.title}</span>
              {rd.isSelfWork && <span className="text-slate-400">· Self-work</span>}
              <button
                type="button"
                aria-label={`Remove reference document ${rd.title}`}
                onClick={() => setReferenceDocuments((prev) => prev.filter((x) => x.id !== rd.id))}
                className="text-slate-400 hover:text-red-600"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {privateScanMode
            ? uiLang === 'vi'
              ? 'Đang bật Quét Riêng tư — 0 byte gửi ra bên ngoài.'
              : 'Private Scan Mode active — zero bytes leave this server.'
            : externalApiConsent
            ? uiLang === 'vi'
              ? 'Sẽ đối chiếu tài liệu cục bộ + Semantic Scholar (Dual-Mode) / OpenAlex / Crossref / CORE / arXiv / Europe PMC + Gemini (store=false).'
              : 'Will check local corpus + Semantic Scholar (Dual-Mode), OpenAlex, Crossref, CORE, arXiv, Europe PMC + Gemini (store=false).'
            : uiLang === 'vi'
            ? 'Chỉ kiểm tra cục bộ. Đánh dấu đồng ý ở trên để kích hoạt truy xuất nguồn học thuật mở.'
            : 'Local analysis only. Check External API Consent above to enable open academic registries.'}
        </p>
        <button
          type="button"
          disabled={isScanning || text.trim().length < 20}
          onClick={onStartAnalysis}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          {isScanning ? t.analyzing : t.start_analysis}
        </button>
      </div>

      {/* Add Local Reference Document Dialog */}
      {showRefModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {uiLang === 'vi' ? 'Thêm Tài liệu Đối chiếu Cục bộ' : 'Add Local Reference Document'}
              </h3>
              <button
                type="button"
                aria-label="Close reference modal"
                onClick={() => setShowRefModal(false)}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                value={newRefTitle}
                onChange={(e) => setNewRefTitle(e.target.value)}
                placeholder="Source Title"
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={newRefAuthor}
                onChange={(e) => setNewRefAuthor(e.target.value)}
                placeholder="Author(s)"
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={newRefSelf}
                  onChange={(e) => setNewRefSelf(e.target.checked)}
                />
                {uiLang === 'vi' ? 'Đây là tác phẩm trước đây của cùng tác giả (Kiểm tra Tự đạo văn)' : 'Prior work by the same author (Self-Plagiarism check)'}
              </label>
              <textarea
                rows={6}
                value={newRefText}
                onChange={(e) => setNewRefText(e.target.value)}
                placeholder="Paste reference source text (supports EN↔VI cross-language comparison)…"
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRefModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!newRefText.trim()}
                onClick={addReferenceDoc}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Add to Corpus
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
