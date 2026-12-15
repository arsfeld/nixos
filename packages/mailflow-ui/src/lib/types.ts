// Response shapes of MailFlow's API, as far as this UI reads them. The fields come from
// backend/src/routes/{auth,accounts,mail,search,ai}.js; anything not listed is ignored.

export interface Me {
  id: string;
  username: string;
  displayName: string | null;
  avatar: string | null;
  isAdmin: boolean;
  locked: boolean;
}

export interface Account {
  id: string;
  name: string;
  email_address: string;
  color: string | null;
  enabled: boolean;
  include_in_unified_inbox: boolean;
  sort_order: number;
  sender_name: string | null;
  signature: string | null;
  signature_enabled: boolean;
  // Added to the composer's Cc and Bcc as chips; the server never adds them (MailFlow #491).
  auto_cc_addresses?: string[] | null;
  auto_bcc_addresses?: string[] | null;
}

export interface Folder {
  id: string;
  account_id: string;
  path: string;
  name: string;
  delimiter: string | null;
  special_use: string | null;
  total_count: number | null;
  unread_count: number | null;
}

export interface Address {
  name?: string | null;
  email: string;
}

export interface Message {
  id: string;
  account_id: string;
  account_name: string;
  account_color: string | null;
  folder: string;
  message_id: string | null;
  thread_id: string | null;
  subject: string | null;
  from_name: string | null;
  from_email: string | null;
  to_addresses: Address[] | null;
  date: string;
  snippet: string | null;
  is_read: boolean;
  is_starred: boolean;
  has_attachments: boolean;
  // Inbox mail only; null is Primary.
  category?: Category | null;
}

// MailFlow's categories of Inbox mail (backend/src/routes/mail.js VALID_CATEGORIES).
export type Category = 'primary' | 'newsletter' | 'promotion' | 'automated' | 'social';

export interface CategoryCounts {
  counts: Partial<Record<Category, number>>;
  totals: Partial<Record<Category, number>>;
}

export interface Attachment {
  part: string;
  filename: string;
  type: string;
  size: number;
}

export interface Body {
  html: string | null;
  text: string | null;
  // MailFlow's dark-mode CSS for this mail, when it has one (splitDarkScheme).
  darkCss?: string | null;
  attachments: Attachment[];
  hasBlockedRemoteImages?: boolean;
}

export interface UnreadCounts {
  total: number;
  byAccount: Record<string, number>;
}

// What GET /mail/messages/:id adds to a list row: the reply headers the list lacks.
export interface MessageDetail extends Message {
  uid: number;
  cc_addresses: Address[] | null;
  reply_to: Address[] | null;
  in_reply_to: string | null;
  thread_references: string | null;
  delivery_addresses: string[] | null;
}

export interface Alias {
  id: string;
  account_id: string;
  name: string | null;
  email: string;
  reply_to: string | null;
  signature: string | null;
}

export interface Contact {
  name: string | null;
  email: string;
}

// A draft on the IMAP server, as MailFlow's draft routes name it.
export interface SavedRef {
  uid: number;
  folder: string;
  accountId: string;
}

export interface SendStatus {
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'cancelled' | 'lost' | 'unknown';
  error?: string;
}

export interface HeldSend {
  pendingId: string;
  sendAt: string;
  remainingMs: number;
}

// Recipients are strings, `Name <email>` or a bare address.
interface OutgoingFields {
  accountId: string;
  aliasId?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject?: string;
  // The editor's HTML when bodyIsHtml, else text.
  body: string;
  bodyIsHtml?: boolean;
  quotedBody?: string;
  quotedBodyHtml?: string;
  // undefined: the server adds the identity's stored signature; null: none; string: this one.
  editedSignature?: string | null;
  inReplyTo?: string;
  references?: string;
}

// POST /mail/send (routes/send.js, services/outgoingMail.js validateSendInput).
export interface SendRequest extends OutgoingFields {
  attachments?: { filename: string; content: string; contentType?: string }[];
  // The draft this was written in; the server deletes it once delivered.
  draft?: SavedRef;
  undoSeconds?: number;
}

// POST /mail/draft (routes/draft.js). Attachments differ from send's: contentBase64, 5 files, 15 MB.
export interface DraftRequest extends OutgoingFields {
  attachments?: { filename: string; contentBase64: string; contentType?: string }[];
  // The copy this save replaces.
  existingUid?: number;
  existingFolder?: string;
  existingAccountId?: string;
}
