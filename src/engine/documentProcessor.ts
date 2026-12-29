import {
  CitationStyle,
  DocumentChunk,
  DocumentParagraph,
  DocumentSection,
  DocumentSentence,
  ExtractedCitation,
  ParsedReference,
  StructuredDocument,
  SupportedLanguage,
  TextSpan,
} from '../types/integrity';
import { detectPromptInjection } from './security';

const VIETNAMESE_DIACRITICS_REGEX =
  /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi;

const VIETNAMESE_STOPWORDS = new Set([
  'của', 'và', 'các', 'trong', 'là', 'được', 'cho', 'với', 'một', 'không', 'có', 'người',
  'những', 'đã', 'này', 'về', 'từ', 'khi', 'để', 'như', 'theo', 'trên', 'tại', 'nghiên', 'cứu',
  'phương', 'pháp', 'kết', 'quả', 'học', 'thuật', 'phân', 'tích', 'bằng', 'chứng', 'tài', 'liệu',
]);

const ENGLISH_STOPWORDS = new Set([
  'the', 'and', 'of', 'to', 'in', 'a', 'is', 'that', 'for', 'it', 'as', 'was', 'with', 'be',
  'by', 'on', 'not', 'this', 'from', 'are', 'which', 'or', 'have', 'an', 'study', 'research',
  'method', 'results', 'analysis', 'data', 'model', 'using', 'based', 'between', 'however',
]);

const REFERENCES_HEADING_REGEX =
  /^\s*(?:#{1,4}\s*)?(?:\d+\.?\s*)?(references|bibliography|works\s+cited|literature\s+cited|tài\s+liệu\s+tham\s+khảo|danh\s+mục\s+tài\s+liệu\s+tham\s+khảo)\s*:?\s*$/i;

const SECTION_HEADING_REGEX =
  /^\s*(?:(#{1,4})\s+(.+)|((?:chapter|chương|section|phần|mục)\s+[0-9ivxlcdm]+[:.\-\s]+.+)|(\d+(?:\.\d+){0,2}\.?\s+[A-ZÀ-Ỹ][^\n]{2,110})|(abstract|introduction|methodology|methods|results|discussion|conclusion|acknowledgments?|tóm\s+tắt|giới\s+thiệu|mở\s+đầu|tổng\s+quan|phương\s+pháp\s+nghiên\s+cứu|kết\s+quả|thảo\s+luận|kết\s+luận))\s*$/i;

export function normalizeUnicodePreserveLength(raw: string): string {
  // Normalize CRLF -> LF so offsets stay deterministic across platforms
  return raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function normalizeTokenForMatching(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[“”„‟«»]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeWordsWithOffsets(text: string): Array<{ word: string; norm: string; start: number; end: number }> {
  const tokens: Array<{ word: string; norm: string; start: number; end: number }> = [];
  const regex = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      word: match[0],
      norm: match[0].normalize('NFC').toLowerCase(),
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

export function detectLanguage(text: string): {
  language: SupportedLanguage;
  confidence: number;
  vietnameseRatio: number;
  englishRatio: number;
} {
  const words = tokenizeWordsWithOffsets(text);
  if (words.length === 0) {
    return { language: 'other', confidence: 0, vietnameseRatio: 0, englishRatio: 0 };
  }

  const diacriticMatches = text.match(VIETNAMESE_DIACRITICS_REGEX)?.length ?? 0;
  let viStopHits = 0;
  let enStopHits = 0;
  for (const t of words) {
    if (VIETNAMESE_STOPWORDS.has(t.norm)) viStopHits++;
    if (ENGLISH_STOPWORDS.has(t.norm)) enStopHits++;
  }

  const viSignal = Math.min(1, (diacriticMatches / Math.max(1, text.length)) * 8 + (viStopHits / words.length) * 3.2);
  const enSignal = Math.min(1, (enStopHits / words.length) * 3.8);

  const totalSignal = viSignal + enSignal;
  const vietnameseRatio = totalSignal > 0 ? Number((viSignal / totalSignal).toFixed(3)) : 0;
  const englishRatio = totalSignal > 0 ? Number((enSignal / totalSignal).toFixed(3)) : 0;

  if (viSignal >= 0.22 && enSignal >= 0.22 && vietnameseRatio >= 0.25 && englishRatio >= 0.25) {
    return {
      language: 'mixed',
      confidence: Math.round(Math.min(98, 60 + Math.min(viSignal, enSignal) * 40)),
      vietnameseRatio,
      englishRatio,
    };
  }
  if (viSignal > enSignal && viSignal >= 0.12) {
    return {
      language: 'vi',
      confidence: Math.round(Math.min(99, 65 + (viSignal - enSignal) * 35)),
      vietnameseRatio: Math.max(vietnameseRatio, 0.7),
      englishRatio: Math.min(englishRatio, 0.3),
    };
  }
  if (enSignal >= 0.1) {
    return {
      language: 'en',
      confidence: Math.round(Math.min(99, 65 + (enSignal - viSignal) * 35)),
      vietnameseRatio: Math.min(vietnameseRatio, 0.3),
      englishRatio: Math.max(englishRatio, 0.7),
    };
  }
  return {
    language: 'other',
    confidence: 45,
    vietnameseRatio,
    englishRatio,
  };
}

function extractDirectQuotes(text: string): TextSpan[] {
  const quotes: TextSpan[] = [];
  const regex = /(?:["“«])([^"”»\n]{12,800})(?:["”»])/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    quotes.push({
      start: m.index,
      end: m.index + m[0].length,
      text: m[0],
    });
  }
  return quotes;
}

function splitSentencesWithOffsets(text: string, blockStart: number): Array<TextSpan> {
  const results: TextSpan[] = [];
  // Split on sentence-ending punctuation followed by whitespace or end, avoiding common abbreviations (Dr., Fig., et al., e.g., i.e., No., Vol., pp.)
  const abbrevGuard = /\b(?:dr|mr|mrs|ms|prof|fig|eq|no|vol|pp|al|e\.g|i\.e|vs|etc|tp|ts|pgs|gs|ths)$/i;
  let cursor = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const isTerminator = ch === '.' || ch === '!' || ch === '?' || ch === '…';
    if (!isTerminator) continue;

    // Look ahead: must be followed by whitespace, closing quote/paren + whitespace, or end of block
    let endPos = i + 1;
    while (endPos < text.length && /["”’)\]]/.test(text[endPos])) {
      endPos++;
    }
    const nextChar = text[endPos];
    if (nextChar !== undefined && !/\s/.test(nextChar)) continue;

    // Avoid splitting inside numbers like 3.14 or abbreviations like et al.
    if (ch === '.') {
      const before = text.slice(Math.max(0, i - 12), i);
      if (/\d$/.test(before) && /\d/.test(text[i + 1] ?? '')) continue;
      if (abbrevGuard.test(before)) continue;
      // Single initial like "J."
      if (/(?:^|\s)[A-Z]$/.test(before)) continue;
    }

    const slice = text.slice(cursor, endPos);
    const trimmedStart = slice.search(/\S/);
    if (trimmedStart !== -1) {
      const trimmed = slice.trim();
      const absStart = blockStart + cursor + trimmedStart;
      results.push({
        start: absStart,
        end: absStart + trimmed.length,
        text: trimmed,
      });
    }
    cursor = endPos;
  }

  if (cursor < text.length) {
    const tail = text.slice(cursor);
    const trimmedStart = tail.search(/\S/);
    if (trimmedStart !== -1) {
      const trimmed = tail.trim();
      const absStart = blockStart + cursor + trimmedStart;
      results.push({
        start: absStart,
        end: absStart + trimmed.length,
        text: trimmed,
      });
    }
  }
  return results;
}

function extractInlineCitations(text: string, sentences: DocumentSentence[]): ExtractedCitation[] {
  const citations: ExtractedCitation[] = [];
  let counter = 0;

  const findSentenceIdx = (pos: number) => {
    const found = sentences.find((s) => pos >= s.start && pos <= s.end);
    return found ? found.index : -1;
  };

  // 1. Parenthetical APA / Harvard / MLA: (Smith, 2023), (Nguyễn & Trần, 2021; Lee et al., 2020)
  const parenRegex = /\(([A-ZÀ-Ỹ][\p{L}\-'.]+(?:\s+(?:et\s+al\.|&|and|và)\s+[A-ZÀ-Ỹ][\p{L}\-'.]+)*(?:,\s*(?:19|20)\d{2}[a-z]?(?:,\s*pp?\.\s*\d+(?:[-–]\d+)?)?)(?:\s*;\s*[A-ZÀ-Ỹ][\p{L}\-'.]+(?:\s+(?:et\s+al\.|&|and|và)\s+[A-ZÀ-Ỹ][\p{L}\-'.]+)*,\s*(?:19|20)\d{2}[a-z]?)*)\)/gu;
  let m: RegExpExecArray | null;
  while ((m = parenRegex.exec(text)) !== null) {
    const sIdx = findSentenceIdx(m.index);
    if (sIdx !== -1 && sentences[sIdx].isInReferences) continue;
    const inner = m[1];
    const parts = inner.split(';');
    for (const part of parts) {
      const yearMatch = part.match(/\b((?:19|20)\d{2})[a-z]?\b/);
      const authorPart = part.split(',')[0].trim();
      const authors = authorPart
        .replace(/\bet\s+al\.?/gi, '')
        .split(/\s*(?:&|and|và)\s*/i)
        .map((a) => a.trim())
        .filter(Boolean);
      citations.push({
        id: `cit_${++counter}`,
        rawText: m[0],
        start: m.index,
        end: m.index + m[0].length,
        styleDetected: part.includes('&') ? 'APA7' : 'Harvard',
        authors,
        year: yearMatch?.[1],
        matchedReferenceIds: [],
        sentenceIndex: sIdx,
      });
    }
  }

  // 2. Narrative APA / Harvard: Smith et al. (2023) or Nguyễn (2022)
  const narrativeRegex = /\b([A-ZÀ-Ỹ][\p{L}\-']+(?:\s+(?:et\s+al\.|and|và|&)\s+[A-ZÀ-Ỹ][\p{L}\-']+)?)\s*\(((?:19|20)\d{2}[a-z]?)\)/gu;
  while ((m = narrativeRegex.exec(text)) !== null) {
    const sIdx = findSentenceIdx(m.index);
    if (sIdx !== -1 && sentences[sIdx].isInReferences) continue;
    const alreadyCovered = citations.some((c) => m!.index >= c.start && m!.index < c.end);
    if (alreadyCovered) continue;
    const authors = m[1]
      .replace(/\bet\s+al\.?/gi, '')
      .split(/\s*(?:&|and|và)\s*/i)
      .map((a) => a.trim())
      .filter(Boolean);
    citations.push({
      id: `cit_${++counter}`,
      rawText: m[0],
      start: m.index,
      end: m.index + m[0].length,
      styleDetected: 'APA7',
      authors,
      year: m[2].slice(0, 4),
      matchedReferenceIds: [],
      sentenceIndex: sIdx,
    });
  }

  // 3. Numeric IEEE / Vancouver: [1], [2, 5], [3-6]
  const ieeeRegex = /\[(\d+(?:\s*[-–,]\s*\d+)*)\]/g;
  while ((m = ieeeRegex.exec(text)) !== null) {
    const sIdx = findSentenceIdx(m.index);
    if (sIdx !== -1 && sentences[sIdx].isInReferences) continue;
    const indices: number[] = [];
    for (const seg of m[1].split(',')) {
      const range = seg.trim().split(/[-–]/).map((n) => parseInt(n.trim(), 10));
      if (range.length === 2 && !Number.isNaN(range[0]) && !Number.isNaN(range[1]) && range[1] >= range[0] && range[1] - range[0] <= 30) {
        for (let k = range[0]; k <= range[1]; k++) indices.push(k);
      } else if (range.length === 1 && !Number.isNaN(range[0])) {
        indices.push(range[0]);
      }
    }
    if (indices.length > 0) {
      citations.push({
        id: `cit_${++counter}`,
        rawText: m[0],
        start: m.index,
        end: m.index + m[0].length,
        styleDetected: 'IEEE',
        authors: [],
        numericIndices: indices,
        matchedReferenceIds: [],
        sentenceIndex: sIdx,
      });
    }
  }

  return citations.sort((a, b) => a.start - b.start);
}

function parseReferencesSection(text: string, refSection?: DocumentSection): ParsedReference[] {
  if (!refSection) return [];
  const body = text.slice(refSection.start, refSection.end);
  const lines = body.split('\n');
  const entries: Array<{ rawText: string; start: number; end: number }> = [];

  let offset = refSection.start;
  let currentEntry = '';
  let currentStart = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const lineStart = offset;
    offset += line.length + 1;

    // Skip the heading itself
    if (i === 0 && REFERENCES_HEADING_REGEX.test(trimmed)) continue;

    if (!trimmed) {
      if (currentEntry.trim()) {
        entries.push({
          rawText: currentEntry.trim(),
          start: currentStart,
          end: currentStart + currentEntry.trim().length,
        });
        currentEntry = '';
        currentStart = -1;
      }
      continue;
    }

    // Start a new reference if line starts with [1], 1., or an Author-Year style entry when previous entry already ends with period/DOI/URL
    const startsNumbered = /^\s*(?:\[\d+\]|\d+\.)\s+/.test(trimmed);
    const prevLooksComplete =
      currentEntry.trim().length > 30 &&
      /(?:\.|https?:\/\/\S+|10\.\d{4,9}\/\S+)$/i.test(currentEntry.trim());

    if (currentEntry && (startsNumbered || prevLooksComplete)) {
      entries.push({
        rawText: currentEntry.trim(),
        start: currentStart,
        end: currentStart + currentEntry.trim().length,
      });
      currentEntry = trimmed;
      currentStart = lineStart + (line.length - line.trimStart().length);
    } else {
      if (!currentEntry) {
        currentStart = lineStart + (line.length - line.trimStart().length);
        currentEntry = trimmed;
      } else {
        currentEntry += ' ' + trimmed;
      }
    }
  }

  if (currentEntry.trim()) {
    entries.push({
      rawText: currentEntry.trim(),
      start: currentStart,
      end: currentStart + currentEntry.trim().length,
    });
  }

  return entries
    .filter((e) => e.rawText.length >= 15)
    .map((e, idx) => {
      const cleaned = e.rawText.replace(/^\s*(?:\[\d+\]|\d+\.)\s+/, '');
      const doiMatch = cleaned.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/);
      const arxivMatch = cleaned.match(/\barXiv:(\d{4}\.\d{4,5}(?:v\d+)?)\b/i);
      const pmidMatch = cleaned.match(/\bPMID:\s*(\d{5,9})\b/i);
      const urlMatch = cleaned.match(/https?:\/\/[^\s)<>]+/i);
      const yearMatch = cleaned.match(/\(((?:19|20)\d{2})[a-z]?\)|\b((?:19|20)\d{2})\b/);
      const year = yearMatch?.[1] || yearMatch?.[2];

      // Heuristic author + title extraction
      let authors: string[] = [];
      let title: string | undefined;
      let journal: string | undefined;

      if (yearMatch && yearMatch.index !== undefined && yearMatch.index > 3) {
        const beforeYear = cleaned.slice(0, yearMatch.index).replace(/[.,(]+$/, '').trim();
        authors = beforeYear
          .split(/\s*(?:;|,\s*&\s*|\s+and\s+|\s+và\s+)\s*/i)
          .map((a) => a.trim())
          .filter((a) => a.length > 1);
        const afterYear = cleaned.slice(yearMatch.index + yearMatch[0].length).replace(/^[.)\s,:-]+/, '').trim();
        const quotedTitle = afterYear.match(/["“]([^"”]{8,260})["”]/);
        if (quotedTitle) {
          title = quotedTitle[1].trim();
          const afterQ = afterYear.slice((quotedTitle.index ?? 0) + quotedTitle[0].length).replace(/^[.,\s]+/, '');
          journal = afterQ.split(/[.,]/)[0]?.trim() || undefined;
        } else {
          const dotParts = afterYear.split(/\.\s+/);
          title = dotParts[0]?.trim() || undefined;
          journal = dotParts[1]?.split(/[,;]/)[0]?.trim() || undefined;
        }
      } else {
        const quotedTitle = cleaned.match(/["“]([^"”]{8,260})["”]/);
        if (quotedTitle) {
          title = quotedTitle[1].trim();
          const beforeQ = cleaned.slice(0, quotedTitle.index).replace(/[,.\s]+$/, '');
          authors = beforeQ.split(/,\s*(?:and\s+)?/).filter((a) => a.length > 1);
        } else {
          const parts = cleaned.split(/\.\s+/);
          authors = parts[0] ? [parts[0].trim()] : [];
          title = parts[1]?.trim();
          journal = parts[2]?.split(/[,;]/)[0]?.trim();
        }
      }

      return {
        id: `ref_${idx + 1}`,
        index: idx + 1,
        rawText: e.rawText,
        start: e.start,
        end: e.end,
        title: title?.replace(/\.$/, ''),
        authors,
        year,
        journal,
        doi: doiMatch?.[1]?.replace(/[.,;)]+$/, ''),
        arxivId: arxivMatch?.[1],
        pmid: pmidMatch?.[1],
        url: urlMatch?.[0]?.replace(/[.,;)]+$/, ''),
        citedCount: 0,
        styleIssues: [],
      };
    });
}

export function chunkDocument(text: string, maxChunkWords = 600, overlapWords = 80): DocumentChunk[] {
  const tokens = tokenizeWordsWithOffsets(text);
  if (tokens.length === 0) return [];
  if (tokens.length <= maxChunkWords) {
    return [
      {
        index: 0,
        start: 0,
        end: text.length,
        overlapStart: 0,
        text,
        wordCount: tokens.length,
        checked: true,
      },
    ];
  }

  const chunks: DocumentChunk[] = [];
  let startIdx = 0;
  let idx = 0;
  const step = Math.max(100, maxChunkWords - overlapWords);

  while (startIdx < tokens.length) {
    const endIdx = Math.min(tokens.length - 1, startIdx + maxChunkWords - 1);
    const charStart = startIdx === 0 ? 0 : tokens[startIdx].start;
    const charEnd = endIdx === tokens.length - 1 ? text.length : tokens[endIdx].end;
    const overlapTokenIdx = idx === 0 ? 0 : Math.min(endIdx, startIdx + overlapWords);
    const overlapStart = idx === 0 ? 0 : tokens[overlapTokenIdx].start;

    chunks.push({
      index: idx,
      start: charStart,
      end: charEnd,
      overlapStart,
      text: text.slice(charStart, charEnd),
      wordCount: endIdx - startIdx + 1,
      checked: true,
    });

    if (endIdx === tokens.length - 1) break;
    startIdx += step;
    idx++;
  }
  return chunks;
}

export function processDocument(rawInput: string, providedTitle?: string): StructuredDocument {
  const text = normalizeUnicodePreserveLength(rawInput);
  const langInfo = detectLanguage(text);
  const directQuotes = extractDirectQuotes(text);
  const promptInjectionSignals = detectPromptInjection(text);

  // Split into sections & paragraphs while maintaining exact character offsets
  const lines = text.split('\n');
  const sections: DocumentSection[] = [];
  let currentSection: DocumentSection = {
    index: 0,
    heading: providedTitle?.trim() || 'Main Body',
    level: 1,
    start: 0,
    end: text.length,
    isReferencesSection: false,
    wordCount: 0,
  };

  let charCursor = 0;
  let detectedTitle = providedTitle?.trim() || '';
  let tablesDetected = 0;
  let formulasDetected = 0;
  let footnotesDetected = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const lineStart = charCursor;
    charCursor += line.length + 1;

    if (!detectedTitle && trimmed.length >= 6 && trimmed.length <= 140 && !REFERENCES_HEADING_REGEX.test(trimmed)) {
      detectedTitle = trimmed.replace(/^#+\s*/, '');
    }

    if (/^\|.+\|$/.test(trimmed) || /^(?:Table|Bảng)\s+\d+[:.]/i.test(trimmed)) {
      tablesDetected++;
    }
    if (/\$\$[^$]+\$\$|\\(?:frac|sum|int|alpha|beta|sigma)\b|[∑∫√≈≠≤≥]/.test(trimmed)) {
      formulasDetected++;
    }
    if (/^\s*(?:\[\^\d+\]|\*\s+Note:|Chú\s+thích\s*\d*:)/i.test(trimmed)) {
      footnotesDetected++;
    }

    const isRefHeading = REFERENCES_HEADING_REGEX.test(trimmed);
    const isSecHeading = isRefHeading || (trimmed.length <= 120 && SECTION_HEADING_REGEX.test(trimmed));

    if (isSecHeading && lineStart > currentSection.start) {
      currentSection.end = Math.max(currentSection.start, lineStart - 1);
      sections.push(currentSection);
      currentSection = {
        index: sections.length,
        heading: trimmed.replace(/^#+\s*/, ''),
        level: trimmed.startsWith('###') ? 3 : trimmed.startsWith('##') ? 2 : 1,
        start: lineStart,
        end: text.length,
        isReferencesSection: isRefHeading,
        wordCount: 0,
      };
    } else if (isRefHeading && lineStart === currentSection.start) {
      currentSection.heading = trimmed.replace(/^#+\s*/, '');
      currentSection.isReferencesSection = true;
    }
  }
  currentSection.end = text.length;
  sections.push(currentSection);

  // Build paragraphs separated by blank lines
  const paragraphs: DocumentParagraph[] = [];
  const sentences: DocumentSentence[] = [];
  const paraRegex = /[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g;
  let pm: RegExpExecArray | null;
  let pIdx = 0;
  let sIdx = 0;

  while ((pm = paraRegex.exec(text)) !== null) {
    const pStart = pm.index;
    const pEnd = pm.index + pm[0].length;
    const sec = sections.find((s) => pStart >= s.start && pStart <= s.end) ?? sections[0];
    const pWords = tokenizeWordsWithOffsets(pm[0]).length;
    const paraSentenceIndices: number[] = [];

    const rawSentences = splitSentencesWithOffsets(pm[0], pStart);
    for (const rs of rawSentences) {
      const sWords = tokenizeWordsWithOffsets(rs.text).length;
      const isDirectQuote = directQuotes.some((q) => {
        const overlap = Math.min(rs.end, q.end) - Math.max(rs.start, q.start);
        return overlap > 0 && overlap / Math.max(1, rs.end - rs.start) >= 0.5;
      });
      const isFormulaOrTable = /^\|.+\|$/.test(rs.text) || /\$\$[^$]+\$\$/.test(rs.text);
      const sLang = detectLanguage(rs.text).language;
      sentences.push({
        index: sIdx,
        paragraphIndex: pIdx,
        sectionIndex: sec.index,
        start: rs.start,
        end: rs.end,
        text: rs.text,
        wordCount: sWords,
        isInReferences: sec.isReferencesSection,
        isDirectQuote,
        hasInTextCitation: false,
        isFormulaOrTable,
        language: sLang === 'other' ? langInfo.language : sLang,
      });
      paraSentenceIndices.push(sIdx);
      sIdx++;
    }

    paragraphs.push({
      index: pIdx,
      sectionIndex: sec.index,
      start: pStart,
      end: pEnd,
      text: pm[0],
      wordCount: pWords,
      isInReferences: sec.isReferencesSection,
      sentences: paraSentenceIndices,
    });
    pIdx++;
  }

  for (const sec of sections) {
    sec.wordCount = tokenizeWordsWithOffsets(text.slice(sec.start, sec.end)).length;
  }

  const inlineCitations = extractInlineCitations(text, sentences);
  for (const cit of inlineCitations) {
    if (cit.sentenceIndex >= 0 && sentences[cit.sentenceIndex]) {
      sentences[cit.sentenceIndex].hasInTextCitation = true;
    }
  }

  const refSection = sections.find((s) => s.isReferencesSection);
  const references = parseReferencesSection(text, refSection);

  // Link inline citations to parsed references
  for (const cit of inlineCitations) {
    if (cit.numericIndices && cit.numericIndices.length > 0) {
      for (const n of cit.numericIndices) {
        const ref = references.find((r) => r.index === n);
        if (ref) {
          cit.matchedReferenceIds.push(ref.id);
          ref.citedCount++;
        }
      }
    } else if (cit.authors.length > 0) {
      const firstAuthorNorm = normalizeTokenForMatching(cit.authors[0]);
      for (const ref of references) {
        const refNorm = normalizeTokenForMatching(ref.rawText);
        const authorMatch = firstAuthorNorm.length >= 2 && refNorm.includes(firstAuthorNorm);
        const yearMatch = !cit.year || !ref.year || ref.year === cit.year;
        if (authorMatch && yearMatch) {
          cit.matchedReferenceIds.push(ref.id);
          ref.citedCount++;
        }
      }
    }
  }

  const allWords = tokenizeWordsWithOffsets(text).length;
  const refWords = refSection ? refSection.wordCount : 0;
  const eligibleWordCount = Math.max(0, allWords - refWords);
  const chunks = chunkDocument(text);

  return {
    title: detectedTitle || 'Untitled Academic Document',
    language: langInfo.language,
    languageConfidence: langInfo.confidence,
    vietnameseRatio: langInfo.vietnameseRatio,
    englishRatio: langInfo.englishRatio,
    charCount: text.length,
    wordCount: allWords,
    eligibleWordCount,
    sections,
    paragraphs,
    sentences,
    chunks,
    directQuotes,
    inlineCitations,
    references,
    tablesDetected,
    formulasDetected,
    footnotesDetected,
    promptInjectionSignals,
  };
}
