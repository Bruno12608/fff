# Kino Firestore Security Specification

## 1. Data Invariants
1. Every document lives strictly under `/users/{userId}` where `userId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. No PII (`email`, `phone`, `address`) is stored in Firestore documents.
3. Only the 5 household profile IDs (`yves`, `yves-jr`, `bruno`, `fleur`, `kyra`) are permitted.
4. `ownerId` and `createdAt` are immutable after document creation.
5. `createdAt` (on create) and `updatedAt` (on create/update) must strictly equal `request.time`.
6. Every array is bounded (`watchlist <= 100`, `likedKeys <= 200`, `dislikedKeys <= 200`, `reminders <= 50`, `genres <= 6`, `tone == 2`).
7. Every string has an explicit `.size()` limit, and every document ID matches `^[a-zA-Z0-9_\-]+$`.
8. Progress records under `/users/{userId}/profiles/{profileId}/progress/{progressId}` enforce parent profile existence and matching `ownerId` on create/update/delete.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with `PERMISSION_DENIED`)
1. **Unauthenticated read/write**: Reading `/users/uid1/profiles/bruno` with `auth: null`.
2. **Cross-user read**: Authenticated `uid2` reading `/users/uid1/profiles/bruno`.
3. **Unverified email write**: Authenticated `uid1` with `email_verified: false` writing preferences.
4. **Identity spoofing**: Creating `/users/uid1/profiles/bruno` with `{ ownerId: "uid2", ... }`.
5. **Shadow field injection**: Creating `preferences` with extra `{ isAdmin: true }` field.
6. **Immutable field mutation**: Updating `createdAt` or `ownerId` on an existing `ProfileState`.
7. **Client timestamp forgery**: Creating `ProfileState` with `updatedAt` set to a fake client date instead of `request.time`.
8. **Invalid profile ID poisoning**: Creating `/users/uid1/profiles/attacker-123` (not in household allowlist).
9. **Oversized list DoS**: Writing `likedKeys` with 201+ elements or `watchlist` with 101+ elements.
10. **Invalid hex color type poisoning**: Updating `preferences.accentHex` to `"not-a-hex"` or a 1MB string.
11. **Orphan progress write**: Creating `/users/uid1/profiles/yves/progress/movie_1` before `/users/uid1/profiles/yves` exists.
12. **Blanket list scraping**: `uid2` listing `/users/uid1/profiles` or `/users/uid1/profiles/bruno/progress`.
