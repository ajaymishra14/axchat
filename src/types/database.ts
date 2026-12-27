export type VisibilityOption = 'everyone' | 'contacts' | 'nobody';
export type AccountStatus = 'active' | 'suspended' | 'pending_deletion';
export type ConnectionRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';
export type ConversationType = 'direct' | 'group' | 'community';
export type MemberRole = 'owner' | 'admin' | 'member';
export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'voice' | 'document' | 'system' | 'call';
export type ReceiptStatus = 'delivered' | 'read';

export interface UserAccount {
  id: string;
  username: string;
  account_status: AccountStatus;
  recovery_email: string | null;
  two_factor_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  is_online: boolean;
  last_seen_at: string;
  last_seen_visibility: VisibilityOption;
  online_visibility: VisibilityOption;
  avatar_visibility: VisibilityOption;
  read_receipts_enabled: boolean;
  allow_connection_requests: boolean;
  created_at: string;
  updated_at: string;
}

export interface DiscoveredUser {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  is_online: boolean;
  last_seen_at: string | null;
  allow_connection_requests: boolean;
}

export interface ContactRecord {
  id: string;
  owner_id: string;
  contact_id: string;
  nickname: string | null;
  created_at: string;
  profile?: Profile;
}

export interface ConnectionRequestRecord {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: ConnectionRequestStatus;
  note: string | null;
  created_at: string;
  responded_at: string | null;
  sender?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'>;
  receiver?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'>;
}

export interface UserSessionRecord {
  id: string;
  user_id: string;
  session_key: string;
  device_name: string;
  platform: string;
  user_agent: string;
  last_active_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface BlockedUserRecord {
  id: string;
  blocker_id: string;
  blocked_id: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  description: string;
  avatar_url: string | null;
  created_by: string | null;
  disappearing_seconds: number | null;
  theme_color: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConversationMember {
  id: string;
  conversation_id: string;
  user_id: string;
  role: MemberRole;
  muted_until: string | null;
  archived: boolean;
  is_pinned?: boolean;
  last_read_message_id: string | null;
  unread_count: number;
  wallpaper?: string;
  cleared_at?: string | null;
  joined_at: string;
  profile?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url' | 'is_online' | 'last_seen_at' | 'bio'>;
}

export interface ConversationSummary {
  conversation: Conversation;
  myMember: ConversationMember;
  members: ConversationMember[];
  otherProfile: ConversationMember['profile'] | null;
  otherNickname?: string | null;
}

export interface MessageReceipt {
  id: string;
  message_id: string;
  user_id: string;
  status: ReceiptStatus;
  updated_at: string;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface PollOption {
  id: string;
  poll_id: string;
  option_text: string;
  sort_order: number;
}

export interface PollVote {
  id: string;
  poll_id: string;
  option_id: string;
  user_id: string;
  created_at: string;
}

export interface PollWithData {
  id: string;
  conversation_id: string;
  message_id: string | null;
  creator_id: string;
  question: string;
  allow_multiple: boolean;
  closes_at: string | null;
  created_at: string;
  options: PollOption[];
  votes: PollVote[];
}

export interface MessageRecord {
  id: string;
  conversation_id: string;
  sender_id: string;
  reply_to_id: string | null;
  forwarded_from_id: string | null;
  message_type: MessageType;
  body: string | null;
  metadata: Record<string, unknown>;
  is_pinned: boolean;
  is_starred: boolean;
  is_view_once?: boolean;
  edited_at: string | null;
  deleted_at: string | null;
  expires_at: string | null;
  mentions: string[];
  created_at: string;
  reactions?: MessageReaction[];
  receipts?: MessageReceipt[];
  poll?: PollWithData | null;
  attachments?: AttachmentRecord[];
}

export interface MessageBookmark {
  id: string;
  user_id: string;
  message_id: string;
  created_at: string;
}

export interface AttachmentRecord {
  id: string;
  message_id: string;
  uploader_id: string;
  storage_bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface StatusRecord {
  id: string;
  user_id: string;
  media_type: 'text' | 'image' | 'video';
  caption: string | null;
  media_path: string | null;
  background_color: string;
  privacy: 'everyone' | 'contacts' | 'custom';
  created_at: string;
  expires_at: string;
  author?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'>;
}

export interface StatusViewRecord {
  id: string;
  status_id: string;
  viewer_id: string;
  reaction: string | null;
  viewed_at: string;
  viewer?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'>;
}

export interface ChannelRecord {
  id: string;
  handle: string;
  name: string;
  description: string;
  avatar_url: string | null;
  owner_id: string;
  is_public: boolean;
  follower_count: number;
  created_at: string;
  updated_at: string;
}

export interface ChannelPostRecord {
  id: string;
  channel_id: string;
  author_id: string;
  body: string;
  media_path: string | null;
  media_type: 'image' | 'video' | null;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: 'message' | 'call' | 'missed_call' | 'group_invite' | 'mention' | 'connection_request' | 'status' | 'system';
  title: string;
  body: string;
  data: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

export interface EventRecord {
  id: string;
  conversation_id: string;
  creator_id: string;
  title: string;
  description: string;
  location: string;
  starts_at: string;
  created_at: string;
}

export interface EventRsvpRecord {
  id: string;
  event_id: string;
  user_id: string;
  status: 'going' | 'maybe' | 'not_going';
  updated_at: string;
}

export interface SharedNoteRecord {
  id: string;
  conversation_id: string;
  content: string;
  updated_by: string | null;
  updated_at: string;
}

export interface ChannelPostReactionRecord {
  id: string;
  post_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface BlockedUserSummary {
  block_id: string;
  blocked_id: string;
  username: string;
  display_name: string;
  created_at: string;
}

export interface StorageSummary {
  messages_sent: number;
  attachments_count: number;
  attachments_bytes: number;
  conversations_count: number;
  statuses_count: number;
}
