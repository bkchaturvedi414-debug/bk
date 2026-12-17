# Security Specification & Payload-First TDD

## 1. Data Invariants
1. All workspace documents reside under `/users/{userId}` and require `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.
2. Every subcollection document (`accounts`, `campaigns`, `transactions`, `media`, `chunks`) MUST enforce `ownerId == userId` on create and `ownerId` immutability on update.
3. A `campaign` or `transaction` cannot exist without its parent `/users/{userId}` and referenced `/users/{userId}/accounts/{accountId}` verified via `exists()` or `existsAfter()`; a `media` asset requires parent `/users/{userId}` and a `chunk` requires parent `/users/{userId}/media/{mediaId}`.
4. Every string field is strictly bounded by `.size()` and IDs match `^[a-zA-Z0-9_\\-]+$`.
5. Timestamps (`createdAt`, `updatedAt`) MUST equal `request.time` on create, and `createdAt` is immutable on update while `updatedAt == request.time`.
6. List queries enforce `resource.data.ownerId == request.auth.uid` inside the security rules directly.
7. Large media blobs are prohibited inside `campaigns` documents and instead stored safely as bounded chunks (`<= 600 KB`, max `64` chunks) under `/users/{userId}/media/{mediaId}/chunks/{chunkId}`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/uid1/accounts/acc1`.
2. Unverified email (`email_verified: false`) writing `/users/uid1`.
3. Cross-user read of `/users/uid2/accounts/acc1` by `uid1`.
4. Cross-user list query on `/users/uid2/campaigns` by `uid1`.
5. Identity spoofing: `uid1` creating `/users/uid1/accounts/acc1` with `ownerId: "uid2"`.
6. Ghost/shadow field injection: adding `isAdmin: true` to `/users/uid1`.
7. Resource poisoning: creating `/users/uid1/campaigns/{1500_char_id}` (fails `isValidId`).
8. Oversized string DoS: setting `name` to a 5000-character string on an account or campaign.
9. Orphaned campaign write: creating a campaign with non-existent `accountId`.
10. Immutable field tampering: updating `createdAt` or `username` on an existing account.
11. Timestamp spoofing: creating a document with client-supplied `createdAt` != `request.time`.
12. Array exhaustion: writing 50 elements into `paymentMethods` or `notifications` (`> 20`).
