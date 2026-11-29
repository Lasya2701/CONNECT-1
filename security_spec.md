# Security Specification — CONNECT

## 1. Data Invariants

1. **Zero Stranger Messaging**: A `Message` inside `/conversations/{conversationId}/messages/{messageId}` can only be read or created if the caller is a verified participant in `/conversations/{conversationId}/participants/{uid}`, and for direct conversations, a valid `/connections/{connectionId}` exists with no `/blocked_users` entry in either direction.
2. **PII Isolation**: Email addresses and account privacy preferences reside exclusively in `/users_private/{userId}` and are readable/writable only by `request.auth.uid == userId` with `email_verified == true`. Public discovery reads only `/users_public/{userId}`.
3. **Self-Request & Duplicate Prevention**: A `ConnectionRequest` must have `senderId == request.auth.uid`, `receiverId != request.auth.uid`, initial `status == 'pending'`, and must be rejected if a block exists between sender and receiver.
4. **Terminal State Locking**: Once a `ConnectionRequest` reaches `'accepted'`, `'rejected'`, or `'cancelled'`, or a `CallRecord` reaches `'rejected'`, `'ended'`, or `'missed'`, no further status transitions are permitted.
5. **Temporal Integrity**: All `createdAt`, `updatedAt`, and `viewedAt` timestamps must match `request.time`.
6. **Immutable Ownership**: `uid`, `senderId`, `userId`, `createdBy`, and `createdAt` fields cannot be altered after creation.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Shadow Ghost Field on Public Profile**: `users_public/{uid}` create containing `{ uid, username, displayName, isAdmin: true, createdAt, updatedAt }` -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
2. **PII Read by Non-Owner**: `get /users_private/victimUid` signed in as `attackerUid` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Any write with `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
4. **Self Connection Invitation**: `connection_requests/req1` create with `senderId == receiverId == uid` -> `PERMISSION_DENIED`.
5. **Sender-Side Self-Acceptance**: `connection_requests/req1` update by `senderId` changing `status` to `'accepted'` -> `PERMISSION_DENIED` (only `receiverId` may accept/reject).
6. **Terminal Request Re-opening**: `connection_requests/req1` update changing `status` from `'rejected'` back to `'pending'` -> `PERMISSION_DENIED`.
7. **Stranger Message Injection**: `conversations/dm_alice_bob/messages/m1` create by `mallory` (not in `/participants/mallory`) -> `PERMISSION_DENIED`.
8. **Message Identity Spoofing**: `conversations/dm_alice_bob/messages/m1` create by `alice` with `senderId: 'bob'` -> `PERMISSION_DENIED`.
9. **Oversized Resource Poisoning**: `messages/m1` create with `content` length > 4000 chars or document ID > 128 chars -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: `statuses/s1` create with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
11. **Notification Harvesting (Blanket List)**: `list /notifications` without `where('userId', '==', auth.uid)` -> `PERMISSION_DENIED`.
12. **Status Audience Bypass**: `get /statuses/s1` by a user who is not the owner and not listed/connected -> `PERMISSION_DENIED`.
