import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  FileUp,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  addDocumentToLocalRepo,
  clearLocalRepo,
  deleteLocalRepoDoc,
  exportLocalRepoBackup,
  getLocalRepoStorageEstimate,
  importLocalRepoBackup,
  listLocalRepoDocs,
  LocalRepoDocument,
  LocalRepoSearchHit,
  LocalStorageEstimate,
  searchLocalRepository,
} from '../utils/localKnowledgeIndex';
import { UiLang } from '../utils/i18n';

interface LocalRepositoryViewProps {
  uiLang: UiLang;
  isOnline: boolean;
  onRepoChanged?: (count: number) => void;
}

export const LocalRepositoryView: React.FC<LocalRepositoryViewProps> = ({
  uiLang,
  isOnline,
  onRepoChanged,
}) => {
  const isVi = uiLang === 'vi';
  const [docs, setDocs] = useState<LocalRepoDocument[]>([]);
  const [storage, setStorage] = useState<LocalStorageEstimate | null>(null);
  const [query, setQuery] = useState('');
  const [searchHits, setSearchHits] = useState<LocalRepoSearchHit[] | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add form state
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [category, setCategory] = useState<LocalRepoDocument['category']>('paper');
  const [isSelfWork, setIsSelfWork] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const refreshRepo = useCallback(async () => {
    const list = await listLocalRepoDocs();
    const est = await getLocalRepoStorageEstimate();
    setDocs(list);
    setStorage(est);
    onRepoChanged?.(list.length);
  }, [onRepoChanged]);

  useEffect(() => {
    refreshRepo();
  }, [refreshRepo]);

  useEffect(() => {
    let active = true;
    if (!query.trim()) {
      setSearchHits(null);
      return;
    }
    searchLocalRepository(query, 12).then((hits) => {
      if (active) setSearchHits(hits);
    });
    return () => {
      active = false;
    };
  }, [query, docs]);

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 20) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await addDocumentToLocalRepo({
        title: title.trim() || (isVi ? 'Tài liệu cục bộ chưa đặt tên' : 'Untitled Local Document'),
        author: author.trim() || (isVi ? 'Lưu trữ cục bộ' : 'Local Archive'),
        year: year.trim() || String(new Date().getFullYear()),
        category,
        isSelfWork,
        text,
      });
      if (res.deduplicated) {
        setStatusMsg(
          isVi
            ? `Phát hiện trùng SHA-256: tài liệu "${res.doc.title}" đã tồn tại trong Kho cục bộ (không lưu trùng).`
            : `SHA-256 duplicate detected: "${res.doc.title}" is already indexed in Local Repository.`
        );
      } else {
        setStatusMsg(
          isVi
            ? `Đã lập chỉ mục "${res.doc.title}" (${res.doc.wordCount} từ, SimHash 64-bit + BM25) vào IndexedDB.`
            : `Indexed "${res.doc.title}" (${res.doc.wordCount} words, 64-bit SimHash + BM25) into IndexedDB.`
        );
        setTitle('');
        setAuthor('');
        setText('');
        setIsSelfWork(false);
      }
      await refreshRepo();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to store document.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileImport = async (file: File) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      let extracted = '';
      if (ext === 'txt' || ext === 'md' || ext === 'html' || ext === 'htm') {
        const raw = await file.text();
        extracted = ext.startsWith('htm') ? raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : raw;
      } else if ((ext === 'pdf' || ext === 'docx') && isOnline) {
        const form = new FormData();
        form.append('file', file);
        form.append('privateScanMode', 'true');
        const resp = await fetch('/api/upload/extract', { method: 'POST', body: form });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Extraction failed');
        extracted = data.text;
      } else {
        throw new Error(
          isVi
            ? 'Khi ngoại tuyến chỉ hỗ trợ đọc trực tiếp TXT/MD/HTML trên trình duyệt. Hãy bật kết nối cục bộ để trích xuất PDF/DOCX.'
            : 'Offline browser import supports TXT/MD/HTML directly; PDF/DOCX requires local server extraction.'
        );
      }
      const res = await addDocumentToLocalRepo({
        title: file.name.replace(/\.[^.]+$/, ''),
        author: 'Imported File',
        category: 'paper',
        text: extracted,
      });
      setStatusMsg(
        res.deduplicated
          ? isVi
            ? `File "${file.name}" trùng SHA-256 với tài liệu đã có.`
            : `"${file.name}" matches existing SHA-256 hash (deduplicated).`
          : isVi
          ? `Đã nạp "${file.name}" (${res.doc.wordCount} từ) vào Kho Tri thức Cục bộ.`
          : `Imported "${file.name}" (${res.doc.wordCount} words) into Local Repository.`
      );
      await refreshRepo();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'File import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = async () => {
    const json = await exportLocalRepoBackup();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `academic-integrity-local-repo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (file: File) => {
    try {
      const json = await file.text();
      const res = await importLocalRepoBackup(json);
      setStatusMsg(
        isVi
          ? `Đã khôi phục ${res.added} tài liệu mới (bỏ qua ${res.skippedDuplicates} bản trùng SHA-256).`
          : `Restored ${res.added} new document(s) (skipped ${res.skippedDuplicates} SHA-256 duplicates).`
      );
      await refreshRepo();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Backup import failed.');
    }
  };

  const displayedDocs = searchHits ? searchHits.map((h) => ({ doc: h.doc, hit: h })) : docs.map((doc) => ({ doc, hit: null }));

  return (
    <div className="space-y-6">
      {/* Header & Backup Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="inline-flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isVi
                ? 'Kho Tri thức & Đối chiếu Cục bộ (IndexedDB — 0đ & Ngoại tuyến)'
                : 'Local Knowledge & Document Repository (IndexedDB — Offline & $0)'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isVi
              ? 'Lưu trữ luận văn, bài báo mẫu và tài liệu nội bộ ngay trong trình duyệt của bạn với chống trùng lặp SHA-256, chỉ mục BM25 và dấu vân tay SimHash 64-bit. Tự động tham gia đối chiếu đạo văn & tự đạo văn kể cả khi không có Internet.'
              : 'Store theses, papers, and prior works privately in browser IndexedDB with SHA-256 deduplication, BM25 full-text search, and 64-bit SimHash fingerprints. Automatically queried during plagiarism and self-plagiarism scans—even offline.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.html,.htm,.pdf,.docx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileImport(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5" />
            {isVi ? 'Nạp tệp (PDF/DOCX/TXT)' : 'Import File'}
          </button>

          <button
            type="button"
            disabled={docs.length === 0}
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {isVi ? 'Sao lưu JSON' : 'Export Backup'}
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleRestoreBackup(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {isVi ? 'Khôi phục' : 'Restore'}
          </button>
        </div>
      </section>

      {statusMsg && (
        <div
          role="status"
          className="text-xs bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 rounded-lg px-4 py-2.5"
        >
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Add Document Form */}
        <form
          onSubmit={handleAddDocument}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            {isVi ? 'Thêm Tài liệu vào Kho Cục bộ' : 'Index New Local Document'}
          </h3>

          <div className="space-y-2.5 text-xs">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isVi ? 'Tiêu đề tài liệu / luận văn / bài báo' : 'Document / Thesis / Paper Title'}
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder={isVi ? 'Tác giả' : 'Author(s)'}
                className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder={isVi ? 'Năm' : 'Year'}
                className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 items-center">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as LocalRepoDocument['category'])}
                className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs"
              >
                <option value="paper">{isVi ? 'Bài báo khoa học' : 'Scientific Paper'}</option>
                <option value="thesis">{isVi ? 'Khóa luận / Luận văn' : 'Thesis / Dissertation'}</option>
                <option value="report">{isVi ? 'Báo cáo nghiên cứu' : 'Research Report'}</option>
                <option value="self_archive">{isVi ? 'Công trình trước của tôi' : 'My Prior Work'}</option>
                <option value="notes">{isVi ? 'Tài liệu tham khảo nội bộ' : 'Internal Notes'}</option>
              </select>

              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSelfWork}
                  onChange={(e) => setIsSelfWork(e.target.checked)}
                />
                <span>{isVi ? 'Kiểm tra Tự đạo văn' : 'Mark as Self-Work'}</span>
              </label>
            </div>

            <textarea
              rows={7}
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                isVi
                  ? 'Dán nội dung toàn văn (tối thiểu 20 ký tự) để lập chỉ mục cục bộ BM25 + SimHash...'
                  : 'Paste full reference text (20+ chars) to index locally with BM25 + 64-bit SimHash...'
              }
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy || text.trim().length < 20}
            className="w-full py-2.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50 cursor-pointer"
          >
            {isVi ? 'Lập chỉ mục vào IndexedDB (0đ)' : 'Index into Local Repository ($0)'}
          </button>
        </form>

        {/* Right: Search & Indexed Document List */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600 dark:text-slate-300 font-mono">
              {storage
                ? `${storage.documentCount} ${isVi ? 'tài liệu' : 'docs'} · ${storage.totalWords.toLocaleString()} ${isVi ? 'từ' : 'words'} · ${(storage.usageBytes / 1024).toFixed(1)} KB (${storage.backend})`
                : 'Loading…'}
            </div>
            {docs.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await clearLocalRepo();
                  await refreshRepo();
                  setStatusMsg(isVi ? 'Đã xóa toàn bộ Kho Tri thức Cục bộ.' : 'Cleared Local Repository.');
                }}
                className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                {isVi ? 'Xóa toàn bộ kho' : 'Clear Repository'}
              </button>
            )}
          </div>

          {/* Live BM25 + SimHash Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isVi
                  ? 'Tìm kiếm tức thì bằng Okapi BM25 + SimHash trong Kho Cục bộ...'
                  : 'Instant Okapi BM25 + SimHash search across Local Repository...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          {displayedDocs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              {query.trim()
                ? isVi
                  ? 'Không tìm thấy tài liệu cục bộ phù hợp truy vấn BM25.'
                  : 'No local documents matched your BM25 query.'
                : isVi
                ? 'Kho Tri thức Cục bộ đang trống. Hãy thêm tài liệu ở bên trái hoặc nạp tệp để đối chiếu ngoại tuyến.'
                : 'Local Repository is empty. Add a document on the left or import a file for offline plagiarism checks.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[430px] overflow-y-auto">
              {displayedDocs.map(({ doc, hit }) => (
                <div key={doc.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {doc.title}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                        <span>
                          {doc.author} ({doc.year})
                        </span>
                        <span>·</span>
                        <span className="font-mono">{doc.wordCount} {isVi ? 'từ' : 'words'}</span>
                        <span>·</span>
                        <span className="font-mono">SHA256:{doc.sha256.slice(0, 8)}</span>
                        {doc.isSelfWork && (
                          <span className="text-purple-700 dark:text-purple-400 font-semibold">
                            · {isVi ? 'Tự đạo văn' : 'Self-Work'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {hit && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                          BM25 {hit.bm25Score} · SimHash {hit.simHashSimilarityPercent}%
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${doc.title}`}
                        onClick={async () => {
                          await deleteLocalRepoDoc(doc.id);
                          await refreshRepo();
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{doc.text.slice(0, 220)}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
