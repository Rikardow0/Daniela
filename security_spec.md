# Hanabira Firestore Security Specification

## 1. Data Invariants
1. **Admin-Only Writes**: Only verified administrators (`request.auth.token.email_verified == true` matching bootstrapped admin `ricardo.lab0n0@gmail.com` or registered in `/admins/{uid}`) may create, update, or delete chapters, pages, or admin records.
2. **Public Catalog Reads**: Readers on any device may `get` or `list` chapters where `visibility == 'public'` and pages whose parent chapter has `visibility == 'public'`. Draft chapters (`visibility == 'draft'`) are readable only by admins.
3. **Strict Schema & Bounds**: Every write validates exact required and allowed keys (`hasAll` + `hasOnly`), field types, string `.size()` caps, numeric ranges, ID regex `^[a-zA-Z0-9_\-]+$`, and server timestamps (`request.time`).
4. **Parent-Child Relational Integrity**: Every `/chapters/{chapterId}/pages/{pageId}` document must reference an existing parent chapter (`exists(...)`), match `incoming().chapterId == chapterId`, and enforce parent `visibility == 'public'` for non-admin reads.
5. **Immutability**: `ownerId`, `chapterId`, and `createdAt` can never be altered after creation.
6. **No PII Exposure**: Chapters, pages, and admin records never store user emails, phone numbers, or addresses.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Chapter Creation**: Anonymous user attempts `create` on `/chapters/ch_evil` → `PERMISSION_DENIED`.
2. **Non-Admin Signed-In Chapter Creation**: Regular verified user attempts `create` on `/chapters/ch_user` → `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: User with admin email but `email_verified: false` attempts `create` on `/chapters/ch_spoof` → `PERMISSION_DENIED`.
4. **Shadow Field Injection (Ghost Field)**: Admin sends valid chapter create payload plus extra `isVerified: true` → `PERMISSION_DENIED`.
5. **OwnerId Impersonation**: Admin attempts `create` on `/chapters/ch_1` with `ownerId: "someone_else_uid"` != `request.auth.uid` → `PERMISSION_DENIED`.
6. **ID Poisoning (Oversized / Invalid Path ID)**: Admin attempts `create` on `/chapters/bad..id$with/chars` or >128-char ID → `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Admin attempts `create` with client-supplied `createdAt` != `request.time` → `PERMISSION_DENIED`.
8. **Orphaned Page Creation**: Admin attempts `create` on `/chapters/nonexistent/pages/p1` without an existing parent chapter → `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Admin attempts `update` changing `ownerId` or `createdAt` on an existing chapter → `PERMISSION_DENIED`.
10. **Value Poisoning on Update**: Admin attempts `update` setting `title` to a 500-char string or `rotation: 45` on a page → `PERMISSION_DENIED`.
11. **Draft Chapter Leakage**: Non-admin user attempts `get` or `list` on a chapter with `visibility: "draft"` or its subcollection pages → `PERMISSION_DENIED`.
12. **Self-Assigned Admin Escalation**: Non-admin user attempts `create` on `/admins/{theirUid}` with `role: "admin"` → `PERMISSION_DENIED`.
