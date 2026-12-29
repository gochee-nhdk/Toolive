# Changelog — Academic Integrity Pro

## v2.0.0 — Zero-Cost, Local-First Hybrid High-Performance Upgrade

### Added
- **Zero-Cost Governance Engine (`src/engine/costGovernance.ts`):** 7-tier cost classification, hard pre-flight quota stops, fail-closed blocking of paid/unknown-cost endpoints (including Gemini cloud embeddings, discourse review, OCR, and Google Search Grounding), secret-free audit log, and `/api/cost-governance` + `/api/cost-governance/test-block` routes.
- **Upgraded Local Hybrid Retrieval (`src/engine/hybridRetrievalEngine.ts`):** 64-bit SimHash, Smith–Waterman local sequence alignment, Okapi BM25, Local Zero-Cost Multilingual Semantic Vectorizer (EN↔VI canonical concept space + char 3-grams), and Reciprocal Rank Fusion (RRF).
- **Multi-Layer Local AI Stylometrics (`src/engine/aiDetectionEngine.ts`):** Real LZ77 compression ratio, Zipfian tail ratio, char-trigram self-surprisal proxy, Vietnamese academic compound/discourse specialization, 4 independent sub-detectors, Model Agreement %, and Uncertainty Margin (± pts).
- **Federated Free Open APIs (`src/engine/providers.ts`):** Live zero-cost connectors for DOAJ v3, CERN Zenodo, HAL Open Science, OpenAIRE Graph, Unpaywall DOI OA, and Wikipedia (Vietnamese & English) alongside Crossref, OpenAlex, Semantic Scholar (Dual-Mode), CORE, arXiv, and Europe PMC.
- **Local-First Offline Mode & PWA:** IndexedDB Local Knowledge & Document Repository (`src/utils/localKnowledgeIndex.ts`) with SHA-256 deduplication and BM25+SimHash instant search, pure browser Offline Scan Runner (`src/utils/localScanRunner.ts`), `vite-plugin-pwa` manifest + icons, `PWAInstallButton`, and `OfflineIndicator`.
- **New Workspaces & 16 Quality Gates:** `ZeroCostDashboardView`, `LocalRepositoryView`, QG-15 (Zero-Cost Compliance Gate), QG-16 (Local-First Hybrid Retrieval Gate), expanded Vietnamese genre benchmarks, and transparent Commercial-Reference Methodology Matrix.

### Changed
- Eliminated mandatory Gemini API dependency across `multiAgentPipeline.ts`, `providers.ts`, and `server.ts`.
- Upgraded `SideBySideDiffInspector` and `ScanResultsView` to display SimHash, Smith-Waterman, Local Semantic Vector, BM25, 4 AI sub-detectors, Model Agreement %, Uncertainty Margin, and Zero-Cost Verified badge.

### Preserved (Zero Regression)
- All 25 existing automated tests across plagiarism accuracy, Semantic Scholar Dual-Mode & circuit breaker, Vietnamese/EN↔VI cross-language guard, and security/SSRF defenses remain 100% PASS.
