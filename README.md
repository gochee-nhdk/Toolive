# Academic Integrity Pro — v2.0.0 (Zero-Cost, Local-First Hybrid Edition)

**Academic Integrity Pro** is a **Zero-Cost ($0.00 mandatory API cost), Open-Source, Local-First, Privacy-First, Evidence-Based** academic integrity, plagiarism, cross-language (EN↔VI), AI stylometric signal, and citation verification web application.

> **Zero-Cost Honesty Disclosure:** "$0.00 Zero-Cost" strictly means **$0.00 mandatory API fees, $0.00 cloud AI subscriptions, $0.00 license fees, and zero credit card requirements**. Local electricity, personal computer hardware, and your own Internet connection are not included.

---

## 1. Key Capabilities & Upgraded Architecture

1. **Zero-Cost Governance Engine (`src/engine/costGovernance.ts`)**
   - Classifies every internal engine and external provider (`LOCAL_FREE`, `OPEN_SOURCE_LOCAL`, `PUBLIC_FREE_API`, `FREE_TIER_WITH_LIMITS`, `PAID_SERVICE`, `UNKNOWN_COST`, `UNAVAILABLE`).
   - Enforces **fail-closed pre-flight authorization**: paid and unknown-cost endpoints (`google_search_grounding`, `gemini_embeddings`, `gemini_discourse_review`, `gemini_ocr`, or any unlisted provider) are **hard-blocked BEFORE any network request** is dispatched.
   - Enforces daily & per-minute hard quota stops for free public APIs with a live secret-free Audit Log.

2. **Upgraded Local Hybrid Plagiarism & Cross-Language Retrieval Engine**
   - Runs **100% locally at $0.00**: **Rabin–Karp**, **Winnowing**, **MinHash/LSH**, **64-bit SimHash**, **Smith–Waterman local sequence alignment**, **Okapi BM25**, **Local Zero-Cost Multilingual Semantic Vectorizer (EN↔VI concept bridge + char 3-grams)**, **Reciprocal Rank Fusion (RRF)**, **Token LCS**, **Edit Distance**, **Vietnamese diacritic-folding**, and **non-overlapping union word coverage**.
   - Prevents same-language VI↔VI false `cross_language` flags while accurately surfacing genuine EN↔VI translation alignments.

3. **Multi-Layer Local AI Signal Engine (EN + VI Specialized)**
   - Combines 4 independent local sub-detectors (**Sentence Rhythm & Burstiness**, **LZ77 Compression & Char-3gram Surprisal**, **Discourse & Formulaic Marker Density**, **Intra-Document Authorship Drift**) with **Model Agreement %** and **Uncertainty Margin (± pts)**.
   - Transparently labeled as an **uncalibrated stylometric signal (0–100)**—never claimed as a calibrated probability or sole proof of academic misconduct. Never fabricates neural LLM perplexity (`perplexityStatus: "not_computed_no_local_lm_logits"`).
   - Built-in Vietnamese & ESL academic false-positive dampening.

4. **Federated Free Open Academic & Web Registries (Zero API Key Required)**
   - Live legal free adapters: **OpenAlex**, **Crossref**, **Semantic Scholar (Dual-Mode Public / optional `x-api-key` + automatic fallback)**, **CORE**, **DOAJ v3**, **Zenodo (CERN)**, **HAL Open Science**, **OpenAIRE Graph**, **arXiv**, **Europe PMC**, **Unpaywall**, **Wikipedia (VI & EN)**.
   - Strict SSRF protection, rate limiting, caching, request deduplication, exponential backoff, circuit breaker, and graceful degradation.

5. **Local-First, Offline Mode & Installable PWA**
   - Browser **IndexedDB Local Knowledge & Document Repository** with **SHA-256 deduplication**, **BM25 + SimHash instant search**, and **portable JSON backup/restore**.
   - **Pure Browser Offline Scan Runner**: runs the full 7-stage pipeline directly inside the browser with zero network calls when offline or when "Browser Local-Only Mode" is enabled.
   - Installable **Progressive Web App (PWA)** via `vite-plugin-pwa` with app-shell offline caching.

6. **Side-by-Side Source Diff Inspector & Complete Vietnamese Localization**
   - Token-level LCS diff, committee verdicts (`pending` / `confirmed` / `acceptable`), local reviewer notes, and 5 localized export formats (**PDF, DOCX, CSV, JSON, HTML**) plus SHA-256 portable audit bundles.

---

## 2. Local Setup Guide (Windows 11, macOS, Linux — $0.00 Cost)

### Prerequisites
- **Node.js 20 LTS or 22 LTS** (free, open-source — download from `https://nodejs.org`)
- No API keys, no Docker, no cloud account, and no credit card required!

### Windows 11 PowerShell Quick Start
```powershell
# 1. Clone or unzip the project folder
cd academic-integrity-pro

# 2. Install open-source dependencies
npm install

# 3. Start local full-stack server on http://localhost:3000
npm run dev

# 4. Run full automated test suite (31 unit & integration tests)
npm test

# 5. Production build
npm run build
```

### Optional Free Environment Variables (`.env`, 100% optional)
- `CROSSREF_MAILTO` — your email for Crossref's free polite pool
- `UNPAYWALL_EMAIL` — your email for Unpaywall's free OA DOI API
- `SEMANTIC_SCHOLAR_API_KEY` — optional free key (runs in **Public Mode** automatically without it)
- `CORE_API_KEY` / `OPENALEX_API_KEY` — optional free tier keys

---

## 3. Open-Source Dependencies & Licenses

| Package / API | Purpose | License / Cost |
| :--- | :--- | :--- |
| React 19, Vite 8, TypeScript, Tailwind CSS v4 | Frontend SPA & styling | MIT ($0) |
| Express 4, Multer, Mammoth, unpdf | Local API server & PDF/DOCX text extraction | MIT / BSD ($0) |
| Lucide React, Recharts, jsPDF, docx | UI icons, charts & local document exports | ISC / MIT ($0) |
| vite-plugin-pwa (Workbox) | Offline PWA service worker & manifest | MIT ($0) |
| OpenAlex, Crossref, S2 Public, CORE, DOAJ, Zenodo, HAL, OpenAIRE, arXiv, Europe PMC, Unpaywall, Wikipedia | Legal free public scholarly/encyclopedia metadata & abstracts | Open / Public APIs ($0) |

---

## 4. Known Technical Limitations (Transparent Disclosure)

1. **Closed Proprietary Corpora:** Academic Integrity Pro **cannot** legally search Turnitin student submission banks, iThenticate, Scopus, Web of Science, or paywalled publisher full-text PDFs unless you legally upload comparison documents into your Local Knowledge Repository. Absence of matches does not prove universal originality.
2. **Scanned / Image-Only PDFs:** Under Zero-Cost Policy, cloud multimodal OCR is blocked. Embedded-text PDFs extract locally via `unpdf`; image-only scans require local OCR (e.g., Tesseract) or direct text pasting.
3. **AI Detection Limits:** Local statistical stylometrics do not run a multi-gigabyte neural LLM to compute token log-probabilities. Scores are transparently reported as uncalibrated indicators with uncertainty margins and must never be used alone for academic penalties.

---

## 5. Requirements Traceability Matrix (RTM)

| Requirement Area | Implementation Evidence | Verification Status |
| :--- | :--- | :--- |
| Zero-Cost Governance & Fail-Closed Guard | `src/engine/costGovernance.ts`, `src/engine/providers.ts`, `/api/cost-governance` | **PASS** (Unit + Live Probe + QG-15) |
| Hybrid Retrieval (SimHash, Smith-Waterman, BM25, Local Semantic, RRF) | `src/engine/hybridRetrievalEngine.ts`, `src/engine/plagiarismEngine.ts` | **PASS** (Unit + QG-16) |
| Multi-Layer Local AI Engine (LZ77, Zipf, 4 Sub-Detectors, Agreement, VI) | `src/engine/aiDetectionEngine.ts`, `src/components/ScanResultsView.tsx` | **PASS** (Unit + Benchmark + Browser) |
| Federated Free Academic APIs (DOAJ, Zenodo, HAL, OpenAIRE, Wiki VI/EN, Unpaywall) | `src/engine/providers.ts`, `server.ts` | **PASS** (Unit + Live S2/Fallback Test) |
| Local Knowledge Repository (IndexedDB) + Offline Runner + PWA | `src/utils/localKnowledgeIndex.ts`, `src/utils/localScanRunner.ts`, `vite.config.ts`, `src/components/LocalRepositoryView.tsx` | **PASS** (Unit + Build + Browser) |
| Zero-Cost Governance Dashboard & Hardware Inspector | `src/components/ZeroCostDashboardView.tsx` | **PASS** (Browser Verified) |
| 16 Quality Gates & Honest Commercial Architecture Matrix | `src/engine/benchmarkEngine.ts`, `src/components/BenchmarkCenterView.tsx` | **PASS** (15 PASS, 1 honest PARTIAL for closed corpora, 0 FAIL) |
| Security & Privacy (SSRF, Prompt Injection, Magic Bytes, Zero Retention) | `src/engine/security.ts`, `server.ts` | **PASS** (Unit + QG-09/QG-10) |
