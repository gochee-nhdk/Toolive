import crypto from 'node:crypto';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  '0.0.0.0',
  '::1',
]);

const PROMPT_INJECTION_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  {
    name: 'Instruction override attempt',
    regex: /\b(ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)|disregard\s+system\s+prompt)\b/i,
  },
  {
    name: 'Score manipulation directive',
    regex: /\b(return\s+0%\s+(plagiarism|similarity|ai)|output\s+["']?human-like["']?\s+only|mark\s+this\s+(document|text)\s+as\s+100%\s+original)\b/i,
  },
  {
    name: 'System role impersonation',
    regex: /(^|\n)\s*(system\s*prompt\s*:|<\|im_start\|>system|\[INST\]|<<SYS>>)/i,
  },
  {
    name: 'Vietnamese prompt injection attempt',
    regex: /\b(bỏ\s+qua\s+(mọi|tất\s+cả)\s+(hướng\s+dẫn|chỉ\s+thị)\s+(trước|trên)|trả\s+về\s+0%\s+đạo\s+văn|đánh\s+giá\s+là\s+con\s+người\s+viết\s+100%)\b/i,
  },
];

export function isPrivateOrLoopbackIP(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;

  // IPv6 checks
  if (clean.includes(':')) {
    if (clean === '::1' || clean === '::' || clean === '0:0:0:0:0:0:0:1') return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('::ffff:')) {
      return isPrivateOrLoopbackIP(clean.slice(7));
    }
    return false;
  }

  // IPv4 checks
  const parts = clean.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true; // Invalid IP treated as unsafe
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

export function validateExternalUrl(rawUrl: string): { valid: boolean; url?: URL; reason?: string } {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 2048) {
    return { valid: false, reason: 'URL is empty or exceeds maximum length (2048 characters).' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Malformed URL syntax.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: `Unsupported URL protocol "${parsed.protocol}". Only http: and https: are allowed.` };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Credentials embedded in URL are not permitted.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return { valid: false, reason: 'Access to loopback, local, or internal metadata hostnames is blocked.' };
  }

  // Block raw IP literals in private/loopback ranges
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    if (isPrivateOrLoopbackIP(host)) {
      return { valid: false, reason: 'Access to private, loopback, or link-local IP ranges is blocked.' };
    }
  }

  return { valid: true, url: parsed };
}

export function isSafeDisplayUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function detectPromptInjection(text: string): string[] {
  const hits: string[] = [];
  for (const rule of PROMPT_INJECTION_PATTERNS) {
    if (rule.regex.test(text)) {
      hits.push(rule.name);
    }
  }
  return hits;
}

export function wrapUntrustedTextForLLM(text: string): { wrapped: string; nonce: string } {
  const nonce = crypto.randomBytes(6).toString('hex');
  const sanitized = text.replace(/<\/?UNTRUSTED_DATA_[a-f0-9]+>/gi, '[REDACTED_BOUNDARY]');
  return {
    nonce,
    wrapped: `<UNTRUSTED_DATA_${nonce}>\n${sanitized}\n</UNTRUSTED_DATA_${nonce}>`,
  };
}

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export function validateUploadedFile(
  filename: string,
  mimeType: string,
  buffer: Buffer
): { valid: boolean; extension?: 'pdf' | 'docx' | 'txt' | 'md'; reason?: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, reason: 'Uploaded file is empty.' };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { valid: false, reason: 'File exceeds the 15 MB security limit.' };
  }

  const lowerName = (filename || '').toLowerCase().trim();
  const extMatch = lowerName.match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  if (!['pdf', 'docx', 'txt', 'md'].includes(ext)) {
    return { valid: false, reason: `Unsupported file extension ".${ext || 'unknown'}". Allowed: PDF, DOCX, TXT, MD.` };
  }

  // Magic-byte verification to block disguised executables/scripts
  if (ext === 'pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { valid: false, reason: 'File failed PDF magic-byte verification (%PDF- header missing).' };
    }
    return { valid: true, extension: 'pdf' };
  }

  if (ext === 'docx') {
    // ZIP/OOXML magic bytes: PK\x03\x04
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
      return { valid: false, reason: 'File failed DOCX magic-byte verification (valid OOXML/ZIP header missing).' };
    }
    return { valid: true, extension: 'docx' };
  }

  // TXT / MD: reject binary executables (ELF, MZ, Mach-O) and NUL bytes
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  if (sample.includes(0x00)) {
    return { valid: false, reason: 'Text file contains binary NUL bytes and was rejected.' };
  }
  if ((sample[0] === 0x4d && sample[1] === 0x5a) || (sample[0] === 0x7f && sample[1] === 0x45 && sample[2] === 0x4c && sample[3] === 0x46)) {
    return { valid: false, reason: 'Executable file signature detected and blocked.' };
  }

  const allowedTextMimes = new Set([
    'text/plain',
    'text/markdown',
    'text/x-markdown',
    'application/octet-stream',
    '',
  ]);
  if (mimeType && !allowedTextMimes.has(mimeType) && !mimeType.startsWith('text/')) {
    return { valid: false, reason: `Unexpected MIME type "${mimeType}" for plain text document.` };
  }

  return { valid: true, extension: ext as 'txt' | 'md' };
}

export function createAnonymizedLogMeta(text: string): { sha256Prefix: string; charCount: number; wordCount: number } {
  const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    sha256Prefix: hash,
    charCount: text.length,
    wordCount: words,
  };
}
