# Academic Integrity Pro — Advanced Plagiarism, AI Signal & Citation Verification

Full-stack academic integrity analysis platform built with React, TypeScript, Tailwind CSS, Node.js/Express, computational NLP & stylometrics, open scholarly registries, and server-side `@google/genai`.

## Architecture & Modules

| Module | File | Status |
| --- | --- | --- |
| Document Processing, Language Detection, Normalization & Structure Analyzer | `src/engine/documentProcessor.ts` | Verified |
| Plagiarism, Semantic & Cross-Language (EN↔VI) Engine | `src/engine/plagiarismEngine.ts` | Verified |
| Hybrid Multi-Level Stylometric & AI Signal Engine | `src/engine/aiDetectionEngine.ts` | Verified |
| Citation Verification, Style Checker (APA 7/Harvard/IEEE/MLA/Chicago/Vancouver) & Integrity Engine | `src/engine/citationEngine.ts` | Verified |
| Provider Adapter Architecture (Semantic Scholar Dual-Mode, OpenAlex, Crossref, CORE, arXiv, Europe PMC, Gemini) | `src/engine/providers.ts` & `src/engine/semanticScholarClient.ts` | Verified (network-dependent at runtime) |
| 7-Stage Multi-Agent Verification & Disagreement Orchestrator | `src/engine/multiAgentPipeline.ts` | Verified |
| Security & Privacy Engine (SSRF, Magic-Byte Upload, Prompt Injection Isolation, XSS, Log Redaction) | `src/engine/security.ts` | Verified |
| Scientific Benchmark & 14 Quality Gates Engine | `src/engine/benchmarkEngine.ts` | Verified |
| 5-Format Report Exporter (PDF, DOCX, CSV, JSON, HTML) | `src/utils/reportExporter.ts` | Verified |
| Express + Vite Full-Stack REST Server | `server.ts` | Verified |

## Configuration & Secrets

Configure secrets via AI Studio **Settings → Secrets** or environment variables (see `.env.example`):

- `GEMINI_API_KEY`: Server-side only; used when External API Consent is enabled for `gemini-embedding-2` semantic vectors, `gemini-helium` Google Search Grounding, secondary discourse review (`store: false`), and scanned-PDF OCR.
- `SEMANTIC_SCHOLAR_API_KEY`: **Optional (Dual-Mode)**. When omitted, the app automatically operates in **Public Mode** using unauthenticated Semantic Scholar Academic Graph API v1 endpoints (`/graph/v1/paper/search`, `/graph/v1/paper/DOI:...`, `/graph/v1/paper/batch`). When configured, the server automatically switches to **Authenticated Mode** via the `x-api-key` header.
- Built-in resilience controls for Semantic Scholar: **Rate Limiting**, **TTL Request Caching**, **Batch Processing**, **In-Flight Request Deduplication**, **Exponential Backoff**, **Circuit Breaker**, and **Graceful Degradation** to **Crossref**, **OpenAlex**, and **CORE**.
- `CROSSREF_MAILTO`, `OPENALEX_API_KEY`, `CORE_API_KEY`: Optional keys to raise public rate limits on fallback registries.

## Known Technical Limitations & Honest Scope Boundaries

1. **Proprietary Closed Databases**: The platform does **not** have access to Turnitin, iThenticate, Scopus, Web of Science, or paywalled publisher full-text vaults. External checks inspect legal open metadata, abstracts, open preprints, and Google Search snippets—or full text of documents explicitly uploaded by the user.
2. **Semantic Scholar Public Mode Limits**: Public unauthenticated endpoints share IP-based rate quotas and may return HTTP `429` during peak traffic. When rate-limited or unavailable, the circuit breaker trips and automatically degrades to Crossref, OpenAlex, and CORE while disclosing exact provider coverage in the report.
3. **AI Signal Calibration**: The AI detector outputs an **uncalibrated Stylometric AI Signal Score (0–100)**, not a calibrated authorship probability, and omits token-level perplexity because white-box next-token log-probabilities are not locally available. It must never be used as the sole basis for academic misconduct sanctions.
4. **Live External Registries**: DOI/retraction verification and web grounding require explicit user consent (Private Scan Mode off) and outbound internet connectivity.

## Running Tests & Build

```bash
npm test        # Runs unit, security, pipeline, and benchmark tests via tsx --test
npm run lint    # Runs TypeScript type checking (tsc --noEmit)
npm run build   # Builds production bundle into dist/
npm start       # Serves production app on port 3000
```
