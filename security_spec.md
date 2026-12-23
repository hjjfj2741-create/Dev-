# BaatCheet Security Specification

## 1. Data Invariants
- Users may only read and write their own private `/users/{userId}` document containing PII (`email`).
- `/invites/{code}` holds zero PII (no email, phone, or address) and cannot be scraped via blanket `list`.
- Direct chats (`type: 'direct'`) require exactly 2 members and a valid `/invites/{inviteCode}` belonging to the invited user.
- Group chats (`type: 'group'`) cap `memberIds` at 10 users. Non-members may only join by appending strictly their own `request.auth.uid` when the room carries a valid `inviteCode` present in `/invites`.
- Every message, call, and ICE candidate requires the caller to be a current member of the parent room (`/rooms/{roomId}`).
- Messages are immutable (delete allowed only by `senderId`).
- Calls lock permanently once `status` reaches `'ended'` or `'declined'`.
- All timestamps (`createdAt`, `updatedAt`, `lastMessageAt`) are enforced against `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-user PII read**: User B attempts `get /users/{userA}` → `PERMISSION_DENIED`.
2. **Email spoofing**: Unverified token (`email_verified: false`) attempts `create /users/{uid}` → `PERMISSION_DENIED`.
3. **Shadow field on user profile**: Payload adds `isAdmin: true` on `create /users/{uid}` → `PERMISSION_DENIED`.
4. **Blanket invite scraping**: User attempts `list /invites` without `where('creatorId', '==', uid)` → `PERMISSION_DENIED`.
5. **Fake invite creator**: User A attempts `create /invites/ABC123` with `creatorId: userB` → `PERMISSION_DENIED`.
6. **Direct chat without invite**: User A attempts `create /rooms/dm_a_b` with invalid `inviteCode` → `PERMISSION_DENIED`.
7. **Unbounded member list**: Payload sets `memberIds` with 11 items → `PERMISSION_DENIED`.
8. **Foreign message injection**: Non-member User C attempts `create /rooms/{roomId}/messages/m1` → `PERMISSION_DENIED`.
9. **Sender spoofing**: Member User A sends message with `senderId: userB` → `PERMISSION_DENIED`.
10. **Forged timestamp**: Message sets `createdAt` to client date in 2020 instead of `request.time` → `PERMISSION_DENIED`.
11. **Value poisoning on call**: Update sets `durationSec: "hacked"` on `calls/{callId}` → `PERMISSION_DENIED`.
12. **Terminal state unlock**: Update attempts to change call `status` from `'ended'` back to `'active'` → `PERMISSION_DENIED`.
