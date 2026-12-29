import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import dns from 'node:dns/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import {
  CitationStyle,
  ExclusionOptions,
  ReferenceDocumentInput,
  ScanRequest,
  SourceProviderId,
} from './src/types/integrity';
import { runFullIntegrityPipeline, SYSTEM_VERSION } from './src/engine/multiAgentPipeline';
import { processDocument } from './src/engine/documentProcessor';
import {
  compareDocumentAgainstSources,
  normalizeReferenceInputsToCandidates,
} from './src/engine/plagiarismEngine';
import { evaluateCitationAndIntegrity, ExternalReferenceLookup } from './src/engine/citationEngine';
import {
  computeGeminiEmbeddings,
  ocrScannedPdfWithGemini,
  verifyReferencesBatchExternally,
} from './src/engine/providers';
import { semanticScholarClient } from './src/engine/semanticScholarClient';
import { runScientificBenchmarkSuite } from './src/engine/benchmarkEngine';
import {
  createAnonymizedLogMeta,
  isPrivateOrLoopbackIP,
  MAX_UPLOAD_BYTES,
  validateExternalUrl,
  validateUploadedFile,
} from './src/engine/security';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Simple in-memory sliding-window rate limiter per IP
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMinute: number): express.RequestHandler {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = rateBucket.get(ip);
    if (!entry || now > entry.resetAt) {
      rateBucket.set(ip, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    entry.count++;
    if (entry.count > maxPerMinute) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait briefly before running another scan.',
      });
      return;
    }
    next();
  };
}

const DEFAULT_EXCLUSIONS: ExclusionOptions = {
  excludeReferences: true,
  excludeDirectQuotes: true,
  excludeInTextCitations: false,
  excludeDomainTerminology: false,
  excludeCommonPhrases: true,
  excludeAcademicTemplates: true,
  excludeShortMatchesWords: 8,
  excludedSourceIds: [],
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

function sanitizeExclusions(raw: Partial<ExclusionOptions> | undefined): ExclusionOptions {
  return {
    excludeReferences: Boolean(raw?.excludeReferences ?? DEFAULT_EXCLUSIONS.excludeReferences),
    excludeDirectQuotes: Boolean(raw?.excludeDirectQuotes ?? DEFAULT_EXCLUSIONS.excludeDirectQuotes),
    excludeInTextCitations: Boolean(raw?.excludeInTextCitations ?? DEFAULT_EXCLUSIONS.excludeInTextCitations),
    excludeDomainTerminology: Boolean(raw?.excludeDomainTerminology ?? DEFAULT_EXCLUSIONS.excludeDomainTerminology),
    excludeCommonPhrases: Boolean(raw?.excludeCommonPhrases ?? DEFAULT_EXCLUSIONS.excludeCommonPhrases),
    excludeAcademicTemplates: Boolean(raw?.excludeAcademicTemplates ?? DEFAULT_EXCLUSIONS.excludeAcademicTemplates),
    excludeShortMatchesWords: Math.max(0, Math.min(50, Number(raw?.excludeShortMatchesWords ?? DEFAULT_EXCLUSIONS.excludeShortMatchesWords))),
    excludedSourceIds: Array.isArray(raw?.excludedSourceIds)
      ? raw.excludedSourceIds.filter((x): x is string => typeof x === 'string').slice(0, 100)
      : [],
  };
}

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  // Baseline security headers (keep iframe compatibility in AI Studio by omitting X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // 1. Health & Capability Discovery (never exposes API keys!)
  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    const coreKey = process.env.CORE_API_KEY?.trim();
    const coreApiKeyConfigured = Boolean(coreKey && !/^(your_|my_|placeholder)/i.test(coreKey));
    const s2Status = semanticScholarClient.getStatus();
    res.json({
      status: 'ok',
      version: SYSTEM_VERSION,
      capabilities: {
        geminiConfigured,
        openAcademicProviders: ['openalex', 'crossref', 'semantic_scholar', 'core', 'arxiv', 'europe_pmc'],
        optionalProviders: ['doaj', 'google_search_grounding'],
        semanticScholar: s2Status,
        semanticScholarFallbackChain: ['crossref', 'openalex', 'core'],
        coreApiKeyConfigured,
        supportedUploads: ['pdf', 'docx', 'txt', 'md'],
        privateScanSupported: true,
        serverRetention: 'zero_by_default',
      },
    });
  });

  // 1b. Provider Resilience & Dual-Mode Status Snapshot (no secrets)
  app.get('/api/providers/status', (_req, res) => {
    const s2Status = semanticScholarClient.getStatus();
    res.json({
      semanticScholar: {
        ...s2Status,
        apiKeyOptional: true,
        headerUsedWhenAuthenticated: 'x-api-key',
        fallbackChain: ['crossref', 'openalex', 'core'],
      },
      fallbackProviders: {
        crossref: { access: 'public', politePoolConfigured: Boolean(process.env.CROSSREF_MAILTO) },
        openalex: { access: 'public', apiKeyConfigured: Boolean(process.env.OPENALEX_API_KEY) },
        core: { access: 'public', apiKeyConfigured: Boolean(process.env.CORE_API_KEY) },
      },
    });
  });

  // 2. Full Multi-Agent Integrity Scan
  app.post('/api/scan', rateLimit(30), async (req, res) => {
    try {
      const body = req.body as Partial<ScanRequest>;
      if (!body || typeof body.text !== 'string' || body.text.trim().length < 20) {
        res.status(400).json({ error: 'Please provide at least 20 characters of document text to analyze.' });
        return;
      }
      if (body.text.length > 250_000) {
        res.status(413).json({ error: 'Document exceeds the 250,000-character processing limit.' });
        return;
      }

      const validModes = new Set(['quick', 'deep', 'academic', 'forensic']);
      const scanMode = validModes.has(String(body.scanMode)) ? (body.scanMode as ScanRequest['scanMode']) : 'academic';
      const validProviders = new Set<SourceProviderId>([
        'user_corpus',
        'crossref',
        'openalex',
        'core',
        'arxiv',
        'europe_pmc',
        'doaj',
        'semantic_scholar',
        'google_search_grounding',
      ]);
      const enabledSources: SourceProviderId[] = Array.isArray(body.enabledSources)
        ? body.enabledSources.filter((s): s is SourceProviderId => validProviders.has(s))
        : ['user_corpus', 'openalex', 'crossref'];

      const scanReq: ScanRequest = {
        title: typeof body.title === 'string' ? body.title.slice(0, 180) : undefined,
        text: body.text,
        documentType: body.documentType || 'scientific_paper',
        scanMode,
        citationStyle: (body.citationStyle as CitationStyle) || 'Auto',
        exclusions: sanitizeExclusions(body.exclusions),
        enabledSources,
        privateScanMode: Boolean(body.privateScanMode),
        externalApiConsent: Boolean(body.externalApiConsent) && !Boolean(body.privateScanMode),
        referenceDocuments: Array.isArray(body.referenceDocuments)
          ? body.referenceDocuments.slice(0, 10)
          : [],
      };

      const logMeta = createAnonymizedLogMeta(scanReq.text);
      console.info(
        `[scan] sha256=${logMeta.sha256Prefix} words=${logMeta.wordCount} mode=${scanReq.scanMode} private=${scanReq.privateScanMode}`
      );

      const report = await runFullIntegrityPipeline(scanReq);
      res.json(report);
    } catch (err) {
      console.error('[scan] error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Internal analysis error occurred.',
      });
    }
  });

  // 3. Direct / Cross-Language / Self-Plagiarism Document Comparison
  app.post('/api/compare', rateLimit(40), async (req, res) => {
    try {
      const {
        candidateText,
        candidateTitle,
        referenceDocuments,
        exclusions,
        privateScanMode,
        externalApiConsent,
      } = req.body as {
        candidateText?: string;
        candidateTitle?: string;
        referenceDocuments?: ReferenceDocumentInput[];
        exclusions?: Partial<ExclusionOptions>;
        privateScanMode?: boolean;
        externalApiConsent?: boolean;
      };

      if (!candidateText || candidateText.trim().length < 20) {
        res.status(400).json({ error: 'Candidate document must contain at least 20 characters.' });
        return;
      }
      if (!Array.isArray(referenceDocuments) || referenceDocuments.filter((r) => r.text?.trim().length >= 20).length === 0) {
        res.status(400).json({ error: 'Provide at least one reference document (20+ characters) for comparison.' });
        return;
      }

      const doc = processDocument(candidateText, candidateTitle || 'Candidate Document');
      const candidates = normalizeReferenceInputsToCandidates(referenceDocuments.slice(0, 10));

      let embeddingsMap: Map<string, number[]> | undefined;
      if (!privateScanMode && externalApiConsent) {
        try {
          const sentSamples = doc.sentences.slice(0, 14).map((s) => s.text);
          const refSamples = candidates
            .flatMap((c) => c.text.split(/(?<=[.!?])\s+/).filter((p) => p.trim().length >= 25))
            .slice(0, 14);
          embeddingsMap = await computeGeminiEmbeddings([...sentSamples, ...refSamples]);
        } catch {
          embeddingsMap = undefined;
        }
      }

      const plagiarism = compareDocumentAgainstSources(
        candidateText,
        doc,
        candidates,
        sanitizeExclusions(exclusions),
        embeddingsMap
      );
      plagiarism.sourcesConsulted = [
        {
          provider: 'user_corpus',
          status: 'checked',
          resultsRetrieved: candidates.length,
          scope: 'Full Text (User Corpus)',
        },
      ];

      res.json({
        document: doc,
        plagiarism,
        semanticEmbeddingsUsed: Boolean(embeddingsMap && embeddingsMap.size > 0),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Document comparison failed.' });
    }
  });

  // 4. Dedicated Citation & Reference Checker
  app.post('/api/citations/verify', rateLimit(35), async (req, res) => {
    try {
      const { text, citationStyle, privateScanMode, externalApiConsent } = req.body as {
        text?: string;
        citationStyle?: CitationStyle;
        privateScanMode?: boolean;
        externalApiConsent?: boolean;
      };
      if (!text || text.trim().length < 15) {
        res.status(400).json({ error: 'Provide manuscript text or a reference list to verify.' });
        return;
      }

      // If user pasted ONLY a reference list without a heading, prepend "References\n" so the parser treats lines as references
      const hasRefHeading = /(?:^|\n)\s*(?:#{1,4}\s*)?(?:references|bibliography|tài\s+liệu\s+tham\s+khảo)/i.test(text);
      const processedInput =
        !hasRefHeading && /(?:10\.\d{4,9}\/|^\s*(?:\[\d+\]|\d+\.)\s+[A-ZÀ-Ỹ])/m.test(text)
          ? `References\n${text}`
          : text;

      const doc = processDocument(processedInput, 'Citation Check');
      const lookups = new Map<string, ExternalReferenceLookup>();
      const allowExternal = !privateScanMode && Boolean(externalApiConsent);

      if (allowExternal && doc.references.length > 0) {
        const batchLookups = await verifyReferencesBatchExternally(doc.references.slice(0, 20));
        for (const [id, res] of batchLookups.entries()) lookups.set(id, res);
      }

      const report = evaluateCitationAndIntegrity(doc, citationStyle || 'Auto', lookups, allowExternal);
      res.json({
        document: {
          wordCount: doc.wordCount,
          language: doc.language,
          inlineCitationsCount: doc.inlineCitations.length,
          referencesCount: doc.references.length,
        },
        citations: report,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Citation verification failed.' });
    }
  });

  // 5. Safe In-Memory File Upload & Extraction (PDF, DOCX, TXT, MD + Optional Gemini OCR for Scanned PDFs)
  app.post('/api/upload/extract', rateLimit(30), upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file attached.' });
        return;
      }
      const validation = validateUploadedFile(file.originalname, file.mimetype, file.buffer);
      if (!validation.valid || !validation.extension) {
        res.status(400).json({ error: validation.reason || 'File validation failed.' });
        return;
      }

      const allowOcr = req.body?.allowOcr === 'true' && req.body?.privateScanMode !== 'true';
      let extractedText = '';
      let extractionMethod: string = validation.extension;

      if (validation.extension === 'txt' || validation.extension === 'md') {
        extractedText = file.buffer.toString('utf8');
      } else if (validation.extension === 'docx') {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        extractedText = result.value || '';
      } else if (validation.extension === 'pdf') {
        const pdfProxy = await getDocumentProxy(new Uint8Array(file.buffer));
        const pdfData = await extractText(pdfProxy, { mergePages: true });
        extractedText = (Array.isArray(pdfData.text) ? pdfData.text.join('\n\n') : String(pdfData.text || '')).trim();

        // If scanned/image-only PDF yielded almost no text, run Gemini multimodal OCR only if user consented
        if (extractedText.length < 40) {
          if (allowOcr) {
            extractedText = await ocrScannedPdfWithGemini(file.buffer.toString('base64'));
            extractionMethod = 'pdf_gemini_ocr';
          } else {
            res.status(422).json({
              error:
                'This PDF appears to be scanned or image-based with minimal embedded text. Enable External API Consent (with Private Scan Mode off) to use Multimodal OCR, or paste text directly.',
            });
            return;
          }
        }
      }

      if (!extractedText.trim()) {
        res.status(422).json({ error: 'Could not extract readable text from this file.' });
        return;
      }

      res.json({
        filename: file.originalname,
        extension: validation.extension,
        extractionMethod,
        charCount: extractedText.length,
        text: extractedText.slice(0, 240_000),
        truncated: extractedText.length > 240_000,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'File extraction failed.' });
    }
  });

  // 6. SSRF-Hardened Public URL Document Fetcher
  app.post('/api/fetch-url', rateLimit(20), async (req, res) => {
    try {
      const { url, privateScanMode } = req.body as { url?: string; privateScanMode?: boolean };
      if (privateScanMode) {
        res.status(403).json({ error: 'URL fetching is disabled while Private Scan Mode is active.' });
        return;
      }
      const check = validateExternalUrl(url || '');
      if (!check.valid || !check.url) {
        res.status(400).json({ error: check.reason || 'Invalid URL.' });
        return;
      }

      // Resolve DNS and verify resolved IP is public (mitigates DNS rebinding SSRF)
      const resolved = await dns.lookup(check.url.hostname, { all: true });
      if (resolved.length === 0 || resolved.some((r) => isPrivateOrLoopbackIP(r.address))) {
        res.status(403).json({ error: 'Target hostname resolves to a private, loopback, or restricted IP address.' });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let resp: Response;
      try {
        resp = await fetch(check.url.toString(), {
          signal: controller.signal,
          redirect: 'manual', // Block open-redirect SSRF pivots
          headers: { 'User-Agent': 'AcademicIntegrityPro/1.0 (Legal Public Fetch)' },
        });
      } finally {
        clearTimeout(timer);
      }

      if (resp.status >= 300 && resp.status < 400) {
        res.status(400).json({ error: 'URL returned a redirect. Please supply the final direct document URL.' });
        return;
      }
      if (!resp.ok) {
        res.status(502).json({ error: `Remote server returned HTTP ${resp.status}.` });
        return;
      }

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('text/') && !contentType.includes('application/xhtml') && !contentType.includes('application/json')) {
        res.status(415).json({ error: `Unsupported remote content type "${contentType}". Only HTML/text pages are fetched via URL.` });
        return;
      }

      const raw = (await resp.text()).slice(0, 2_000_000);
      // Strip scripts, styles, and tags safely
      const cleaned = raw
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<[^>]+>/g, '\n')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      res.json({
        url: check.url.toString(),
        charCount: cleaned.length,
        text: cleaned.slice(0, 180_000),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to fetch remote document URL.' });
    }
  });

  // 7. Live Scientific Benchmark & 14 Quality Gates Endpoint
  app.post('/api/benchmarks/run', rateLimit(20), (_req, res) => {
    try {
      const report = runScientificBenchmarkSuite();
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Benchmark execution failed.' });
    }
  });

  // Mount Vite middleware in development or static dist in production
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

// Start server when run directly
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.info(`[Academic Integrity Pro] Server listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
