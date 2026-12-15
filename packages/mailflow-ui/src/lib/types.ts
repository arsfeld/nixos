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
  address: string;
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
