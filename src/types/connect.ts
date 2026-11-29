export type PrivacyVisibility = 'everyone' | 'connections' | 'nobody';
export type ProfileVisibility = 'everyone' | 'connections';
export type StatusPrivacyMode = 'connections' | 'except' | 'only';

export const INTEREST_OPTIONS = [
  'Technology',
  'Programming',
  'Artificial Intelligence',
  'Music',
  'Photography',
  'Travel',
  'Fashion',
  'Sports',
  'Movies',
  'Reading',
  'Gaming',
  'Fitness',
  'Art',
  'Education',
  'Entrepreneurship',
] as const;

export type InterestOption = (typeof INTEREST_OPTIONS)[number];

export interface PrivacySettings {
  privacyLastSeen: PrivacyVisibility;
  privacyOnline: PrivacyVisibility;
  privacyProfile: ProfileVisibility;
  privacyStatus: StatusPrivacyMode;
  statusAudienceIds: string[];
  notifyRequests: boolean;
  notifyMessages: boolean;
  notifyGroups: boolean;
  notifyCalls: boolean;
  notifyStatus: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  interests: string[];
  authProvider: 'email' | 'google';
  isOnline: boolean;
  lastSeen: number | null;
  connectionsCount: number;
  privacy: PrivacySettings;
  createdAt: number;
}

export type RelationshipState =
  | 'SELF'
  | 'ACCEPTED'
  | 'PENDING_SENT'
  | 'PENDING_RECEIVED'
  | 'REJECTED'
  | 'BLOCKED'
  | 'NONE';

export interface DiscoverUser {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  interests: string[];
  sharedInterests: string[];
  isOnline: boolean | null;
  lastSeen: number | null;
  connectionsCount: number;
  relationship: RelationshipState;
  requestId?: string;
  conversationId?: string;
}

export interface ConnectionRequestItem {
  id: string;
  senderId: string;
  receiverId: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  createdAt: number;
  user: {
    id: string;
    username: string;
    displayName: string;
    bio: string;
    avatarUrl: string;
    interests: string[];
    sharedInterests: string[];
  };
}

export interface ConversationParticipant {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  role: 'admin' | 'member';
  isOnline: boolean | null;
  lastSeen: number | null;
}

export type ChatThemeId =
  | 'default'
  | 'powder-blue'
  | 'ice-blue'
  | 'midnight-navy'
  | 'minimal-white'
  | 'soft-lavender'
  | 'warm-beige'
  | 'dark-mode'
  | 'mint-green';

export type WallpaperKind = 'none' | 'gallery' | 'custom';
export type WallpaperPosition = 'center' | 'top' | 'bottom' | 'left' | 'right';

export interface ChatAppearance {
  themeId: ChatThemeId;
  wallpaperKind: WallpaperKind;
  wallpaperValue: string;
  wallpaperBrightness: number;
  wallpaperPosition: WallpaperPosition;
  wallpaperOverlay: number;
  updatedAt: number;
}

export interface ConversationSummary {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  avatarUrl: string;
  createdBy: string;
  isMuted: boolean;
  isArchived: boolean;
  unreadCount: number;
  lastMessagePreview: string;
  lastMessageAt: number;
  peer?: ConversationParticipant;
  participants: ConversationParticipant[];
  isBlocked?: boolean;
  appearance?: ChatAppearance;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderAvatar: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'system';
  content: string;
  mediaUrl: string;
  mediaName: string;
  mediaMime: string;
  mediaSize: number;
  mediaDuration: number;
  replyToId: string | null;
  replyPreview?: {
    id: string;
    senderName: string;
    type: string;
    content: string;
  } | null;
  forwardedFromId: string | null;
  isEdited: boolean;
  isPinned: boolean;
  deletedForEveryone: boolean;
  isStarred: boolean;
  deliveredTo: string[];
  readBy: string[];
  createdAt: number;
  updatedAt: number;
}

export interface StatusItem {
  id: string;
  userId: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
  };
  type: 'text' | 'image' | 'video';
  content: string;
  caption: string;
  mediaUrl: string;
  bgColor: string;
  privacyMode: StatusPrivacyMode;
  createdAt: number;
  expiresAt: number;
  viewedByMe: boolean;
  viewsCount: number;
  viewers?: Array<{
    viewerId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    viewedAt: number;
  }>;
}

export interface NotificationItem {
  id: string;
  userId: string;
  actorId: string | null;
  actor?: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
  } | null;
  type:
    | 'connection_request'
    | 'connection_accepted'
    | 'message'
    | 'group_invite'
    | 'group_message'
    | 'call_missed'
    | 'call_incoming'
    | 'status_view';
  title: string;
  body: string;
  entityId: string;
  isRead: boolean;
  createdAt: number;
}

export interface CallRecordItem {
  id: string;
  callerId: string;
  calleeId: string;
  conversationId: string;
  callType: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed';
  startedAt: number;
  answeredAt: number | null;
  endedAt: number | null;
  peer: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
  };
  direction: 'incoming' | 'outgoing';
}

export type WSEvent =
  | { type: 'connected'; userId: string }
  | { type: 'message:new'; conversationId: string; message: ChatMessage }
  | { type: 'message:update'; conversationId: string; message: ChatMessage }
  | { type: 'message:read'; conversationId: string; userId: string; readAt: number }
  | { type: 'message:delivered'; conversationId: string; userId: string; messageIds: string[] }
  | { type: 'typing'; conversationId: string; userId: string; isTyping: boolean }
  | { type: 'presence'; userId: string; isOnline: boolean; lastSeen: number }
  | { type: 'notification:new'; notification: NotificationItem }
  | { type: 'connection:update'; action: string; userId: string }
  | { type: 'conversation:update'; conversationId: string }
  | {
      type: 'call:invite';
      callId: string;
      conversationId: string;
      callType: 'audio' | 'video';
      caller: { id: string; username: string; displayName: string; avatarUrl: string };
    }
  | { type: 'call:accept'; callId: string; byUserId: string }
  | { type: 'call:reject'; callId: string; byUserId: string }
  | { type: 'call:end'; callId: string; byUserId: string }
  | { type: 'call:offer'; callId: string; sdp: RTCSessionDescriptionInit; fromUserId: string }
  | { type: 'call:answer'; callId: string; sdp: RTCSessionDescriptionInit; fromUserId: string }
  | { type: 'call:ice'; callId: string; candidate: RTCIceCandidateInit; fromUserId: string };
