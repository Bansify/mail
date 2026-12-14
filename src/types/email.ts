// Types shared by the UI. The data comes from the Mail Worker API (see
// src/services/mailApi.ts); nothing here is demo data.

export type EmailFolder = 'inbox' | 'starred' | 'sent' | 'drafts' | 'archive' | 'trash' | 'spam';

export interface EmailAttachment {
  name: string;
  // The Worker sends a byte count; older rows may carry a formatted string.
  size: number | string;
  type: string;
  /** Present when the bytes are stored: the download route needs it. */
  id?: string;
  /** B2 object key, always under `mail/attachments/<username>/`. */
  key?: string;
  /** Inline `cid:` value without angle brackets, for embedded images. */
  contentId?: string;
  /** Why the bytes are missing, e.g. "too_large" or "storage_off". */
  skippedReason?: string;
}

export interface EmailMessage {
  id: string;
  senderName: string;
  senderEmail: string;
  toRecipients: string[];
  ccRecipients: string[];
  bccRecipients: string[];
  subject: string;
  snippet: string;
  /** Only filled when the full message is opened (detail endpoint). */
  bodyHtml: string;
  bodyText: string;
  timestamp: string; // ISO string from the server
  dateFormatted: string;
  isRead: boolean;
  isStarred: boolean;
  isDraft: boolean;
  folder: EmailFolder;
  attachments: EmailAttachment[];
  messageId?: string | null;
  threadId?: string | null;
  inReplyTo?: string | null;
  references?: string | null;
  replyTo?: string | null;
  authStatus?: 'pass' | 'warn' | 'fail' | 'unknown' | null;
  isSpam?: boolean;
  labels?: string[];
  updatedAt?: string | null;
}

export interface ComposeData {
  /** Set once the draft exists on the server. */
  id?: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  bodyHtml?: string | null;
  inReplyTo?: string | null;
  references?: string | null;
  threadId?: string | null;
  /** Staged upload ids from POST /api/mail/attachments. */
  attachmentIds?: string[];
  /** What the compose box shows for those ids. */
  attachments?: EmailAttachment[];
}

export interface MailUserPreferences {
  signature: string;
  blockExternalImages: boolean;
  splitView: 'none' | 'vertical' | 'horizontal';
  blockedSenders: string[];
  undoSendSeconds: number;
  updatedAt?: string;
}

export interface UserProfile {
  username: string;
  name: string | null;
  email: string;
  /** Monogram shown when Accounts has no photo. */
  avatarText: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
}
