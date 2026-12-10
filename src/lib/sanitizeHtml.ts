// =============================================================================
// Email HTML sanitizer, privacy image gate & plain-text converter.
//
// Strips active content (<script>, <iframe>, event handlers, javascript: URIs),
// neutralizes dangerous CSS (position:fixed UI spoofing, external url() CSS
// trackers, @import/@font-face), and optionally blocks remote <img>/<video>
// fetches until the user explicitly chooses to load external images.
// =============================================================================

export interface SanitizeHtmlResult {
  html: string;
  hasBlockedImages: boolean;
  unsubscribeUrl: string | null;
}

const UNSAFE_TAGS = /<(script|iframe|object|embed|applet|frame|frameset|form|input|button|textarea|select|option|base|meta|link)\b[^>]*>[\s\S]*?<\/\1>/gi;
const UNSAFE_VOID_TAGS = /<(script|iframe|object|embed|applet|frame|frameset|form|input|button|textarea|select|option|base|meta|link)\b[^>]*\/?>/gi;

function sanitizeCssValue(css: string, blockExternal: boolean): { css: string; blocked: boolean } {
  let blocked = false;
  let cleaned = css
    .replace(/@import\b[^;]+;?/gi, '')
    .replace(/@font-face\s*\{[\s\S]*?\}/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/position\s*:\s*(fixed|sticky)/gi, 'position:relative')
    .replace(/behavior\s*:\s*[^;]+;?/gi, '');

  if (blockExternal) {
    cleaned = cleaned.replace(/url\(\s*(['"]?)\s*(https?:|\/\/)[^)]+\1\s*\)/gi, () => {
      blocked = true;
      return 'none';
    });
  }
  return { css: cleaned, blocked };
}

export function extractEmailAddress(raw: string): string {
  const angle = raw.match(/<([^<>\s]+@[^<>\s]+)>/);
  const candidate = (angle ? angle[1] : raw).trim().toLowerCase();
  return candidate;
}

export function sanitizeEmailHtml(
  rawHtml: string,
  options: { blockExternalImages?: boolean } = {}
): SanitizeHtmlResult {
  const blockExternal = options.blockExternalImages ?? true;
  let hasBlockedImages = false;
  let unsubscribeUrl: string | null = null;

  let clean = rawHtml
    .replace(UNSAFE_TAGS, '')
    .replace(UNSAFE_VOID_TAGS, '')
    // Strip inline event handlers (onclick=, onerror=, etc.)
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Sanitize <style> blocks
  clean = clean.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_m, attrs: string, css: string) => {
    const res = sanitizeCssValue(css, blockExternal);
    if (res.blocked) hasBlockedImages = true;
    return `<style${attrs}>${res.css}</style>`;
  });

  // Sanitize inline style="..." attributes
  clean = clean.replace(/\s+style\s*=\s*(["'])([\s\S]*?)\1/gi, (_m, q: string, css: string) => {
    const res = sanitizeCssValue(css, blockExternal);
    if (res.blocked) hasBlockedImages = true;
    return ` style=${q}${res.css}${q}`;
  });

  // Neutralize dangerous href/src/srcset URI schemes & force safe external link target
  clean = clean.replace(
    /\b(href|src|srcset|poster|background)\s*=\s*(["'])([\s\S]*?)\2/gi,
    (_m, attr: string, q: string, rawVal: string) => {
      const attrLower = attr.toLowerCase();
      const trimmed = rawVal.trim();
      const lower = trimmed.toLowerCase();

      if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
        return `${attrLower}=${q}#${q}`;
      }

      if (attrLower === 'href') {
        if (!unsubscribeUrl && /^https?:\/\//i.test(trimmed) && /unsubscribe|opt-out|optout|manage[-_]?pref/i.test(trimmed)) {
          unsubscribeUrl = trimmed;
        }
        return `href=${q}${trimmed}${q} target="_blank" rel="noopener noreferrer"`;
      }

      if (attrLower === 'srcset') {
        if (blockExternal && /(https?:|\/\/)/i.test(trimmed)) {
          hasBlockedImages = true;
          return `data-blocked-srcset=${q}${trimmed}${q}`;
        }
        return `${attrLower}=${q}${trimmed}${q}`;
      }

      const isRemote = /^https?:\/\//i.test(trimmed) || trimmed.startsWith('//');
      const isCid = lower.startsWith('cid:');
      if (isCid) {
        hasBlockedImages = true;
        return `data-cid-src=${q}${trimmed}${q} alt="[Inline image unavailable without R2 storage]"`;
      }
      if (blockExternal && isRemote) {
        hasBlockedImages = true;
        return `data-blocked-src=${q}${trimmed}${q} src=""`;
      }
      return `${attrLower}=${q}${trimmed}${q}`;
    }
  );

  return { html: clean, hasBlockedImages, unsubscribeUrl };
}

export function htmlToReadableText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const EMAIL_CSP_ALLOWED =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http:; font-src 'none'; media-src 'none'; object-src 'none';";
const EMAIL_CSP_BLOCKED =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; media-src 'none'; object-src 'none';";

export function buildEmailSrcDoc(bodyHtml: string, dark: boolean, blockExternal = true): string {
  const color = dark ? '#e3e3e3' : '#1f1f1f';
  const linkColor = dark ? '#a8c7fa' : '#0b57d0';
  const quoteBorder = dark ? '#444746' : '#c4c7c5';
  const csp = blockExternal ? EMAIL_CSP_BLOCKED : EMAIL_CSP_ALLOWED;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>
  html, body {
    margin: 0; padding: 0;
    background: transparent;
    color: ${color};
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 15px; line-height: 1.6;
    word-break: break-word; overflow-wrap: anywhere;
  }
  a { color: ${linkColor}; }
  img { max-width: 100%; height: auto; }
  pre, code { white-space: pre-wrap; max-width: 100%; overflow-x: auto; }
  blockquote { margin: 0 0 0 12px; padding-left: 12px; border-left: 2px solid ${quoteBorder}; opacity: 0.85; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export function estimateHtmlHeight(html: string): number {
  const breaks = (html.match(/<\/(p|div|li|tr|h[1-6])>|<br\s*\/?>/gi) || []).length;
  const plainLen = html.replace(/<[^>]+>/g, '').length;
  const rows = Math.max(breaks + 2, Math.ceil(plainLen / 65));
  return Math.max(160, Math.min(2600, rows * 25 + 60));
}

export function buildReplyRecipients(
  email: { senderEmail: string; replyTo?: string | null; toRecipients: string[]; ccRecipients: string[]; folder?: string },
  me: string,
  replyAll: boolean
): { to: string[]; cc: string[] } {
  const myAddr = extractEmailAddress(me);
  const isSentFromMe =
    email.folder === 'sent' ||
    (extractEmailAddress(email.senderEmail) === myAddr && !email.replyTo && email.toRecipients.length > 0);

  const baseTo = isSentFromMe
    ? Array.from(new Set(email.toRecipients.map(extractEmailAddress).filter((a) => a && a !== myAddr)))
    : [extractEmailAddress(email.replyTo || email.senderEmail)].filter(Boolean);

  if (baseTo.length === 0 && email.toRecipients.length > 0) {
    baseTo.push(extractEmailAddress(email.toRecipients[0]));
  }
  if (!replyAll) return { to: baseTo, cc: [] };

  const ccSet = new Set<string>();
  for (const addr of [...email.toRecipients, ...email.ccRecipients]) {
    const clean = extractEmailAddress(addr);
    if (clean && clean !== myAddr && !baseTo.includes(clean)) ccSet.add(clean);
  }
  return { to: baseTo, cc: Array.from(ccSet) };
}

export function formatQuoteBlock(email: {
  senderName: string;
  senderEmail: string;
  timestamp: string;
  bodyText: string;
  bodyHtml: string;
}): string {
  const body = email.bodyText || (email.bodyHtml ? htmlToReadableText(email.bodyHtml) : '');
  const quoted = body
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
  return `\n\nOn ${new Date(email.timestamp).toLocaleString()}, ${email.senderName} <${email.senderEmail}> wrote:\n${quoted}`;
}

export function escapeHtmlParagraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((para) => {
      const escaped = para
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
      return `<p>${escaped}</p>`;
    })
    .join('');
}
