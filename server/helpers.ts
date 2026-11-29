import crypto from 'crypto';
import { db } from './db.ts';
import { areConnected, isBlockedBetween } from './security.ts';
import { sendToUser } from './realtime.ts';
import {
  INTEREST_OPTIONS,
  type ChatAppearance,
  type ChatMessage,
  type ChatThemeId,
  type ConversationParticipant,
  type ConversationSummary,
  type NotificationItem,
  type RelationshipState,
  type UserProfile,
  type WallpaperKind,
  type WallpaperPosition,
} from '../src/types/connect.ts';

const VALID_INTERESTS = new Set<string>(INTEREST_OPTIONS);

export const VALID_CHAT_THEMES = new Set<ChatThemeId>([
  'default',
  'powder-blue',
  'ice-blue',
  'midnight-navy',
  'minimal-white',
  'soft-lavender',
  'warm-beige',
  'dark-mode',
  'mint-green',
]);

export const VALID_WALLPAPER_POSITIONS = new Set<WallpaperPosition>([
  'center',
  'top',
  'bottom',
  'left',
  'right',
]);

export const DEFAULT_CHAT_APPEARANCE: ChatAppearance = {
  themeId: 'default',
  wallpaperKind: 'none',
  wallpaperValue: '',
  wallpaperBrightness: 1,
  wallpaperPosition: 'center',
  wallpaperOverlay: 0.16,
  updatedAt: 0,
};

export function getChatAppearance(userId: string, conversationId: string): ChatAppearance {
  const row = db
    .prepare(
      `SELECT theme_id, wallpaper_kind, wallpaper_value, wallpaper_brightness, wallpaper_position, wallpaper_overlay, updated_at
       FROM conversation_appearances WHERE user_id = ? AND conversation_id = ?`
    )
    .get(userId, conversationId) as
    | {
        theme_id: string;
        wallpaper_kind: string;
        wallpaper_value: string;
        wallpaper_brightness: number;
        wallpaper_position: string;
        wallpaper_overlay: number;
        updated_at: number;
      }
    | undefined;

  if (!row) return { ...DEFAULT_CHAT_APPEARANCE };

  const themeId: ChatThemeId = VALID_CHAT_THEMES.has(row.theme_id as ChatThemeId)
    ? (row.theme_id as ChatThemeId)
    : 'default';
  const wallpaperKind: WallpaperKind =
    row.wallpaper_kind === 'gallery' || row.wallpaper_kind === 'custom' ? row.wallpaper_kind : 'none';
  const wallpaperPosition: WallpaperPosition = VALID_WALLPAPER_POSITIONS.has(
    row.wallpaper_position as WallpaperPosition
  )
    ? (row.wallpaper_position as WallpaperPosition)
    : 'center';

  return {
    themeId,
    wallpaperKind,
    wallpaperValue: row.wallpaper_value || '',
    wallpaperBrightness: Number.isFinite(row.wallpaper_brightness) ? row.wallpaper_brightness : 1,
    wallpaperPosition,
    wallpaperOverlay: Number.isFinite(row.wallpaper_overlay) ? row.wallpaper_overlay : 0.16,
    updatedAt: row.updated_at || 0,
  };
}

export interface DbUserRow {
  id: string;
  email: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string;
  interests: string;
  auth_provider: 'email' | 'google';
  last_seen: number;
  is_online: number;
  privacy_last_seen: 'everyone' | 'connections' | 'nobody';
  privacy_online: 'everyone' | 'connections' | 'nobody';
  privacy_profile: 'everyone' | 'connections';
  privacy_status: 'connections' | 'except' | 'only';
  status_audience_ids: string;
  notify_requests: number;
  notify_messages: number;
  notify_groups: number;
  notify_calls: number;
  notify_status: number;
  created_at: number;
}

export function sanitizeInterests(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_INTERESTS.has(item) && !cleaned.includes(item)) {
      cleaned.push(item);
    }
  }
  return cleaned.slice(0, 15);
}

export function parseInterests(raw: string | null | undefined): string[] {
  return sanitizeInterests(safeJsonArray(raw));
}

export function computeSharedInterests(a: string[], b: string[]): string[] {
  const setB = new Set(b);
  return a.filter((item) => setB.has(item));
}

export function getConnectionsCount(userId: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM connections WHERE user_a = ? OR user_b = ?`)
    .get(userId, userId) as { cnt: number };
  return row?.cnt || 0;
}

export function formatUserProfile(row: DbUserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    interests: parseInterests(row.interests),
    authProvider: row.auth_provider,
    isOnline: Boolean(row.is_online),
    lastSeen: row.last_seen,
    connectionsCount: getConnectionsCount(row.id),
    privacy: {
      privacyLastSeen: row.privacy_last_seen,
      privacyOnline: row.privacy_online,
      privacyProfile: row.privacy_profile,
      privacyStatus: row.privacy_status,
      statusAudienceIds: safeJsonArray(row.status_audience_ids),
      notifyRequests: Boolean(row.notify_requests),
      notifyMessages: Boolean(row.notify_messages),
      notifyGroups: Boolean(row.notify_groups),
      notifyCalls: Boolean(row.notify_calls),
      notifyStatus: Boolean(row.notify_status),
    },
    createdAt: row.created_at,
  };
}

export function applyVisibilityForViewer(
  viewerId: string,
  target: DbUserRow,
  connected: boolean
): { isOnline: boolean | null; lastSeen: number | null; bio: string } {
  const blocked = isBlockedBetween(viewerId, target.id);
  if (blocked) {
    return { isOnline: null, lastSeen: null, bio: '' };
  }

  let isOnline: boolean | null = null;
  if (target.privacy_online === 'everyone' || (target.privacy_online === 'connections' && connected)) {
    isOnline = Boolean(target.is_online);
  }

  let lastSeen: number | null = null;
  if (target.privacy_last_seen === 'everyone' || (target.privacy_last_seen === 'connections' && connected)) {
    lastSeen = target.last_seen;
  }

  const bio =
    target.privacy_profile === 'everyone' || connected ? target.bio : '';

  return { isOnline, lastSeen, bio };
}

export function getRelationship(viewerId: string, targetId: string): {
  relationship: RelationshipState;
  requestId?: string;
} {
  if (viewerId === targetId) return { relationship: 'SELF' };

  if (isBlockedBetween(viewerId, targetId)) {
    return { relationship: 'BLOCKED' };
  }

  if (areConnected(viewerId, targetId)) {
    return { relationship: 'ACCEPTED' };
  }

  const sent = db
    .prepare(
      `SELECT id FROM connection_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending' LIMIT 1`
    )
    .get(viewerId, targetId) as { id: string } | undefined;
  if (sent) return { relationship: 'PENDING_SENT', requestId: sent.id };

  const received = db
    .prepare(
      `SELECT id FROM connection_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending' LIMIT 1`
    )
    .get(targetId, viewerId) as { id: string } | undefined;
  if (received) return { relationship: 'PENDING_RECEIVED', requestId: received.id };

  const latest = db
    .prepare(
      `SELECT status FROM connection_requests
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
       ORDER BY updated_at DESC LIMIT 1`
    )
    .get(viewerId, targetId, targetId, viewerId) as { status: string } | undefined;
  if (latest?.status === 'rejected') {
    return { relationship: 'REJECTED' };
  }

  return { relationship: 'NONE' };
}

export function createNotification(params: {
  userId: string;
  actorId: string | null;
  type: NotificationItem['type'];
  title: string;
  body: string;
  entityId?: string;
}) {
  const { userId, actorId, type, title, body, entityId = '' } = params;
  const userPrefs = db
    .prepare(
      `SELECT notify_requests, notify_messages, notify_groups, notify_calls, notify_status FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        notify_requests: number;
        notify_messages: number;
        notify_groups: number;
        notify_calls: number;
        notify_status: number;
      }
    | undefined;
  if (!userPrefs) return;

  if (
    (type === 'connection_request' || type === 'connection_accepted') &&
    !userPrefs.notify_requests
  ) {
    return;
  }
  if (type === 'message' && !userPrefs.notify_messages) return;
  if ((type === 'group_invite' || type === 'group_message') && !userPrefs.notify_groups) return;
  if ((type === 'call_incoming' || type === 'call_missed') && !userPrefs.notify_calls) return;
  if (type === 'status_view' && !userPrefs.notify_status) return;

  const id = `notif_${crypto.randomUUID()}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, title, body, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, actorId, type, title, body, entityId, now);

  let actor: NotificationItem['actor'] = null;
  if (actorId) {
    const actorRow = db
      .prepare(`SELECT id, username, display_name, avatar_url FROM users WHERE id = ?`)
      .get(actorId) as { id: string; username: string; display_name: string; avatar_url: string } | undefined;
    if (actorRow) {
      actor = {
        id: actorRow.id,
        username: actorRow.username,
        displayName: actorRow.display_name,
        avatarUrl: actorRow.avatar_url,
      };
    }
  }

  const notif: NotificationItem = {
    id,
    userId,
    actorId,
    actor,
    type,
    title,
    body,
    entityId,
    isRead: false,
    createdAt: now,
  };

  sendToUser(userId, { type: 'notification:new', notification: notif });
}

export function hydrateMessage(
  row: {
    id: string;
    conversation_id: string;
    sender_id: string;
    type: ChatMessage['type'];
    content: string;
    media_url: string;
    media_name: string;
    media_mime: string;
    media_size: number;
    media_duration: number;
    reply_to_id: string | null;
    forwarded_from_id: string | null;
    is_edited: number;
    is_pinned: number;
    deleted_for_everyone: number;
    deleted_for_users: string;
    starred_by: string;
    delivered_to: string;
    read_by: string;
    created_at: number;
    updated_at: number;
  },
  viewerId: string
): ChatMessage {
  const sender = db
    .prepare(`SELECT username, display_name, avatar_url FROM users WHERE id = ?`)
    .get(row.sender_id) as { username: string; display_name: string; avatar_url: string } | undefined;

  let replyPreview: ChatMessage['replyPreview'] = null;
  if (row.reply_to_id) {
    const replyRow = db
      .prepare(
        `SELECT m.id, m.type, m.content, m.deleted_for_everyone, u.display_name AS sender_name
         FROM messages m LEFT JOIN users u ON u.id = m.sender_id WHERE m.id = ?`
      )
      .get(row.reply_to_id) as
      | { id: string; type: string; content: string; deleted_for_everyone: number; sender_name: string }
      | undefined;
    if (replyRow) {
      replyPreview = {
        id: replyRow.id,
        senderName: replyRow.sender_name || 'User',
        type: replyRow.type,
        content: replyRow.deleted_for_everyone ? 'Message deleted' : replyRow.content,
      };
    }
  }

  const starredBy: string[] = safeJsonArray(row.starred_by);
  const deliveredTo: string[] = safeJsonArray(row.delivered_to);
  const readBy: string[] = safeJsonArray(row.read_by);

  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderName: sender?.display_name || 'CONNECT User',
    senderUsername: sender?.username || 'user',
    senderAvatar: sender?.avatar_url || '',
    type: row.type,
    content: row.deleted_for_everyone ? 'This message was deleted' : row.content,
    mediaUrl: row.deleted_for_everyone ? '' : row.media_url,
    mediaName: row.deleted_for_everyone ? '' : row.media_name,
    mediaMime: row.deleted_for_everyone ? '' : row.media_mime,
    mediaSize: row.deleted_for_everyone ? 0 : row.media_size,
    mediaDuration: row.deleted_for_everyone ? 0 : row.media_duration,
    replyToId: row.reply_to_id,
    replyPreview,
    forwardedFromId: row.forwarded_from_id,
    isEdited: Boolean(row.is_edited),
    isPinned: Boolean(row.is_pinned),
    deletedForEveryone: Boolean(row.deleted_for_everyone),
    isStarred: starredBy.includes(viewerId),
    deliveredTo,
    readBy,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function safeJsonArray(raw: string | undefined | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getConversationsForUser(userId: string): ConversationSummary[] {
  const rows = db
    .prepare(
      `SELECT c.*, cp.is_muted, cp.is_archived, cp.cleared_before_at, cp.last_read_at
       FROM conversations c
       JOIN conversation_participants cp ON cp.conversation_id = c.id
       WHERE cp.user_id = ?
       ORDER BY COALESCE(NULLIF(c.last_message_at, 0), c.created_at) DESC`
    )
    .all(userId) as Array<{
    id: string;
    type: 'direct' | 'group';
    name: string;
    description: string;
    avatar_url: string;
    created_by: string;
    last_message_preview: string;
    last_message_at: number;
    is_muted: number;
    is_archived: number;
    cleared_before_at: number;
    last_read_at: number;
    created_at: number;
  }>;

  const result: ConversationSummary[] = [];
  for (const row of rows) {
    const participantRows = db
      .prepare(
        `SELECT cp.role, u.* FROM conversation_participants cp
         JOIN users u ON u.id = cp.user_id
         WHERE cp.conversation_id = ?`
      )
      .all(row.id) as Array<DbUserRow & { role: 'admin' | 'member' }>;

    const participants: ConversationParticipant[] = participantRows.map((p) => {
      const connected = p.id === userId || areConnected(userId, p.id);
      const vis =
        p.id === userId
          ? { isOnline: Boolean(p.is_online), lastSeen: p.last_seen, bio: p.bio }
          : applyVisibilityForViewer(userId, p, connected);
      return {
        id: p.id,
        username: p.username,
        displayName: p.display_name,
        avatarUrl: p.avatar_url,
        bio: vis.bio,
        role: p.role,
        isOnline: vis.isOnline,
        lastSeen: vis.lastSeen,
      };
    });

    let peer: ConversationParticipant | undefined;
    if (row.type === 'direct') {
      peer = participants.find((p) => p.id !== userId);
      if (!peer || !areConnected(userId, peer.id)) {
        continue;
      }
    }

    const unreadRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM messages
         WHERE conversation_id = ? AND sender_id != ? AND created_at > ? AND created_at > ?
         AND deleted_for_everyone = 0`
      )
      .get(row.id, userId, row.last_read_at, row.cleared_before_at) as { cnt: number };

    const preview =
      row.last_message_at > row.cleared_before_at ? row.last_message_preview : '';

    result.push({
      id: row.id,
      type: row.type,
      name: row.type === 'direct' ? peer?.displayName || 'Chat' : row.name,
      description: row.description,
      avatarUrl: row.type === 'direct' ? peer?.avatarUrl || '' : row.avatar_url,
      createdBy: row.created_by,
      isMuted: Boolean(row.is_muted),
      isArchived: Boolean(row.is_archived),
      unreadCount: unreadRow?.cnt || 0,
      lastMessagePreview: preview,
      lastMessageAt: row.last_message_at || row.created_at,
      peer,
      participants,
      appearance: getChatAppearance(userId, row.id),
    });
  }

  return result;
}
