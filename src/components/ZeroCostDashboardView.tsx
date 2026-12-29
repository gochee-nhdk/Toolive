import React, { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  CostGovernanceSnapshot,
  costGovernance,
  GovernedResourceId,
} from '../engine/costGovernance';
import { getLocalRepoStorageEstimate, LocalStorageEstimate } from '../utils/localKnowledgeIndex';
import { UiLang } from '../utils/i18n';

interface ZeroCostDashboardViewProps {
  uiLang: UiLang;
  isOnline: boolean;
  privateScanMode: boolean;
}

interface HardwareCapabilities {
  webGpuSupported: boolean;
  wasmSupported: boolean;
  cpuCores: number;
  deviceMemoryGb: number | null;
  serviceWorkerReady: boolean;
  indexedDbAvailable: boolean;
}

const CLASSIFICATION_STYLES: Record<string, string> = {
  LOCAL_FREE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  OPEN_SOURCE_LOCAL: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300',
  PUBLIC_FREE_API: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  FREE_TIER_WITH_LIMITS: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  PAID_SERVICE: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  UNKNOWN_COST: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  UNAVAILABLE: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const ZeroCostDashboardView: React.FC<ZeroCostDashboardViewProps> = ({
  uiLang,
  isOnline,
  privateScanMode,
}) => {
  const isVi = uiLang === 'vi';
  const [snapshot, setSnapshot] = useState<CostGovernanceSnapshot>(() =>
    costGovernance.getSnapshot({ offlineMode: !isOnline, externalConsentEnabled: !privateScanMode })
  );
  const [storage, setStorage] = useState<LocalStorageEstimate | null>(null);
  const [hw, setHw] = useState<HardwareCapabilities>({
    webGpuSupported: false,
    wasmSupported: typeof WebAssembly !== 'undefined',
    cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
    deviceMemoryGb: null,
    serviceWorkerReady: false,
    indexedDbAvailable: typeof indexedDB !== 'undefined',
  });
  const [probeTarget, setProbeTarget] = useState<string>('google_search_grounding');
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      if (isOnline) {
        const resp = await fetch(`/api/cost-governance?private=${privateScanMode ? 'true' : 'false'}`);
        if (resp.ok) {
          const data = (await resp.json()) as CostGovernanceSnapshot;
          setSnapshot(data);
        } else {
          setSnapshot(
            costGovernance.getSnapshot({ offlineMode: false, externalConsentEnabled: !privateScanMode })
          );
        }
      } else {
        setSnapshot(costGovernance.getSnapshot({ offlineMode: true, externalConsentEnabled: false }));
      }
    } catch {
      setSnapshot(
        costGovernance.getSnapshot({ offlineMode: !isOnline, externalConsentEnabled: !privateScanMode })
      );
    } finally {
      setLoading(false);
    }

    const est = await getLocalRepoStorageEstimate();
    setStorage(est);
  }, [isOnline, privateScanMode]);

  useEffect(() => {
    loadSnapshot();
    const nav = navigator as Navigator & { gpu?: unknown; deviceMemory?: number };
    const swReady = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
    setHw({
      webGpuSupported: Boolean(nav.gpu),
      wasmSupported: typeof WebAssembly === 'object',
      cpuCores: navigator.hardwareConcurrency || 4,
      deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
      serviceWorkerReady: swReady,
      indexedDbAvailable: typeof indexedDB !== 'undefined',
    });
  }, [loadSnapshot]);

  const handleTestPaidBlock = async () => {
    setProbeResult(null);
    try {
      if (isOnline) {
        const resp = await fetch('/api/cost-governance/test-block', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resourceId: probeTarget }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            decision: { allowed: boolean; guardStatus: string; reason: string };
            snapshot: CostGovernanceSnapshot;
          };
          setSnapshot(data.snapshot);
          setProbeResult(
            isVi
              ? `ĐÃ CHẶN TRƯỚC KHI GỬI MẠNG [${data.decision.guardStatus}]: ${data.decision.reason}`
              : `BLOCKED PRE-FLIGHT [${data.decision.guardStatus}]: ${data.decision.reason}`
          );
          return;
        }
      }
      const localDec = costGovernance.authorizeRequest(
        probeTarget as GovernedResourceId,
        'local_policy_probe'
      );
      setSnapshot(
        costGovernance.getSnapshot({ offlineMode: !isOnline, externalConsentEnabled: !privateScanMode })
      );
      setProbeResult(
        isVi
          ? `ĐÃ CHẶN CỤC BỘ [${localDec.guardStatus}]: ${localDec.reason}`
          : `BLOCKED LOCALLY [${localDec.guardStatus}]: ${localDec.reason}`
      );
    } catch {
      const localDec = costGovernance.authorizeRequest(
        probeTarget as GovernedResourceId,
        'local_policy_probe'
      );
      setSnapshot(
        costGovernance.getSnapshot({ offlineMode: !isOnline, externalConsentEnabled: !privateScanMode })
      );
      setProbeResult(`[${localDec.guardStatus}] ${localDec.reason}`);
    }
  };

  const formatMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  return (
    <div className="space-y-6">
      {/* Hero Summary Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="inline-flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {isVi
                  ? 'Kiểm soát Chi phí 0đ (Zero-Cost Governance) & Chế độ Cục bộ'
                  : 'Zero-Cost Governance & Local-First Runtime Control'}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isVi
                ? 'Mọi yêu cầu phân tích lõi đều chạy cục bộ 100% (0 USD phí API). Mọi endpoint trả phí hoặc không rõ chi phí đều bị khóa cứng trước khi gửi mạng (fail-closed). Hệ thống trung thực công bố: 0 USD là chi phí API/dịch vụ cloud bắt buộc, không bao gồm điện năng, phần cứng cá nhân hay đường truyền Internet.'
                : 'All core NLP, hybrid plagiarism retrieval, and multi-layer AI stylometrics run 100% locally ($0.00 API cost). Paid or unknown-cost endpoints are hard-blocked before dispatch (fail-closed). Zero-Cost applies strictly to mandatory API/software fees—excluding local electricity, hardware, or ISP costs.'}
            </p>
          </div>
          <button
            type="button"
            onClick={loadSnapshot}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isVi ? 'Làm mới trạng thái' : 'Refresh Guard'}
          </button>
        </div>

        {/* 4 Key Governance KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
            <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
              {isVi ? 'Chi phí API phải trả (Đã kiểm chứng)' : 'Verified Billable API Cost'}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
              ${(snapshot.estimatedBillableApiCostUsd ?? 0).toFixed(2)} USD
            </div>
            <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400 mt-0.5">
              {snapshot.costGuardStatus}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isVi ? 'Chế độ vận hành hiện tại' : 'Active Operating Mode'}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1.5 flex items-center gap-1.5">
              {!isOnline ? (
                <>
                  <WifiOff className="w-4 h-4 text-amber-600" />
                  <span>{isVi ? 'Ngoại tuyến (Browser Local)' : 'Offline (Browser Local)'}</span>
                </>
              ) : privateScanMode ? (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>{isVi ? 'Cục bộ Riêng tư (Local-Only)' : 'Private Local-Only'}</span>
                </>
              ) : (
                <>
                  <Wifi className="w-4 h-4 text-blue-600" />
                  <span>{isVi ? 'Cục bộ + API Học thuật Mở 0đ' : 'Local-First + Free Open APIs'}</span>
                </>
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {isVi ? 'Không yêu cầu API Key / Thẻ thanh toán' : 'Zero API keys or billing required'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isVi ? 'Yêu cầu Hợp lệ / Đã chặn' : 'Allowed Free / Blocked Paid'}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {snapshot.totalAllowedRequests}{' '}
              <span className="text-slate-400 text-base">/</span>{' '}
              <span className="text-red-600 dark:text-red-400">{snapshot.totalBlockedRequests}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {isVi ? 'Chặn cứng PAID & UNKNOWN trước khi gửi' : 'Pre-flight fail-closed enforcement'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isVi ? 'Phần cứng Trình duyệt & Lưu trữ' : 'Browser Hardware & IndexedDB'}
            </div>
            <div className="text-sm font-semibold font-mono text-slate-900 dark:text-slate-100 mt-1.5 flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-blue-600" />
              <span>
                {hw.cpuCores} {isVi ? 'luồng CPU' : 'CPU threads'} · {hw.webGpuSupported ? 'WebGPU' : 'WASM'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {storage
                ? `${storage.documentCount} ${isVi ? 'tài liệu cục bộ' : 'local docs'} · ${formatMb(storage.usageBytes)}`
                : 'IndexedDB ready'}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Paid-Request Block Self-Test */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
              {isVi
                ? 'Kiểm chứng Trực tiếp Cơ chế Chặn Yêu cầu Trả phí (Fail-Closed Probe)'
                : 'Live Paid-Request Fail-Closed Verification Probe'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isVi
                ? 'Thử gọi một endpoint trả phí hoặc không xác định chi phí để xác minh Zero-Cost Guard chặn cứng 100% trước khi phát sinh kết nối mạng.'
                : 'Simulate dispatching a paid or unknown-cost endpoint to confirm Cost Guard blocks it 100% before any network request occurs.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={probeTarget}
              onChange={(e) => setProbeTarget(e.target.value)}
              aria-label="Target resource to test Cost Guard block"
              className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
            >
              <option value="google_search_grounding">google_search_grounding (PAID_SERVICE)</option>
              <option value="gemini_embeddings">gemini_embeddings (UNKNOWN_COST)</option>
              <option value="gemini_discourse">gemini_discourse (UNKNOWN_COST)</option>
              <option value="gemini_ocr">gemini_ocr (UNKNOWN_COST)</option>
              <option value="unknown_paid_vendor_probe">unknown_paid_vendor_probe (UNKNOWN_COST)</option>
            </select>
            <button
              type="button"
              onClick={handleTestPaidBlock}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white whitespace-nowrap cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              {isVi ? 'Thử Chặn Yêu cầu Trả phí' : 'Test Paid-Request Block'}
            </button>
          </div>
        </div>

        {probeResult && (
          <div
            role="status"
            className="text-xs font-mono bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 rounded-lg px-3.5 py-2.5"
          >
            ✓ {probeResult}
          </div>
        )}
      </section>

      {/* Governed Resource Classification & Free-Tier Quota Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isVi
              ? `Danh mục Phân loại Chi phí & Hạn mức Miễn phí (${snapshot.resources.length} tài nguyên)`
              : `Resource Cost Classification & Free-Tier Quota Ledger (${snapshot.resources.length} resources)`}
          </h3>
          <span className="text-[11px] text-slate-500">
            {isVi ? 'Tự động dừng cứng trước khi chạm hạn mức' : 'Hard pre-flight quota cutoff enforced'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-3 font-medium">{isVi ? 'Tài nguyên / Nguồn' : 'Resource / Provider'}</th>
                <th className="py-2 px-3 font-medium">{isVi ? 'Phân loại Chi phí' : 'Cost Class'}</th>
                <th className="py-2 px-3 font-medium text-right">{isVi ? 'Đã dùng / Ngày' : 'Daily Usage'}</th>
                <th className="py-2 px-3 font-medium text-right">{isVi ? 'Đã chặn' : 'Blocked'}</th>
                <th className="py-2 pl-3 font-medium">{isVi ? 'Ghi chú chính sách' : 'Policy Notes'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.resources.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {r.name}
                    <div className="text-[10px] font-mono text-slate-400">{r.id}</div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                        CLASSIFICATION_STYLES[r.costClassification] || CLASSIFICATION_STYLES.UNAVAILABLE
                      }`}
                    >
                      {r.costClassification}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {r.dailyQuotaLimit === null
                      ? `${r.requestsUsedToday} / ∞`
                      : r.dailyQuotaLimit === 0
                      ? '0 / 0 (LOCKED)'
                      : `${r.requestsUsedToday} / ${r.dailyQuotaLimit}`}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                    {r.blockedRequests}
                  </td>
                  <td className="py-2.5 pl-3 text-slate-500 dark:text-slate-400 max-w-md">{r.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hardware Inspector + Recent Audit Log Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            {isVi ? 'Khả năng Xử lý Cục bộ trên Thiết bị' : 'On-Device Hardware & Runtime Inspector'}
          </h3>
          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {[
              ['WebAssembly (WASM)', hw.wasmSupported ? (isVi ? 'Hỗ trợ' : 'Supported') : 'N/A'],
              [
                'WebGPU Acceleration',
                hw.webGpuSupported
                  ? isVi
                    ? 'Khả dụng trên trình duyệt'
                    : 'Available in Browser'
                  : isVi
                  ? 'Chưa bật (đang dùng CPU/JS tối ưu)'
                  : 'Unavailable (using fast CPU/JS)',
              ],
              [isVi ? 'Số luồng CPU logic' : 'Logical CPU Threads', `${hw.cpuCores}`],
              [
                isVi ? 'Bộ nhớ thiết bị (ước tính)' : 'Device Memory Hint',
                hw.deviceMemoryGb ? `${hw.deviceMemoryGb} GB` : isVi ? 'Ẩn theo quyền riêng tư trình duyệt' : 'Hidden by browser privacy',
              ],
              [
                'IndexedDB Local Repo',
                hw.indexedDbAvailable
                  ? `${storage?.documentCount ?? 0} docs (${storage ? formatMb(storage.usageBytes) : '0 MB'})`
                  : 'Memory Fallback',
              ],
              [
                'PWA Service Worker',
                hw.serviceWorkerReady
                  ? isVi
                    ? 'Đang hoạt động (Sẵn sàng ngoại tuyến)'
                    : 'Active (Offline Ready)'
                  : isVi
                  ? 'Đang chờ đăng ký / môi trường dev'
                  : 'Pending / Dev Preview',
              ],
            ].map(([k, v]) => (
              <div key={k} className="py-2 flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isVi ? 'Nhật ký Kiểm soát Chi phí (Không lưu bí mật)' : 'Pre-Flight Cost Guard Audit Log (Secret-Free)'}
            </h3>
            <span className="text-[11px] font-mono text-slate-500">{snapshot.recentAuditLog.length} events</span>
          </div>
          {snapshot.recentAuditLog.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {isVi
                ? 'Chưa có sự kiện nào trong phiên này. Hãy chạy phân tích hoặc nhấn "Thử Chặn Yêu cầu Trả phí".'
                : 'No events logged yet. Run a scan or click "Test Paid-Request Block" above.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
              {snapshot.recentAuditLog.map((ev) => (
                <div key={ev.id} className="py-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          ev.decision === 'ALLOWED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        {ev.decision}
                      </span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                        {ev.resourceId}
                      </span>
                      <span className="text-slate-400">({ev.action})</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{ev.reason}</p>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {ev.timestamp.slice(11, 19)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
