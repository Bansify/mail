// =============================================================================
// Recipient parsing, validation & lightweight local contact suggestions.
// =============================================================================

import type { EmailMessage } from '../types/email';

const EMAIL_RE = /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"']+$/;

export function isValidEmailAddress(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return clean.length > 0 && clean.length <= 254 && EMAIL_RE.test(clean);
}

/** Splits pasted/typed multi-address strings by comma, semicolon or whitespace. */
export function parseRecipientTokens(raw: string): { valid: string[]; invalid: string[] } {
  const parts = raw
    .split(/[,;\n\r]+/)
    .map((part) => {
      const match = part.match(/<([^<>\s]+@[^<>\s]+)>/);
      return (match ? match[1] : part).trim().toLowerCase();
    })
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  for (const addr of parts) {
    if (isValidEmailAddress(addr)) {
      if (!valid.includes(addr)) valid.push(addr);
    } else {
      invalid.push(addr);
    }
  }
  return { valid, invalid };
}

export interface ContactSuggestion {
  email: string;
  name: string | null;
}

export function collectRecentContacts(emails: EmailMessage[], currentUserEmail: string): ContactSuggestion[] {
  const me = currentUserEmail.trim().toLowerCase();
  const seen = new Map<string, string | null>();

  for (const m of emails) {
    const sender = m.senderEmail?.trim().toLowerCase();
    if (sender && sender !== me && !seen.has(sender)) {
      seen.set(sender, m.senderName && m.senderName !== sender ? m.senderName : null);
    }
    for (const addr of [...m.toRecipients, ...m.ccRecipients]) {
      const clean = addr.trim().toLowerCase();
      if (clean && clean !== me && !seen.has(clean)) {
        seen.set(clean, null);
      }
    }
  }

  return Array.from(seen.entries())
    .slice(0, 100)
    .map(([email, name]) => ({ email, name }));
}
