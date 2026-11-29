import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import { createServer } from 'http';
import multer from 'multer';
import path from 'path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { cleanupExpiredRecords, db, UPLOADS_DIR } from './server/db.ts';
import {
  applyVisibilityForViewer,
  computeSharedInterests,
  createNotification,
  DbUserRow,
  DEFAULT_CHAT_APPEARANCE,
  formatUserProfile,
  getChatAppearance,
  getConnectionsCount,
  getConversationsForUser,
  getRelationship,
  hydrateMessage,
  parseInterests,
  safeJsonArray,
  sanitizeInterests,
  VALID_CHAT_THEMES,
  VALID_WALLPAPER_POSITIONS,
} from './server/helpers.ts';
import { initRealtimeServer, isUserSocketOnline, sendToConversation, sendToUser } from './server/realtime.ts';
import {
  areConnected,
  AuthedRequest,
  canAccessConversation,
  canViewStatus,
  canonicalPair,
  clearSessionCookie,
  connectionIdFor,
  createSession,
  directConversationId,
  extractTokenFromRequest,
  hashSessionToken,
  isBlockedBetween,
  rateLimitMiddleware,
  requireAuth,
  sanitizeText,
  setSessionCookie,
  USERNAME_REGEX,
} from './server/security.ts';

// Initialize Firebase Admin for stateless verifyIdToken (works with zero IAM)
const adminApp = getApps().length
  ? getApps()[0]
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAdminAuth(adminApp);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'application/pdf',
  'text/plain',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type.'));
    }
  },
});

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Periodic cleanup of expired sessions and 24-hour statuses
setInterval(() => {
  try {
    cleanupExpiredRecords();
  } catch {
    // ignore background cleanup error
  }
}, 5 * 60 * 1000);
cleanupExpiredRecords();

// --- Firebase Authentication Synchronization Endpoints ---

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'connect' });
});

app.get('/api/auth/status', (_req, res) => {
  res.json({
    firebaseAuthEnabled: Boolean(firebaseConfig.projectId && firebaseConfig.apiKey),
    googleSignInEnabled: Boolean(firebaseConfig.projectId && firebaseConfig.apiKey),
    emailPasswordEnabled: Boolean(firebaseConfig.projectId && firebaseConfig.apiKey),
  });
});

app.post('/api/auth/firebase', rateLimitMiddleware('firebase-auth', 30, 10 * 60 * 1000), async (req, res) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
  const requestedUsername = sanitizeText(req.body?.username, 32).toLowerCase();
  const requestedDisplayName = sanitizeText(req.body?.displayName, 64);
  const requestedBio = sanitizeText(req.body?.bio, 240);
  const requestedInterests = sanitizeInterests(req.body?.interests);

  if (!idToken) {
    res.status(400).json({ error: 'Missing Firebase ID token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email) {
      res.status(403).json({ error: 'Authenticated Firebase account must have an email address.' });
      return;
    }

    const email = decoded.email.toLowerCase();
    const provider = decoded.firebase?.sign_in_provider === 'google.com' ? 'google' : 'email';

    // Match by email first so Google + Email/Password for the same email never create duplicates
    let userRow = db
      .prepare(`SELECT * FROM users WHERE LOWER(email) = ? OR id = ? LIMIT 1`)
      .get(email, decoded.uid.replace(/[^a-zA-Z0-9_-]/g, '_')) as DbUserRow | undefined;

    const now = Date.now();
    if (!userRow) {
      let username = requestedUsername;
      if (username) {
        if (!USERNAME_REGEX.test(username)) {
          res.status(400).json({
            error: 'Username must be 3–32 characters using lowercase letters, numbers, underscores, or periods.',
          });
          return;
        }
        const clash = db.prepare(`SELECT 1 FROM users WHERE username = ?`).get(username);
        if (clash) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
        }
      } else {
        const baseHandle =
          email
            .split('@')[0]
            .toLowerCase()
            .replace(/[^a-z0-9_.]/g, '_')
            .slice(0, 22) || 'user';
        let candidate = baseHandle.length >= 3 ? baseHandle : `user_${baseHandle}`;
        let suffix = 1;
        while (db.prepare(`SELECT 1 FROM users WHERE username = ?`).get(candidate)) {
          candidate = `${baseHandle.slice(0, 24)}_${suffix++}`;
        }
        username = candidate;
      }

      const displayName = requestedDisplayName || decoded.name || username;
      const avatarUrl = decoded.picture || '';
      const userId = decoded.uid.replace(/[^a-zA-Z0-9_-]/g, '_');

      db.prepare(
        `INSERT INTO users (
           id, email, username, display_name, bio, avatar_url, interests, auth_provider,
           email_verified, last_seen, is_online, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        userId,
        email,
        username,
        displayName,
        requestedBio,
        avatarUrl,
        JSON.stringify(requestedInterests),
        provider,
        decoded.email_verified ? 1 : 0,
        now,
        now,
        now
      );

      userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
    } else {
      db.prepare(
        `UPDATE users SET last_seen = ?, is_online = 1, email_verified = MAX(email_verified, ?) WHERE id = ?`
      ).run(now, decoded.email_verified ? 1 : 0, userRow.id);
      userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userRow.id) as DbUserRow;
    }

    const session = createSession(userRow.id);
    setSessionCookie(req, res, session.token, session.expiresAt);

    res.json({
      token: session.token,
      user: formatUserProfile(userRow),
    });
  } catch (err) {
    console.error('Firebase token verification failed:', err);
    res.status(401).json({ error: 'Unable to verify Firebase authentication token.' });
  }
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  const token = extractTokenFromRequest(req);
  if (token) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashSessionToken(token));
  }
  if (req.userId) {
    db.prepare(`UPDATE users SET is_online = 0, last_seen = ? WHERE id = ?`).run(Date.now(), req.userId);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.userId!) as DbUserRow | undefined;
  if (!userRow) {
    res.status(401).json({ error: 'User session invalid.' });
    return;
  }
  const token = extractTokenFromRequest(req);
  res.json({ user: formatUserProfile(userRow), token });
});

// --- Profile, Interests & Privacy Endpoints ---

app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const username =
    req.body?.username !== undefined ? sanitizeText(req.body.username, 32).toLowerCase() : undefined;
  const displayName =
    req.body?.displayName !== undefined ? sanitizeText(req.body.displayName, 64) : undefined;
  const bio = req.body?.bio !== undefined ? sanitizeText(req.body.bio, 240) : undefined;
  const interests =
    req.body?.interests !== undefined ? sanitizeInterests(req.body.interests) : undefined;

  const current = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow | undefined;
  if (!current) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (username !== undefined) {
    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({ error: 'Username must be 3–32 characters (lowercase letters, numbers, _, .).' });
      return;
    }
    if (username !== current.username) {
      const clash = db.prepare(`SELECT 1 FROM users WHERE username = ? AND id != ?`).get(username, userId);
      if (clash) {
        res.status(409).json({ error: 'Username is already taken.' });
        return;
      }
    }
  }

  if (displayName !== undefined && displayName.length < 1) {
    res.status(400).json({ error: 'Display name cannot be empty.' });
    return;
  }

  const nextUsername = username ?? current.username;
  const nextDisplay = displayName ?? current.display_name;
  const nextBio = bio ?? current.bio;
  const nextInterests = interests !== undefined ? JSON.stringify(interests) : current.interests;
  const now = Date.now();

  db.prepare(
    `UPDATE users SET username = ?, display_name = ?, bio = ?, interests = ?, updated_at = ? WHERE id = ?`
  ).run(nextUsername, nextDisplay, nextBio, nextInterests, now, userId);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
  res.json({ user: formatUserProfile(updated) });
});

app.patch('/api/profile/interests', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const interests = sanitizeInterests(req.body?.interests);
  db.prepare(`UPDATE users SET interests = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(interests),
    Date.now(),
    userId
  );
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
  res.json({ user: formatUserProfile(updated) });
});

app.post('/api/profile/avatar', requireAuth, upload.single('file'), (req: AuthedRequest, res) => {
  const userId = req.userId!;
  if (!req.file || !req.file.mimetype.startsWith('image/')) {
    if (req.file) fs.unlinkSync(req.file.path);
    res.status(400).json({ error: 'Please upload a valid image file.' });
    return;
  }

  db.prepare(
    `INSERT INTO media_assets (filename, uploader_id, scope, scope_id, mime_type, size, created_at)
     VALUES (?, ?, 'avatar', ?, ?, ?, ?)`
  ).run(req.file.filename, userId, userId, req.file.mimetype, req.file.size, Date.now());

  const avatarUrl = `/api/media/${req.file.filename}`;
  db.prepare(`UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?`).run(avatarUrl, Date.now(), userId);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
  res.json({ user: formatUserProfile(updated) });
});

app.patch('/api/profile/privacy', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const current = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;

  const validVis = ['everyone', 'connections', 'nobody'];
  const validProf = ['everyone', 'connections'];
  const validStatus = ['connections', 'except', 'only'];

  const privacyLastSeen = validVis.includes(req.body?.privacyLastSeen)
    ? req.body.privacyLastSeen
    : current.privacy_last_seen;
  const privacyOnline = validVis.includes(req.body?.privacyOnline)
    ? req.body.privacyOnline
    : current.privacy_online;
  const privacyProfile = validProf.includes(req.body?.privacyProfile)
    ? req.body.privacyProfile
    : current.privacy_profile;
  const privacyStatus = validStatus.includes(req.body?.privacyStatus)
    ? req.body.privacyStatus
    : current.privacy_status;

  const statusAudienceIds = Array.isArray(req.body?.statusAudienceIds)
    ? JSON.stringify(req.body.statusAudienceIds.filter((id: unknown) => typeof id === 'string').slice(0, 200))
    : current.status_audience_ids;

  const notifyRequests =
    req.body?.notifyRequests !== undefined ? (req.body.notifyRequests ? 1 : 0) : current.notify_requests;
  const notifyMessages =
    req.body?.notifyMessages !== undefined ? (req.body.notifyMessages ? 1 : 0) : current.notify_messages;
  const notifyGroups =
    req.body?.notifyGroups !== undefined ? (req.body.notifyGroups ? 1 : 0) : current.notify_groups;
  const notifyCalls =
    req.body?.notifyCalls !== undefined ? (req.body.notifyCalls ? 1 : 0) : current.notify_calls;
  const notifyStatus =
    req.body?.notifyStatus !== undefined ? (req.body.notifyStatus ? 1 : 0) : current.notify_status;

  db.prepare(
    `UPDATE users SET
       privacy_last_seen = ?, privacy_online = ?, privacy_profile = ?, privacy_status = ?,
       status_audience_ids = ?, notify_requests = ?, notify_messages = ?, notify_groups = ?,
       notify_calls = ?, notify_status = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    privacyLastSeen,
    privacyOnline,
    privacyProfile,
    privacyStatus,
    statusAudienceIds,
    notifyRequests,
    notifyMessages,
    notifyGroups,
    notifyCalls,
    notifyStatus,
    Date.now(),
    userId
  );

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
  res.json({ user: formatUserProfile(updated) });
});

app.get('/api/users/:id/profile', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const targetId = req.params.id;
  const viewer = db.prepare(`SELECT interests FROM users WHERE id = ?`).get(viewerId) as
    | { interests: string }
    | undefined;
  const target = db.prepare(`SELECT * FROM users WHERE id = ?`).get(targetId) as DbUserRow | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const rel = getRelationship(viewerId, targetId);
  if (rel.relationship === 'BLOCKED') {
    res.status(403).json({ error: 'Profile unavailable.' });
    return;
  }

  const connected = rel.relationship === 'ACCEPTED' || rel.relationship === 'SELF';
  const vis =
    viewerId === targetId
      ? { isOnline: Boolean(target.is_online), lastSeen: target.last_seen, bio: target.bio }
      : applyVisibilityForViewer(viewerId, target, connected);

  const viewerInterests = parseInterests(viewer?.interests);
  const targetInterests = parseInterests(target.interests);

  res.json({
    user: {
      id: target.id,
      username: target.username,
      displayName: target.display_name,
      bio: vis.bio,
      avatarUrl: target.avatar_url,
      interests: targetInterests,
      sharedInterests: computeSharedInterests(viewerInterests, targetInterests),
      isOnline: vis.isOnline,
      lastSeen: vis.lastSeen,
      connectionsCount: getConnectionsCount(target.id),
      relationship: rel.relationship,
      requestId: rel.requestId,
      conversationId: connected && viewerId !== targetId ? directConversationId(viewerId, targetId) : undefined,
    },
  });
});

// --- Discover, Recommendations & Connection Management ---

app.get('/api/discover', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const q = sanitizeText(req.query.q, 64).toLowerCase();
  const interestFilter = sanitizeText(req.query.interest, 64);

  const viewerRow = db.prepare(`SELECT interests FROM users WHERE id = ?`).get(viewerId) as
    | { interests: string }
    | undefined;
  const viewerInterests = parseInterests(viewerRow?.interests);

  const allOtherRows = db
    .prepare(`SELECT * FROM users WHERE id != ? ORDER BY is_online DESC, created_at DESC LIMIT 120`)
    .all(viewerId) as DbUserRow[];

  const hydratedAll = allOtherRows
    .filter((u) => !isBlockedBetween(viewerId, u.id))
    .map((u) => {
      const rel = getRelationship(viewerId, u.id);
      const connected = rel.relationship === 'ACCEPTED';
      const vis = applyVisibilityForViewer(viewerId, u, connected);
      const interests = parseInterests(u.interests);
      const sharedInterests = computeSharedInterests(viewerInterests, interests);
      return {
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        bio: vis.bio,
        avatarUrl: u.avatar_url,
        interests,
        sharedInterests,
        isOnline: vis.isOnline,
        lastSeen: vis.lastSeen,
        connectionsCount: getConnectionsCount(u.id),
        relationship: rel.relationship,
        requestId: rel.requestId,
        conversationId: connected ? directConversationId(viewerId, u.id) : undefined,
      };
    });

  // Apply search (username, displayName, or interest) and interest filter
  const users = hydratedAll.filter((u) => {
    if (interestFilter && !u.interests.includes(interestFilter)) {
      return false;
    }
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      u.interests.some((int) => int.toLowerCase().includes(q))
    );
  });

  // "People You May Know": non-connected users prioritized by shared interests
  const peopleYouMayKnow = hydratedAll
    .filter((u) => u.relationship !== 'ACCEPTED')
    .sort((a, b) => {
      if (b.sharedInterests.length !== a.sharedInterests.length) {
        return b.sharedInterests.length - a.sharedInterests.length;
      }
      return b.connectionsCount - a.connectionsCount;
    })
    .slice(0, 12);

  res.json({ users, peopleYouMayKnow });
});

app.get('/api/connections', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const viewerRow = db.prepare(`SELECT interests FROM users WHERE id = ?`).get(viewerId) as
    | { interests: string }
    | undefined;
  const viewerInterests = parseInterests(viewerRow?.interests);

  const rows = db
    .prepare(
      `SELECT u.* FROM connections c
       JOIN users u ON u.id = CASE WHEN c.user_a = ? THEN c.user_b ELSE c.user_a END
       WHERE c.user_a = ? OR c.user_b = ?
       ORDER BY u.display_name ASC`
    )
    .all(viewerId, viewerId, viewerId) as DbUserRow[];

  const connections = rows
    .filter((u) => !isBlockedBetween(viewerId, u.id))
    .map((u) => {
      const vis = applyVisibilityForViewer(viewerId, u, true);
      const interests = parseInterests(u.interests);
      return {
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        bio: vis.bio,
        avatarUrl: u.avatar_url,
        interests,
        sharedInterests: computeSharedInterests(viewerInterests, interests),
        isOnline: vis.isOnline,
        lastSeen: vis.lastSeen,
        connectionsCount: getConnectionsCount(u.id),
        relationship: 'ACCEPTED' as const,
        conversationId: directConversationId(viewerId, u.id),
      };
    });

  res.json({ connections });
});

app.get('/api/connections/requests', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const viewerRow = db.prepare(`SELECT interests FROM users WHERE id = ?`).get(viewerId) as
    | { interests: string }
    | undefined;
  const viewerInterests = parseInterests(viewerRow?.interests);

  const incomingRows = db
    .prepare(
      `SELECT cr.*, u.username, u.display_name, u.bio, u.avatar_url, u.interests
       FROM connection_requests cr
       JOIN users u ON u.id = cr.sender_id
       WHERE cr.receiver_id = ? AND cr.status = 'pending'
       ORDER BY cr.created_at DESC`
    )
    .all(viewerId) as Array<{
    id: string;
    sender_id: string;
    receiver_id: string;
    status: 'pending';
    created_at: number;
    username: string;
    display_name: string;
    bio: string;
    avatar_url: string;
    interests: string;
  }>;

  const sentRows = db
    .prepare(
      `SELECT cr.*, u.username, u.display_name, u.bio, u.avatar_url, u.interests
       FROM connection_requests cr
       JOIN users u ON u.id = cr.receiver_id
       WHERE cr.sender_id = ? AND cr.status = 'pending'
       ORDER BY cr.created_at DESC`
    )
    .all(viewerId) as Array<{
    id: string;
    sender_id: string;
    receiver_id: string;
    status: 'pending';
    created_at: number;
    username: string;
    display_name: string;
    bio: string;
    avatar_url: string;
    interests: string;
  }>;

  res.json({
    incoming: incomingRows
      .filter((r) => !isBlockedBetween(viewerId, r.sender_id))
      .map((r) => {
        const interests = parseInterests(r.interests);
        return {
          id: r.id,
          senderId: r.sender_id,
          receiverId: r.receiver_id,
          status: r.status,
          createdAt: r.created_at,
          user: {
            id: r.sender_id,
            username: r.username,
            displayName: r.display_name,
            bio: r.bio,
            avatarUrl: r.avatar_url,
            interests,
            sharedInterests: computeSharedInterests(viewerInterests, interests),
          },
        };
      }),
    sent: sentRows
      .filter((r) => !isBlockedBetween(viewerId, r.receiver_id))
      .map((r) => {
        const interests = parseInterests(r.interests);
        return {
          id: r.id,
          senderId: r.sender_id,
          receiverId: r.receiver_id,
          status: r.status,
          createdAt: r.created_at,
          user: {
            id: r.receiver_id,
            username: r.username,
            displayName: r.display_name,
            bio: r.bio,
            avatarUrl: r.avatar_url,
            interests,
            sharedInterests: computeSharedInterests(viewerInterests, interests),
          },
        };
      }),
  });
});

app.post('/api/connections/request', requireAuth, rateLimitMiddleware('conn-req', 40, 10 * 60 * 1000), (req: AuthedRequest, res) => {
  const senderId = req.userId!;
  const targetUserId = sanitizeText(req.body?.targetUserId, 128);

  if (!targetUserId || targetUserId === senderId) {
    res.status(400).json({ error: 'Cannot send a connection request to yourself.' });
    return;
  }

  const target = db.prepare(`SELECT id, display_name FROM users WHERE id = ?`).get(targetUserId) as
    | { id: string; display_name: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Target user does not exist.' });
    return;
  }

  if (isBlockedBetween(senderId, targetUserId)) {
    res.status(403).json({ error: 'Cannot send a connection request to this user.' });
    return;
  }

  if (areConnected(senderId, targetUserId)) {
    res.status(409).json({ error: 'You are already connected with this user.' });
    return;
  }

  const duplicate = db
    .prepare(
      `SELECT id, sender_id FROM connection_requests
       WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
       AND status = 'pending' LIMIT 1`
    )
    .get(senderId, targetUserId, targetUserId, senderId) as { id: string; sender_id: string } | undefined;

  if (duplicate) {
    res.status(409).json({
      error:
        duplicate.sender_id === senderId
          ? 'Connection invitation already sent.'
          : 'This user has already sent you a connection invitation.',
    });
    return;
  }

  const reqId = `creq_${crypto.randomUUID()}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO connection_requests (id, sender_id, receiver_id, status, created_at, updated_at)
     VALUES (?, ?, ?, 'pending', ?, ?)`
  ).run(reqId, senderId, targetUserId, now, now);

  const sender = db.prepare(`SELECT display_name, username FROM users WHERE id = ?`).get(senderId) as {
    display_name: string;
    username: string;
  };

  createNotification({
    userId: targetUserId,
    actorId: senderId,
    type: 'connection_request',
    title: 'New connection request',
    body: `${sender.display_name} (@${sender.username}) wants to connect with you.`,
    entityId: reqId,
  });

  sendToUser(targetUserId, { type: 'connection:update', action: 'request_received', userId: senderId });
  sendToUser(senderId, { type: 'connection:update', action: 'request_sent', userId: targetUserId });

  res.status(201).json({ ok: true, requestId: reqId });
});

app.post('/api/connections/requests/:id/respond', requireAuth, (req: AuthedRequest, res) => {
  const receiverId = req.userId!;
  const requestId = req.params.id;
  const action = req.body?.action === 'accept' ? 'accept' : req.body?.action === 'reject' ? 'reject' : null;

  if (!action) {
    res.status(400).json({ error: 'Invalid response action.' });
    return;
  }

  const reqRow = db
    .prepare(`SELECT * FROM connection_requests WHERE id = ?`)
    .get(requestId) as
    | { id: string; sender_id: string; receiver_id: string; status: string }
    | undefined;

  if (!reqRow || reqRow.receiver_id !== receiverId) {
    res.status(404).json({ error: 'Connection request not found.' });
    return;
  }

  if (reqRow.status !== 'pending') {
    res.status(409).json({ error: 'This connection request has already been handled.' });
    return;
  }

  const now = Date.now();
  if (action === 'reject') {
    const info = db
      .prepare(`UPDATE connection_requests SET status = 'rejected', updated_at = ? WHERE id = ? AND status = 'pending'`)
      .run(now, requestId);
    if (info.changes === 0) {
      res.status(409).json({ error: 'This connection request has already been handled.' });
      return;
    }
    sendToUser(reqRow.sender_id, { type: 'connection:update', action: 'rejected', userId: receiverId });
    sendToUser(receiverId, { type: 'connection:update', action: 'rejected', userId: reqRow.sender_id });
    res.json({ ok: true, status: 'rejected' });
    return;
  }

  if (isBlockedBetween(reqRow.sender_id, receiverId)) {
    res.status(403).json({ error: 'Cannot accept request because one user has blocked the other.' });
    return;
  }

  const [u1, u2] = canonicalPair(reqRow.sender_id, receiverId);
  const connId = connectionIdFor(u1, u2);
  const convId = directConversationId(u1, u2);

  // Atomic transaction checking status = 'pending' to handle concurrent acceptances safely
  const acceptedOk = db.transaction(() => {
    const info = db
      .prepare(`UPDATE connection_requests SET status = 'accepted', updated_at = ? WHERE id = ? AND status = 'pending'`)
      .run(now, requestId);
    if (info.changes === 0) return false;

    db.prepare(`INSERT OR IGNORE INTO connections (id, user_a, user_b, created_at) VALUES (?, ?, ?, ?)`).run(
      connId,
      u1,
      u2,
      now
    );

    const existingConv = db.prepare(`SELECT 1 FROM conversations WHERE id = ?`).get(convId);
    if (!existingConv) {
      db.prepare(
        `INSERT INTO conversations (id, type, name, description, avatar_url, created_by, last_message_preview, last_message_at, created_at, updated_at)
         VALUES (?, 'direct', '', '', '', ?, 'Connected — say hello', ?, ?, ?)`
      ).run(convId, receiverId, now, now, now);
    }

    db.prepare(
      `INSERT OR IGNORE INTO conversation_participants (conversation_id, user_id, role, joined_at)
       VALUES (?, ?, 'member', ?)`
    ).run(convId, u1, now);
    db.prepare(
      `INSERT OR IGNORE INTO conversation_participants (conversation_id, user_id, role, joined_at)
       VALUES (?, ?, 'member', ?)`
    ).run(convId, u2, now);
    return true;
  })();

  if (!acceptedOk) {
    res.status(409).json({ error: 'This connection request has already been handled.' });
    return;
  }

  const receiver = db.prepare(`SELECT display_name, username FROM users WHERE id = ?`).get(receiverId) as {
    display_name: string;
    username: string;
  };

  createNotification({
    userId: reqRow.sender_id,
    actorId: receiverId,
    type: 'connection_accepted',
    title: 'Connection accepted',
    body: `${receiver.display_name} (@${receiver.username}) accepted your connection request. You can now message each other.`,
    entityId: convId,
  });

  sendToUser(reqRow.sender_id, { type: 'connection:update', action: 'accepted', userId: receiverId });
  sendToUser(receiverId, { type: 'connection:update', action: 'accepted', userId: reqRow.sender_id });
  sendToUser(reqRow.sender_id, { type: 'conversation:update', conversationId: convId });
  sendToUser(receiverId, { type: 'conversation:update', conversationId: convId });

  res.json({ ok: true, status: 'accepted', conversationId: convId });
});

app.post('/api/connections/requests/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  const senderId = req.userId!;
  const requestId = req.params.id;
  const reqRow = db
    .prepare(`SELECT * FROM connection_requests WHERE id = ?`)
    .get(requestId) as { id: string; sender_id: string; receiver_id: string; status: string } | undefined;

  if (!reqRow || reqRow.sender_id !== senderId) {
    res.status(404).json({ error: 'Pending invitation not found.' });
    return;
  }
  if (reqRow.status !== 'pending') {
    res.status(409).json({ error: 'Invitation is no longer pending.' });
    return;
  }

  db.prepare(`UPDATE connection_requests SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(
    Date.now(),
    requestId
  );

  sendToUser(reqRow.receiver_id, { type: 'connection:update', action: 'cancelled', userId: senderId });
  sendToUser(senderId, { type: 'connection:update', action: 'cancelled', userId: reqRow.receiver_id });

  res.json({ ok: true });
});

app.delete('/api/connections/:userId', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const targetId = req.params.userId;
  const [u1, u2] = canonicalPair(viewerId, targetId);
  const convId = directConversationId(viewerId, targetId);

  db.prepare(`DELETE FROM connections WHERE user_a = ? AND user_b = ?`).run(u1, u2);

  sendToUser(viewerId, { type: 'connection:update', action: 'removed', userId: targetId });
  sendToUser(targetId, { type: 'connection:update', action: 'removed', userId: viewerId });
  sendToUser(viewerId, { type: 'conversation:update', conversationId: convId });
  sendToUser(targetId, { type: 'conversation:update', conversationId: convId });

  res.json({ ok: true });
});

// --- Block & Report ---

app.get('/api/blocks', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const rows = db
    .prepare(
      `SELECT b.blocked_id, b.created_at, u.username, u.display_name, u.avatar_url
       FROM blocked_users b JOIN users u ON u.id = b.blocked_id
       WHERE b.blocker_id = ? ORDER BY b.created_at DESC`
    )
    .all(userId) as Array<{
    blocked_id: string;
    created_at: number;
    username: string;
    display_name: string;
    avatar_url: string;
  }>;

  res.json({
    blocked: rows.map((r) => ({
      id: r.blocked_id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/blocks/:userId', requireAuth, (req: AuthedRequest, res) => {
  const blockerId = req.userId!;
  const targetId = req.params.userId;
  if (blockerId === targetId) {
    res.status(400).json({ error: 'Cannot block yourself.' });
    return;
  }

  const now = Date.now();
  const blockId = `${blockerId}_${targetId}`;
  const [u1, u2] = canonicalPair(blockerId, targetId);
  const convId = directConversationId(blockerId, targetId);

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO blocked_users (id, blocker_id, blocked_id, reason, created_at) VALUES (?, ?, ?, '', ?)`
    ).run(blockId, blockerId, targetId, now);
    db.prepare(`DELETE FROM connections WHERE user_a = ? AND user_b = ?`).run(u1, u2);
    db.prepare(
      `UPDATE connection_requests SET status = 'cancelled', updated_at = ?
       WHERE status = 'pending' AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))`
    ).run(now, blockerId, targetId, targetId, blockerId);
  });
  tx();

  sendToUser(blockerId, { type: 'connection:update', action: 'blocked', userId: targetId });
  sendToUser(targetId, { type: 'connection:update', action: 'blocked', userId: blockerId });
  sendToUser(blockerId, { type: 'conversation:update', conversationId: convId });
  sendToUser(targetId, { type: 'conversation:update', conversationId: convId });

  res.json({ ok: true });
});

app.delete('/api/blocks/:userId', requireAuth, (req: AuthedRequest, res) => {
  const blockerId = req.userId!;
  const targetId = req.params.userId;
  db.prepare(`DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`).run(blockerId, targetId);
  sendToUser(blockerId, { type: 'connection:update', action: 'unblocked', userId: targetId });
  sendToUser(targetId, { type: 'connection:update', action: 'unblocked', userId: blockerId });
  res.json({ ok: true });
});

app.post('/api/reports', requireAuth, rateLimitMiddleware('reports', 10, 60 * 60 * 1000), (req: AuthedRequest, res) => {
  const reporterId = req.userId!;
  const reportedId = sanitizeText(req.body?.reportedUserId, 128);
  const reason = sanitizeText(req.body?.reason, 100);
  const details = sanitizeText(req.body?.details, 500);

  if (!reportedId || reportedId === reporterId || !reason) {
    res.status(400).json({ error: 'Reported user and reason are required.' });
    return;
  }

  const id = `rep_${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO reports (id, reporter_id, reported_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, reporterId, reportedId, reason, details, Date.now());

  res.status(201).json({ ok: true });
});

// --- Conversations & Real-Time Messaging ---

app.get('/api/conversations', requireAuth, (req: AuthedRequest, res) => {
  res.json({ conversations: getConversationsForUser(req.userId!) });
});

app.get('/api/conversations/:id/messages', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;
  const searchQuery = sanitizeText(req.query.q, 100).toLowerCase();

  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  const participant = db
    .prepare(`SELECT cleared_before_at FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(conversationId, userId) as { cleared_before_at: number };

  const rows = db
    .prepare(
      `SELECT * FROM messages
       WHERE conversation_id = ? AND created_at > ?
       ORDER BY created_at ASC LIMIT 500`
    )
    .all(conversationId, participant?.cleared_before_at || 0) as Array<any>;

  const deliveredIds: string[] = [];
  for (const row of rows) {
    if (row.sender_id !== userId) {
      const delivered = safeJsonArray(row.delivered_to);
      if (!delivered.includes(userId)) {
        delivered.push(userId);
        db.prepare(`UPDATE messages SET delivered_to = ? WHERE id = ?`).run(JSON.stringify(delivered), row.id);
        row.delivered_to = JSON.stringify(delivered);
        deliveredIds.push(row.id);
      }
    }
  }
  if (deliveredIds.length > 0) {
    sendToConversation(
      conversationId,
      {
        type: 'message:delivered',
        conversationId,
        userId,
        messageIds: deliveredIds,
      },
      userId
    );
  }

  let hydrated = rows
    .filter((row) => !safeJsonArray(row.deleted_for_users).includes(userId))
    .map((row) => hydrateMessage(row, userId));

  if (searchQuery) {
    hydrated = hydrated.filter(
      (m) =>
        !m.deletedForEveryone &&
        (m.content.toLowerCase().includes(searchQuery) ||
          m.mediaName.toLowerCase().includes(searchQuery))
    );
  }

  res.json({ messages: hydrated });
});

const WALLPAPER_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_WALLPAPER_BYTES = 10 * 1024 * 1024;

app.post('/api/upload', requireAuth, rateLimitMiddleware('upload', 40, 10 * 60 * 1000), upload.single('file'), (req: AuthedRequest, res) => {
  const userId = req.userId!;
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded or unsupported file type.' });
    return;
  }

  const rawScope = req.body?.scope;
  const scope = rawScope === 'status' ? 'status' : rawScope === 'wallpaper' ? 'wallpaper' : 'chat';
  const scopeId = sanitizeText(req.body?.scopeId, 128);

  if (scope === 'chat' || scope === 'wallpaper') {
    const access = canAccessConversation(userId, scopeId);
    if (!access.allowed) {
      fs.unlinkSync(req.file.path);
      res.status(403).json({ error: access.reason || 'Media upload requires an active conversation.' });
      return;
    }
  }

  if (scope === 'wallpaper') {
    if (!WALLPAPER_MIME_TYPES.has(req.file.mimetype)) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Wallpapers must be JPG, PNG, or WEBP images.' });
      return;
    }
    if (req.file.size > MAX_WALLPAPER_BYTES) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Wallpaper image must be 10 MB or smaller.' });
      return;
    }
  }

  db.prepare(
    `INSERT INTO media_assets (filename, uploader_id, scope, scope_id, mime_type, size, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(req.file.filename, userId, scope, scopeId, req.file.mimetype, req.file.size, Date.now());

  res.status(201).json({
    url: `/api/media/${req.file.filename}`,
    name: req.file.originalname.slice(0, 120),
    mime: req.file.mimetype,
    size: req.file.size,
  });
});

app.post('/api/conversations/:id/messages', requireAuth, rateLimitMiddleware('send-msg', 90, 60 * 1000), (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;

  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed || !access.conversation) {
    res.status(403).json({ error: access.reason || 'Forbidden.' });
    return;
  }

  const allowedTypes = ['text', 'image', 'video', 'audio', 'document'];
  const type = allowedTypes.includes(req.body?.type) ? req.body.type : 'text';
  const content = sanitizeText(req.body?.content, 4000);
  const mediaUrl = sanitizeText(req.body?.mediaUrl, 512);
  const mediaName = sanitizeText(req.body?.mediaName, 160);
  const mediaMime = sanitizeText(req.body?.mediaMime, 120);
  const mediaSize = Number(req.body?.mediaSize || 0) || 0;
  const mediaDuration = Number(req.body?.mediaDuration || 0) || 0;
  const replyToId = req.body?.replyToId ? sanitizeText(req.body.replyToId, 128) : null;

  if (type === 'text' && !content) {
    res.status(400).json({ error: 'Message text cannot be empty.' });
    return;
  }
  if (type !== 'text' && !mediaUrl) {
    res.status(400).json({ error: 'Media attachment is required.' });
    return;
  }

  const now = Date.now();
  const msgId = `msg_${crypto.randomUUID()}`;

  const otherParticipants = db
    .prepare(`SELECT user_id, is_muted FROM conversation_participants WHERE conversation_id = ? AND user_id != ?`)
    .all(conversationId, userId) as Array<{ user_id: string; is_muted: number }>;

  const deliveredTo = [userId];
  for (const p of otherParticipants) {
    if (isUserSocketOnline(p.user_id)) {
      deliveredTo.push(p.user_id);
    }
  }

  const previewText =
    type === 'text'
      ? content.slice(0, 120)
      : type === 'image'
      ? 'Photo'
      : type === 'video'
      ? 'Video'
      : type === 'audio'
      ? 'Voice message'
      : `Document: ${mediaName || 'File'}`;

  db.prepare(
    `INSERT INTO messages (
       id, conversation_id, sender_id, type, content, media_url, media_name, media_mime,
       media_size, media_duration, reply_to_id, forwarded_from_id, delivered_to, read_by,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
  ).run(
    msgId,
    conversationId,
    userId,
    type,
    content,
    mediaUrl,
    mediaName,
    mediaMime,
    mediaSize,
    mediaDuration,
    replyToId,
    JSON.stringify(deliveredTo),
    JSON.stringify([userId]),
    now,
    now
  );

  db.prepare(
    `UPDATE conversations SET last_message_id = ?, last_message_preview = ?, last_message_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(msgId, previewText, now, now, conversationId);

  db.prepare(
    `UPDATE conversation_participants SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?`
  ).run(now, conversationId, userId);

  const rawRow = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId);
  const hydrated = hydrateMessage(rawRow as any, userId);

  sendToConversation(conversationId, {
    type: 'message:new',
    conversationId,
    message: hydrated,
  });

  const sender = db.prepare(`SELECT display_name FROM users WHERE id = ?`).get(userId) as { display_name: string };
  for (const p of otherParticipants) {
    if (!p.is_muted) {
      createNotification({
        userId: p.user_id,
        actorId: userId,
        type: access.conversation.type === 'group' ? 'group_message' : 'message',
        title:
          access.conversation.type === 'group'
            ? `${sender.display_name} in ${access.conversation.name}`
            : sender.display_name,
        body: previewText,
        entityId: conversationId,
      });
    }
  }

  res.status(201).json({ message: hydrated });
});

app.post('/api/conversations/:id/read', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;
  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  const now = Date.now();
  db.prepare(
    `UPDATE conversation_participants SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?`
  ).run(now, conversationId, userId);

  const unreadMsgs = db
    .prepare(`SELECT id, read_by, delivered_to FROM messages WHERE conversation_id = ? AND sender_id != ?`)
    .all(conversationId, userId) as Array<{ id: string; read_by: string; delivered_to: string }>;

  for (const m of unreadMsgs) {
    const readBy = safeJsonArray(m.read_by);
    const deliveredTo = safeJsonArray(m.delivered_to);
    let changed = false;
    if (!readBy.includes(userId)) {
      readBy.push(userId);
      changed = true;
    }
    if (!deliveredTo.includes(userId)) {
      deliveredTo.push(userId);
      changed = true;
    }
    if (changed) {
      db.prepare(`UPDATE messages SET read_by = ?, delivered_to = ? WHERE id = ?`).run(
        JSON.stringify(readBy),
        JSON.stringify(deliveredTo),
        m.id
      );
    }
  }

  sendToConversation(
    conversationId,
    { type: 'message:read', conversationId, userId, readAt: now },
    userId
  );

  res.json({ ok: true, readAt: now });
});

app.patch('/api/conversations/:id/settings', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;
  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  const participant = db
    .prepare(`SELECT is_muted, is_archived FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(conversationId, userId) as { is_muted: number; is_archived: number };

  const isMuted = req.body?.isMuted !== undefined ? (req.body.isMuted ? 1 : 0) : participant.is_muted;
  const isArchived =
    req.body?.isArchived !== undefined ? (req.body.isArchived ? 1 : 0) : participant.is_archived;

  db.prepare(
    `UPDATE conversation_participants SET is_muted = ?, is_archived = ? WHERE conversation_id = ? AND user_id = ?`
  ).run(isMuted, isArchived, conversationId, userId);

  res.json({ ok: true, isMuted: Boolean(isMuted), isArchived: Boolean(isArchived) });
});

app.post('/api/conversations/:id/clear', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;
  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  const now = Date.now();
  db.prepare(
    `UPDATE conversation_participants SET cleared_before_at = ?, last_read_at = ? WHERE conversation_id = ? AND user_id = ?`
  ).run(now, now, conversationId, userId);

  res.json({ ok: true });
});

app.get('/api/conversations/:id/appearance', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;
  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason || 'Forbidden.' });
    return;
  }
  res.json({ appearance: getChatAppearance(userId, conversationId) });
});

app.patch('/api/conversations/:id/appearance', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;
  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason || 'Forbidden.' });
    return;
  }

  const current = getChatAppearance(userId, conversationId);

  const rawTheme = req.body?.themeId;
  const themeId =
    rawTheme !== undefined && VALID_CHAT_THEMES.has(rawTheme)
      ? rawTheme
      : current.themeId;

  const rawKind = req.body?.wallpaperKind;
  const wallpaperKind =
    rawKind === 'none' || rawKind === 'gallery' || rawKind === 'custom'
      ? rawKind
      : current.wallpaperKind;

  let wallpaperValue = current.wallpaperValue;
  if (wallpaperKind === 'none') {
    wallpaperValue = '';
  } else if (wallpaperKind === 'gallery') {
    const candidate = sanitizeText(req.body?.wallpaperValue ?? current.wallpaperValue, 80);
    if (!/^[a-zA-Z0-9_-]+$/.test(candidate)) {
      res.status(400).json({ error: 'Invalid gallery wallpaper selection.' });
      return;
    }
    wallpaperValue = candidate;
  } else if (wallpaperKind === 'custom') {
    const candidate = sanitizeText(req.body?.wallpaperValue ?? current.wallpaperValue, 256);
    const match = candidate.match(/^\/api\/media\/([a-zA-Z0-9_.-]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Invalid custom wallpaper reference.' });
      return;
    }
    const ownedAsset = db
      .prepare(`SELECT filename, uploader_id, scope FROM media_assets WHERE filename = ?`)
      .get(match[1]) as { filename: string; uploader_id: string; scope: string } | undefined;
    if (!ownedAsset || ownedAsset.uploader_id !== userId || ownedAsset.scope !== 'wallpaper') {
      res.status(403).json({ error: 'Custom wallpaper does not belong to your account.' });
      return;
    }
    wallpaperValue = candidate;
  }

  const rawBrightness = req.body?.wallpaperBrightness;
  const wallpaperBrightness =
    rawBrightness !== undefined && Number.isFinite(Number(rawBrightness))
      ? Math.min(1.3, Math.max(0.4, Number(rawBrightness)))
      : current.wallpaperBrightness;

  const rawOverlay = req.body?.wallpaperOverlay;
  const wallpaperOverlay =
    rawOverlay !== undefined && Number.isFinite(Number(rawOverlay))
      ? Math.min(0.65, Math.max(0, Number(rawOverlay)))
      : current.wallpaperOverlay;

  const rawPos = req.body?.wallpaperPosition;
  const wallpaperPosition =
    rawPos !== undefined && VALID_WALLPAPER_POSITIONS.has(rawPos)
      ? rawPos
      : current.wallpaperPosition;

  const now = Date.now();
  db.prepare(
    `INSERT INTO conversation_appearances (
       user_id, conversation_id, theme_id, wallpaper_kind, wallpaper_value,
       wallpaper_brightness, wallpaper_position, wallpaper_overlay, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, conversation_id) DO UPDATE SET
       theme_id = excluded.theme_id,
       wallpaper_kind = excluded.wallpaper_kind,
       wallpaper_value = excluded.wallpaper_value,
       wallpaper_brightness = excluded.wallpaper_brightness,
       wallpaper_position = excluded.wallpaper_position,
       wallpaper_overlay = excluded.wallpaper_overlay,
       updated_at = excluded.updated_at`
  ).run(
    userId,
    conversationId,
    themeId,
    wallpaperKind,
    wallpaperValue,
    wallpaperBrightness,
    wallpaperPosition,
    wallpaperOverlay,
    now
  );

  const appearance = getChatAppearance(userId, conversationId);
  sendToUser(userId, { type: 'conversation:update', conversationId });
  res.json({ ok: true, appearance });
});

app.delete('/api/conversations/:id/appearance', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const conversationId = req.params.id;
  const access = canAccessConversation(userId, conversationId);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason || 'Forbidden.' });
    return;
  }

  db.prepare(
    `DELETE FROM conversation_appearances WHERE user_id = ? AND conversation_id = ?`
  ).run(userId, conversationId);

  sendToUser(userId, { type: 'conversation:update', conversationId });
  res.json({ ok: true, appearance: { ...DEFAULT_CHAT_APPEARANCE } });
});

app.patch('/api/messages/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const messageId = req.params.id;
  const content = sanitizeText(req.body?.content, 4000);

  if (!content) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }

  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId) as any;
  if (!msg || msg.sender_id !== userId) {
    res.status(403).json({ error: 'You can only edit your own messages.' });
    return;
  }
  if (msg.deleted_for_everyone) {
    res.status(400).json({ error: 'Deleted messages cannot be edited.' });
    return;
  }

  const access = canAccessConversation(userId, msg.conversation_id);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  const now = Date.now();
  db.prepare(`UPDATE messages SET content = ?, is_edited = 1, updated_at = ? WHERE id = ?`).run(
    content,
    now,
    messageId
  );

  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId);
  const hydrated = hydrateMessage(updated as any, userId);
  sendToConversation(msg.conversation_id, {
    type: 'message:update',
    conversationId: msg.conversation_id,
    message: hydrated,
  });

  res.json({ message: hydrated });
});

app.delete('/api/messages/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const messageId = req.params.id;
  const scope = req.query.scope === 'everyone' ? 'everyone' : 'self';

  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId) as any;
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }

  const access = canAccessConversation(userId, msg.conversation_id);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  if (scope === 'everyone') {
    if (msg.sender_id !== userId) {
      res.status(403).json({ error: 'Only the sender can delete a message for everyone.' });
      return;
    }
    const now = Date.now();
    db.prepare(
      `UPDATE messages SET deleted_for_everyone = 1, content = '', media_url = '', is_pinned = 0, updated_at = ? WHERE id = ?`
    ).run(now, messageId);
    const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId);
    const hydrated = hydrateMessage(updated as any, userId);
    sendToConversation(msg.conversation_id, {
      type: 'message:update',
      conversationId: msg.conversation_id,
      message: hydrated,
    });
    res.json({ ok: true, message: hydrated });
    return;
  }

  const deletedFor = safeJsonArray(msg.deleted_for_users);
  if (!deletedFor.includes(userId)) {
    deletedFor.push(userId);
    db.prepare(`UPDATE messages SET deleted_for_users = ? WHERE id = ?`).run(
      JSON.stringify(deletedFor),
      messageId
    );
  }
  res.json({ ok: true });
});

app.post('/api/messages/:id/pin', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const messageId = req.params.id;
  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId) as any;
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  const access = canAccessConversation(userId, msg.conversation_id);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  const nextPinned = msg.is_pinned ? 0 : 1;
  db.prepare(`UPDATE messages SET is_pinned = ?, updated_at = ? WHERE id = ?`).run(
    nextPinned,
    Date.now(),
    messageId
  );

  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId);
  const hydrated = hydrateMessage(updated as any, userId);
  sendToConversation(msg.conversation_id, {
    type: 'message:update',
    conversationId: msg.conversation_id,
    message: hydrated,
  });

  res.json({ message: hydrated });
});

app.post('/api/messages/:id/star', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const messageId = req.params.id;
  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId) as any;
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  const access = canAccessConversation(userId, msg.conversation_id);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason });
    return;
  }

  const starredBy = safeJsonArray(msg.starred_by);
  const idx = starredBy.indexOf(userId);
  if (idx === -1) starredBy.push(userId);
  else starredBy.splice(idx, 1);

  db.prepare(`UPDATE messages SET starred_by = ? WHERE id = ?`).run(
    JSON.stringify(starredBy),
    messageId
  );

  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId);
  res.json({ message: hydrateMessage(updated as any, userId) });
});

app.post('/api/messages/:id/forward', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const messageId = req.params.id;
  const targetConversationId = sanitizeText(req.body?.targetConversationId, 128);

  const sourceMsg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId) as any;
  if (!sourceMsg || sourceMsg.deleted_for_everyone) {
    res.status(404).json({ error: 'Original message not found.' });
    return;
  }

  const srcAccess = canAccessConversation(userId, sourceMsg.conversation_id);
  const dstAccess = canAccessConversation(userId, targetConversationId);
  if (!srcAccess.allowed || !dstAccess.allowed) {
    res.status(403).json({ error: 'You are not authorized to forward to that conversation.' });
    return;
  }

  const now = Date.now();
  const newId = `msg_${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO messages (
       id, conversation_id, sender_id, type, content, media_url, media_name, media_mime,
       media_size, media_duration, reply_to_id, forwarded_from_id, delivered_to, read_by,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
  ).run(
    newId,
    targetConversationId,
    userId,
    sourceMsg.type,
    sourceMsg.content,
    sourceMsg.media_url,
    sourceMsg.media_name,
    sourceMsg.media_mime,
    sourceMsg.media_size,
    sourceMsg.media_duration,
    sourceMsg.id,
    JSON.stringify([userId]),
    JSON.stringify([userId]),
    now,
    now
  );

  const previewText =
    sourceMsg.type === 'text' ? sourceMsg.content.slice(0, 120) : `Forwarded ${sourceMsg.type}`;

  db.prepare(
    `UPDATE conversations SET last_message_id = ?, last_message_preview = ?, last_message_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(newId, previewText, now, now, targetConversationId);

  const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(newId);
  const hydrated = hydrateMessage(row as any, userId);

  sendToConversation(targetConversationId, {
    type: 'message:new',
    conversationId: targetConversationId,
    message: hydrated,
  });

  res.status(201).json({ message: hydrated });
});

// --- Groups ---

app.post('/api/groups', requireAuth, (req: AuthedRequest, res) => {
  const creatorId = req.userId!;
  const name = sanitizeText(req.body?.name, 100);
  const description = sanitizeText(req.body?.description, 300);
  const avatarUrl = sanitizeText(req.body?.avatarUrl, 512);
  const memberIds: string[] = Array.isArray(req.body?.memberIds)
    ? Array.from(new Set(req.body.memberIds.filter((id: unknown) => typeof id === 'string')))
    : [];

  if (!name) {
    res.status(400).json({ error: 'Group name is required.' });
    return;
  }

  const verifiedMembers: string[] = [];
  for (const mId of memberIds) {
    if (mId === creatorId) continue;
    if (!areConnected(creatorId, mId)) {
      res.status(403).json({
        error: 'Only mutually accepted connections can be added to a group.',
      });
      return;
    }
    verifiedMembers.push(mId);
  }

  const groupId = `grp_${crypto.randomUUID()}`;
  const now = Date.now();
  const creator = db.prepare(`SELECT display_name FROM users WHERE id = ?`).get(creatorId) as {
    display_name: string;
  };

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO conversations (id, type, name, description, avatar_url, created_by, last_message_preview, last_message_at, created_at, updated_at)
       VALUES (?, 'group', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(groupId, name, description, avatarUrl, creatorId, `${creator.display_name} created "${name}"`, now, now, now);

    db.prepare(
      `INSERT INTO conversation_participants (conversation_id, user_id, role, joined_at)
       VALUES (?, ?, 'admin', ?)`
    ).run(groupId, creatorId, now);

    for (const mId of verifiedMembers) {
      db.prepare(
        `INSERT INTO conversation_participants (conversation_id, user_id, role, joined_at)
         VALUES (?, ?, 'member', ?)`
      ).run(groupId, mId, now);
    }

    const sysId = `msg_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO messages (id, conversation_id, sender_id, type, content, created_at, updated_at)
       VALUES (?, ?, ?, 'system', ?, ?, ?)`
    ).run(sysId, groupId, creatorId, `${creator.display_name} created this group`, now, now);
  });
  tx();

  for (const mId of verifiedMembers) {
    createNotification({
      userId: mId,
      actorId: creatorId,
      type: 'group_invite',
      title: 'Added to group',
      body: `${creator.display_name} added you to "${name}".`,
      entityId: groupId,
    });
    sendToUser(mId, { type: 'conversation:update', conversationId: groupId });
  }
  sendToUser(creatorId, { type: 'conversation:update', conversationId: groupId });

  res.status(201).json({ groupId });
});

app.patch('/api/groups/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const groupId = req.params.id;
  const roleRow = db
    .prepare(`SELECT role FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(groupId, userId) as { role: string } | undefined;

  if (!roleRow || roleRow.role !== 'admin') {
    res.status(403).json({ error: 'Only group administrators can edit group details.' });
    return;
  }

  const current = db.prepare(`SELECT * FROM conversations WHERE id = ? AND type = 'group'`).get(groupId) as any;
  if (!current) {
    res.status(404).json({ error: 'Group not found.' });
    return;
  }

  const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 100) : current.name;
  const description =
    req.body?.description !== undefined ? sanitizeText(req.body.description, 300) : current.description;
  const avatarUrl =
    req.body?.avatarUrl !== undefined ? sanitizeText(req.body.avatarUrl, 512) : current.avatar_url;

  if (!name) {
    res.status(400).json({ error: 'Group name cannot be empty.' });
    return;
  }

  db.prepare(`UPDATE conversations SET name = ?, description = ?, avatar_url = ?, updated_at = ? WHERE id = ?`).run(
    name,
    description,
    avatarUrl,
    Date.now(),
    groupId
  );

  sendToConversation(groupId, { type: 'conversation:update', conversationId: groupId });
  res.json({ ok: true });
});

app.post('/api/groups/:id/members', requireAuth, (req: AuthedRequest, res) => {
  const adminId = req.userId!;
  const groupId = req.params.id;
  const targetUserId = sanitizeText(req.body?.userId, 128);

  const roleRow = db
    .prepare(`SELECT role FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(groupId, adminId) as { role: string } | undefined;
  if (!roleRow || roleRow.role !== 'admin') {
    res.status(403).json({ error: 'Only group administrators can add members.' });
    return;
  }

  if (!areConnected(adminId, targetUserId)) {
    res.status(403).json({ error: 'You can only add accepted connections to a group.' });
    return;
  }

  const conv = db.prepare(`SELECT name FROM conversations WHERE id = ? AND type = 'group'`).get(groupId) as
    | { name: string }
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Group not found.' });
    return;
  }

  const now = Date.now();
  db.prepare(
    `INSERT OR IGNORE INTO conversation_participants (conversation_id, user_id, role, joined_at)
     VALUES (?, ?, 'member', ?)`
  ).run(groupId, targetUserId, now);

  const actor = db.prepare(`SELECT display_name FROM users WHERE id = ?`).get(adminId) as { display_name: string };
  const target = db.prepare(`SELECT display_name FROM users WHERE id = ?`).get(targetUserId) as {
    display_name: string;
  };

  const sysId = `msg_${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO messages (id, conversation_id, sender_id, type, content, created_at, updated_at)
     VALUES (?, ?, ?, 'system', ?, ?, ?)`
  ).run(sysId, groupId, adminId, `${actor.display_name} added ${target.display_name}`, now, now);

  createNotification({
    userId: targetUserId,
    actorId: adminId,
    type: 'group_invite',
    title: 'Added to group',
    body: `${actor.display_name} added you to "${conv.name}".`,
    entityId: groupId,
  });

  sendToConversation(groupId, { type: 'conversation:update', conversationId: groupId });
  res.json({ ok: true });
});

app.delete('/api/groups/:id/members/:userId', requireAuth, (req: AuthedRequest, res) => {
  const adminId = req.userId!;
  const groupId = req.params.id;
  const targetUserId = req.params.userId;

  const roleRow = db
    .prepare(`SELECT role FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(groupId, adminId) as { role: string } | undefined;
  if (!roleRow || roleRow.role !== 'admin') {
    res.status(403).json({ error: 'Only group administrators can remove members.' });
    return;
  }

  db.prepare(`DELETE FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`).run(
    groupId,
    targetUserId
  );

  sendToUser(targetUserId, { type: 'conversation:update', conversationId: groupId });
  sendToConversation(groupId, { type: 'conversation:update', conversationId: groupId });
  res.json({ ok: true });
});

app.post('/api/groups/:id/leave', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const groupId = req.params.id;

  db.prepare(`DELETE FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`).run(
    groupId,
    userId
  );

  const admins = db
    .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND role = 'admin'`)
    .all(groupId) as Array<{ user_id: string }>;
  if (admins.length === 0) {
    const nextMember = db
      .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ? ORDER BY joined_at ASC LIMIT 1`)
      .get(groupId) as { user_id: string } | undefined;
    if (nextMember) {
      db.prepare(
        `UPDATE conversation_participants SET role = 'admin' WHERE conversation_id = ? AND user_id = ?`
      ).run(groupId, nextMember.user_id);
    }
  }

  sendToConversation(groupId, { type: 'conversation:update', conversationId: groupId });
  res.json({ ok: true });
});

// --- Status Updates (24-Hour Ephemeral Stories) ---

app.get('/api/statuses', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const now = Date.now();
  const rows = db
    .prepare(
      `SELECT s.*, u.username, u.display_name, u.avatar_url
       FROM statuses s
       JOIN users u ON u.id = s.user_id
       WHERE s.expires_at > ?
       ORDER BY s.created_at DESC`
    )
    .all(now) as Array<{
    id: string;
    user_id: string;
    type: 'text' | 'image' | 'video';
    content: string;
    caption: string;
    media_url: string;
    bg_color: string;
    privacy_mode: 'connections' | 'except' | 'only';
    audience_ids: string;
    created_at: number;
    expires_at: number;
    username: string;
    display_name: string;
    avatar_url: string;
  }>;

  const visible = rows
    .filter((s) => canViewStatus(viewerId, s))
    .map((s) => {
      const views = db
        .prepare(
          `SELECT sv.viewer_id, sv.viewed_at, u.username, u.display_name, u.avatar_url
           FROM status_views sv JOIN users u ON u.id = sv.viewer_id
           WHERE sv.status_id = ? ORDER BY sv.viewed_at DESC`
        )
        .all(s.id) as Array<{
        viewer_id: string;
        viewed_at: number;
        username: string;
        display_name: string;
        avatar_url: string;
      }>;

      const viewedByMe = views.some((v) => v.viewer_id === viewerId);

      return {
        id: s.id,
        userId: s.user_id,
        user: {
          id: s.user_id,
          username: s.username,
          displayName: s.display_name,
          avatarUrl: s.avatar_url,
        },
        type: s.type,
        content: s.content,
        caption: s.caption,
        mediaUrl: s.media_url,
        bgColor: s.bg_color,
        privacyMode: s.privacy_mode,
        createdAt: s.created_at,
        expiresAt: s.expires_at,
        viewedByMe,
        viewsCount: views.length,
        viewers:
          s.user_id === viewerId
            ? views.map((v) => ({
                viewerId: v.viewer_id,
                username: v.username,
                displayName: v.display_name,
                avatarUrl: v.avatar_url,
                viewedAt: v.viewed_at,
              }))
            : undefined,
      };
    });

  res.json({ statuses: visible });
});

app.post('/api/statuses', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const type = ['text', 'image', 'video'].includes(req.body?.type) ? req.body.type : 'text';
  const content = sanitizeText(req.body?.content, 1000);
  const caption = sanitizeText(req.body?.caption, 300);
  const mediaUrl = sanitizeText(req.body?.mediaUrl, 512);
  const bgColor = sanitizeText(req.body?.bgColor, 32) || '#1E40AF';

  const user = db.prepare(`SELECT privacy_status, status_audience_ids FROM users WHERE id = ?`).get(userId) as {
    privacy_status: string;
    status_audience_ids: string;
  };
  const privacyMode = ['connections', 'except', 'only'].includes(req.body?.privacyMode)
    ? req.body.privacyMode
    : user.privacy_status;
  const audienceIds = Array.isArray(req.body?.audienceIds)
    ? JSON.stringify(req.body.audienceIds.filter((id: unknown) => typeof id === 'string'))
    : user.status_audience_ids;

  if (type === 'text' && !content) {
    res.status(400).json({ error: 'Status text cannot be empty.' });
    return;
  }
  if (type !== 'text' && !mediaUrl) {
    res.status(400).json({ error: 'Status media is required.' });
    return;
  }

  const now = Date.now();
  const expiresAt = now + 24 * 60 * 60 * 1000;
  const statusId = `st_${crypto.randomUUID()}`;

  db.prepare(
    `INSERT INTO statuses (id, user_id, type, content, caption, media_url, bg_color, privacy_mode, audience_ids, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(statusId, userId, type, content, caption, mediaUrl, bgColor, privacyMode, audienceIds, now, expiresAt);

  res.status(201).json({ ok: true, id: statusId });
});

app.post('/api/statuses/:id/view', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const statusId = req.params.id;

  const statusRow = db.prepare(`SELECT * FROM statuses WHERE id = ?`).get(statusId) as any;
  if (!statusRow || !canViewStatus(viewerId, statusRow)) {
    res.status(403).json({ error: 'Status unavailable.' });
    return;
  }

  if (statusRow.user_id !== viewerId) {
    const existingView = db
      .prepare(`SELECT 1 FROM status_views WHERE status_id = ? AND viewer_id = ?`)
      .get(statusId, viewerId);
    if (!existingView) {
      db.prepare(`INSERT INTO status_views (status_id, viewer_id, viewed_at) VALUES (?, ?, ?)`).run(
        statusId,
        viewerId,
        Date.now()
      );
      const viewer = db.prepare(`SELECT display_name FROM users WHERE id = ?`).get(viewerId) as {
        display_name: string;
      };
      createNotification({
        userId: statusRow.user_id,
        actorId: viewerId,
        type: 'status_view',
        title: 'Status viewed',
        body: `${viewer.display_name} viewed your status update.`,
        entityId: statusId,
      });
    }
  }

  res.json({ ok: true });
});

app.delete('/api/statuses/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const statusId = req.params.id;
  const row = db.prepare(`SELECT user_id FROM statuses WHERE id = ?`).get(statusId) as
    | { user_id: string }
    | undefined;
  if (!row || row.user_id !== userId) {
    res.status(403).json({ error: 'You can only delete your own status updates.' });
    return;
  }
  db.prepare(`DELETE FROM statuses WHERE id = ?`).run(statusId);
  res.json({ ok: true });
});

// --- Notifications ---

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const rows = db
    .prepare(
      `SELECT n.*, u.username AS actor_username, u.display_name AS actor_display_name, u.avatar_url AS actor_avatar
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC LIMIT 80`
    )
    .all(userId) as Array<any>;

  res.json({
    notifications: rows.map((n) => ({
      id: n.id,
      userId: n.user_id,
      actorId: n.actor_id,
      actor: n.actor_id
        ? {
            id: n.actor_id,
            username: n.actor_username || 'user',
            displayName: n.actor_display_name || 'User',
            avatarUrl: n.actor_avatar || '',
          }
        : null,
      type: n.type,
      title: n.title,
      body: n.body,
      entityId: n.entity_id,
      isRead: Boolean(n.is_read),
      createdAt: n.created_at,
    })),
  });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.userId!);
  res.json({ ok: true });
});

// --- Voice & Video Calls (WebRTC Initiation & History) ---

app.get('/api/calls', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const rows = db
    .prepare(
      `SELECT c.*, u.id AS peer_id, u.username AS peer_username, u.display_name AS peer_display_name, u.avatar_url AS peer_avatar
       FROM calls c
       JOIN users u ON u.id = CASE WHEN c.caller_id = ? THEN c.callee_id ELSE c.caller_id END
       WHERE c.caller_id = ? OR c.callee_id = ?
       ORDER BY c.started_at DESC LIMIT 50`
    )
    .all(userId, userId, userId) as Array<any>;

  res.json({
    calls: rows.map((c) => ({
      id: c.id,
      callerId: c.caller_id,
      calleeId: c.callee_id,
      conversationId: c.conversation_id,
      callType: c.call_type,
      status: c.status,
      startedAt: c.started_at,
      answeredAt: c.answered_at,
      endedAt: c.ended_at,
      direction: c.caller_id === userId ? 'outgoing' : 'incoming',
      peer: {
        id: c.peer_id,
        username: c.peer_username,
        displayName: c.peer_display_name,
        avatarUrl: c.peer_avatar,
      },
    })),
  });
});

app.post('/api/calls', requireAuth, (req: AuthedRequest, res) => {
  const callerId = req.userId!;
  const calleeId = sanitizeText(req.body?.calleeId, 128);
  const callType = req.body?.callType === 'video' ? 'video' : 'audio';

  if (!areConnected(callerId, calleeId)) {
    res.status(403).json({ error: 'Calls are restricted to mutually accepted connections.' });
    return;
  }

  const callId = `call_${crypto.randomUUID()}`;
  const convId = directConversationId(callerId, calleeId);
  const now = Date.now();

  db.prepare(
    `INSERT INTO calls (id, caller_id, callee_id, conversation_id, call_type, status, started_at)
     VALUES (?, ?, ?, ?, ?, 'ringing', ?)`
  ).run(callId, callerId, calleeId, convId, callType, now);

  const caller = db.prepare(`SELECT id, username, display_name, avatar_url FROM users WHERE id = ?`).get(
    callerId
  ) as { id: string; username: string; display_name: string; avatar_url: string };

  sendToUser(calleeId, {
    type: 'call:invite',
    callId,
    conversationId: convId,
    callType,
    caller: {
      id: caller.id,
      username: caller.username,
      displayName: caller.display_name,
      avatarUrl: caller.avatar_url,
    },
  });

  createNotification({
    userId: calleeId,
    actorId: callerId,
    type: 'call_incoming',
    title: `Incoming ${callType} call`,
    body: `${caller.display_name} is calling you.`,
    entityId: callId,
  });

  res.status(201).json({ callId, conversationId: convId });
});

// --- Authenticated Media Serving (Path-Confined & Authorization-Checked) ---

app.get('/api/media/:filename', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.userId!;
  const rawName = req.params.filename;
  if (!/^[a-zA-Z0-9_.-]+$/.test(rawName)) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }

  const resolvedPath = path.resolve(UPLOADS_DIR, rawName);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    res.status(404).json({ error: 'Media not found.' });
    return;
  }

  const asset = db
    .prepare(`SELECT * FROM media_assets WHERE filename = ?`)
    .get(rawName) as
    | { filename: string; uploader_id: string; scope: string; scope_id: string; mime_type: string }
    | undefined;

  if (!asset) {
    res.status(404).json({ error: 'Media record not found.' });
    return;
  }

  if (asset.scope === 'chat' && asset.scope_id) {
    const access = canAccessConversation(viewerId, asset.scope_id);
    if (!access.allowed && asset.uploader_id !== viewerId) {
      res.status(403).json({ error: 'Not authorized to access this media.' });
      return;
    }
  } else if (asset.scope === 'status') {
    if (asset.uploader_id !== viewerId && !areConnected(viewerId, asset.uploader_id)) {
      res.status(403).json({ error: 'Status media is restricted to connections.' });
      return;
    }
  } else if (asset.scope === 'wallpaper') {
    if (asset.uploader_id !== viewerId) {
      res.status(403).json({ error: 'Private wallpapers are visible only to their owner.' });
      return;
    }
  }

  res.setHeader('Content-Type', asset.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolvedPath);
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: err.message });
    return;
  }
  if (err instanceof Error) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: 'Unexpected server error.' });
});

async function bootstrap() {
  const httpServer = createServer(app);
  initRealtimeServer(httpServer);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CONNECT server listening on port ${PORT}`);
  });
}

bootstrap();
