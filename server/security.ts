import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

export const USERNAME_REGEX = /^[a-z0-9_.]{3,32}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: string): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const expiresAt = now + 30 * 24 * 60 * 60 * 1000;
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
    .run(tokenHash, userId, expiresAt, now);
  return { token, expiresAt };
}

export function getUserIdFromToken(token: string | undefined | null): string | null {
  if (!token || typeof token !== 'string' || token.length < 32) return null;
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(`SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`)
    .get(tokenHash) as { user_id: string; expires_at: number } | undefined;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  return row.user_id;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function extractTokenFromRequest(req: { headers: Record<string, string | string[] | undefined> }): string | null {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieHeader = typeof req.headers['cookie'] === 'string' ? req.headers['cookie'] : undefined;
  const cookies = parseCookieHeader(cookieHeader);
  return cookies['connect_session'] || null;
}

export function setSessionCookie(req: Request, res: Response, token: string, expiresAt: number) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (typeof req.headers.origin === 'string' && req.headers.origin.startsWith('https://'));

  const maxAgeSec = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  const attrs = [
    `connect_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (typeof req.headers.origin === 'string' && req.headers.origin.startsWith('https://'));

  const attrs = ['connect_session=', 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export interface AuthedRequest extends Request {
  userId?: string;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasBearer = typeof req.headers['authorization'] === 'string' && req.headers['authorization'].startsWith('Bearer ');
    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
    if (!hasBearer && !hasCustomHeader) {
      res.status(403).json({ error: 'Missing required CSRF protection header.' });
      return;
    }
  }

  const token = extractTokenFromRequest(req);
  const userId = getUserIdFromToken(token);
  if (!userId) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  req.userId = userId;
  next();
}

// --- Sliding-Window Rate Limiter ---
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

export function rateLimitMiddleware(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const identity = req.userId || req.ip || 'unknown';
    const ok = checkRateLimit(`${bucketName}:${identity}`, maxRequests, windowMs);
    if (!ok) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    next();
  };
}

// --- Connection & Access Control Gates (Zero Stranger Messaging) ---

export function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export function directConversationId(a: string, b: string): string {
  const [u1, u2] = canonicalPair(a, b);
  return `dm_${u1}_${u2}`;
}

export function connectionIdFor(a: string, b: string): string {
  const [u1, u2] = canonicalPair(a, b);
  return `${u1}_${u2}`;
}

export function isBlockedBetween(userA: string, userB: string): boolean {
  const row = db
    .prepare(
      `SELECT 1 FROM blocked_users WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1`
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

export function areConnected(userA: string, userB: string): boolean {
  if (!userA || !userB || userA === userB) return false;
  if (isBlockedBetween(userA, userB)) return false;
  const [u1, u2] = canonicalPair(userA, userB);
  const row = db
    .prepare(`SELECT 1 FROM connections WHERE user_a = ? AND user_b = ? LIMIT 1`)
    .get(u1, u2);
  return Boolean(row);
}

export function canAccessConversation(userId: string, conversationId: string): {
  allowed: boolean;
  reason?: string;
  conversation?: { id: string; type: 'direct' | 'group'; name: string; description: string; avatar_url: string; created_by: string };
} {
  const participant = db
    .prepare(`SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(conversationId, userId);
  if (!participant) {
    return { allowed: false, reason: 'You are not a member of this conversation.' };
  }
  const conv = db
    .prepare(`SELECT id, type, name, description, avatar_url, created_by FROM conversations WHERE id = ?`)
    .get(conversationId) as
    | { id: string; type: 'direct' | 'group'; name: string; description: string; avatar_url: string; created_by: string }
    | undefined;
  if (!conv) {
    return { allowed: false, reason: 'Conversation not found.' };
  }
  if (conv.type === 'direct') {
    const other = db
      .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ? LIMIT 1`)
      .get(conversationId, userId) as { user_id: string } | undefined;
    if (!other || !areConnected(userId, other.user_id)) {
      return {
        allowed: false,
        reason: 'Private messaging is restricted to mutually accepted connections.',
      };
    }
  }
  return { allowed: true, conversation: conv };
}

export function canViewStatus(viewerId: string, statusRow: {
  user_id: string;
  privacy_mode: string;
  audience_ids: string;
  expires_at: number;
}): boolean {
  if (statusRow.expires_at < Date.now()) return false;
  if (statusRow.user_id === viewerId) return true;
  if (!areConnected(viewerId, statusRow.user_id)) return false;
  let audience: string[] = [];
  try {
    audience = JSON.parse(statusRow.audience_ids || '[]');
  } catch {
    audience = [];
  }
  if (statusRow.privacy_mode === 'except') {
    return !audience.includes(viewerId);
  }
  if (statusRow.privacy_mode === 'only') {
    return audience.includes(viewerId);
  }
  return true;
}

export function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}
