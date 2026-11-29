import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db.ts';
import {
  areConnected,
  canAccessConversation,
  extractTokenFromRequest,
  getUserIdFromToken,
} from './security.ts';

const userSockets = new Map<string, Set<WebSocket>>();

export function sendToUser(userId: string, payload: unknown) {
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

export function sendToConversation(conversationId: string, payload: unknown, excludeUserId?: string) {
  const rows = db
    .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ?`)
    .all(conversationId) as Array<{ user_id: string }>;
  for (const row of rows) {
    if (excludeUserId && row.user_id === excludeUserId) continue;
    sendToUser(row.user_id, payload);
  }
}

export function broadcastPresence(userId: string, isOnline: boolean, lastSeen: number) {
  const userRow = db
    .prepare(`SELECT privacy_online, privacy_last_seen FROM users WHERE id = ?`)
    .get(userId) as { privacy_online: string; privacy_last_seen: string } | undefined;
  if (!userRow) return;

  const connRows = db
    .prepare(
      `SELECT CASE WHEN user_a = ? THEN user_b ELSE user_a END AS peer_id
       FROM connections WHERE user_a = ? OR user_b = ?`
    )
    .all(userId, userId, userId) as Array<{ peer_id: string }>;

  const visibleOnline = userRow.privacy_online !== 'nobody' ? isOnline : false;
  const visibleLastSeen = userRow.privacy_last_seen !== 'nobody' ? lastSeen : 0;

  for (const { peer_id } of connRows) {
    sendToUser(peer_id, {
      type: 'presence',
      userId,
      isOnline: visibleOnline,
      lastSeen: visibleLastSeen,
    });
  }
}

export function isUserSocketOnline(userId: string): boolean {
  const set = userSockets.get(userId);
  return Boolean(set && set.size > 0);
}

export function initRealtimeServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = request.url?.split('?')[0] || '';
    if (urlPath !== '/ws') {
      // Allow Vite or other non-/ws upgrades to fall through cleanly
      return;
    }

    const tokenFromHeader = extractTokenFromRequest(request);
    const urlObj = new URL(request.url || '/', 'http://localhost');
    const tokenFromQuery = urlObj.searchParams.get('token');
    const userId = getUserIdFromToken(tokenFromHeader || tokenFromQuery);

    if (!userId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, userId);
    });
  });

  wss.on('connection', (ws: WebSocket, _req: unknown, userId: string) => {
    let set = userSockets.get(userId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set();
      userSockets.set(userId, set);
    }
    set.add(ws);

    const now = Date.now();
    if (wasOffline) {
      db.prepare(`UPDATE users SET is_online = 1, last_seen = ? WHERE id = ?`).run(now, userId);
      broadcastPresence(userId, true, now);
    }

    ws.send(JSON.stringify({ type: 'connected', userId }));

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const eventType = msg.type;
      if (typeof eventType !== 'string') return;

      if (eventType === 'typing') {
        const conversationId = typeof msg.conversationId === 'string' ? msg.conversationId : '';
        const isTyping = Boolean(msg.isTyping);
        if (!conversationId) return;
        const access = canAccessConversation(userId, conversationId);
        if (!access.allowed) return;
        sendToConversation(
          conversationId,
          { type: 'typing', conversationId, userId, isTyping },
          userId
        );
        return;
      }

      // WebRTC call signaling (strictly gated to connected peers in an active call)
      if (
        eventType === 'call:offer' ||
        eventType === 'call:answer' ||
        eventType === 'call:ice' ||
        eventType === 'call:accept' ||
        eventType === 'call:reject' ||
        eventType === 'call:end'
      ) {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        if (!callId) return;
        const callRow = db
          .prepare(`SELECT id, caller_id, callee_id, status FROM calls WHERE id = ?`)
          .get(callId) as
          | { id: string; caller_id: string; callee_id: string; status: string }
          | undefined;
        if (!callRow) return;
        if (callRow.caller_id !== userId && callRow.callee_id !== userId) return;

        const targetUserId = callRow.caller_id === userId ? callRow.callee_id : callRow.caller_id;
        if (!areConnected(userId, targetUserId)) return;

        const ts = Date.now();
        if (eventType === 'call:accept' && callRow.callee_id === userId) {
          db.prepare(`UPDATE calls SET status = 'accepted', answered_at = ? WHERE id = ?`).run(ts, callId);
          sendToUser(targetUserId, { type: 'call:accept', callId, byUserId: userId });
        } else if (eventType === 'call:reject' && callRow.callee_id === userId) {
          db.prepare(`UPDATE calls SET status = 'rejected', ended_at = ? WHERE id = ?`).run(ts, callId);
          sendToUser(targetUserId, { type: 'call:reject', callId, byUserId: userId });
        } else if (eventType === 'call:end') {
          const nextStatus = callRow.status === 'ringing' ? 'missed' : 'ended';
          db.prepare(`UPDATE calls SET status = ?, ended_at = ? WHERE id = ?`).run(nextStatus, ts, callId);
          sendToUser(targetUserId, { type: 'call:end', callId, byUserId: userId });
        } else if (eventType === 'call:offer' && msg.sdp) {
          sendToUser(targetUserId, { type: 'call:offer', callId, sdp: msg.sdp, fromUserId: userId });
        } else if (eventType === 'call:answer' && msg.sdp) {
          sendToUser(targetUserId, { type: 'call:answer', callId, sdp: msg.sdp, fromUserId: userId });
        } else if (eventType === 'call:ice' && msg.candidate) {
          sendToUser(targetUserId, { type: 'call:ice', callId, candidate: msg.candidate, fromUserId: userId });
        }
      }
    });

    ws.on('close', () => {
      const currentSet = userSockets.get(userId);
      if (currentSet) {
        currentSet.delete(ws);
        if (currentSet.size === 0) {
          userSockets.delete(userId);
          const ts = Date.now();
          db.prepare(`UPDATE users SET is_online = 0, last_seen = ? WHERE id = ?`).run(ts, userId);
          broadcastPresence(userId, false, ts);
        }
      }
    });
  });

  return wss;
}
