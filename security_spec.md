# Security Specification & Payload-First TDD

## 1. Data Invariants
1. Every document in `products`, `inventory`, `orders`, `orders/{orderId}/items`, `payments`, and `idempotencyKeys` MUST carry `ownerId == request.auth.uid`.
2. `users/{userId}` contains PII (`email`) and is readable/writable ONLY when `request.auth.uid == userId` and `email_verified == true`.
3. `inventory` rows MUST satisfy `availableQty >= 0`, `reservedQty >= 0`, `reorderThreshold >= 0`, `version >= 0`, and `version == existing().version + 1` on stock updates (enforcing optimistic concurrency).
4. `orders/{orderId}` MUST have valid status (`PENDING`, `CONFIRMED`, `FAILED`, `CANCELLED`), `totalCents >= 0`, `itemCount >= 1`, and terminal states (`CONFIRMED`, `FAILED`, `CANCELLED`) cannot transition backward.
5. `orders/{orderId}/items/{itemId}` MUST satisfy the Master Gate (`getAfter(/databases/.../orders/$(orderId)).data.ownerId == request.auth.uid`) and positive `quantity > 0`.
6. `payments/{paymentId}` and `idempotencyKeys/{keyDocId}` MUST verify atomic parent order existence via `existsAfter` and matching `ownerId`.
7. `allow list` queries MUST enforce `resource.data.ownerId == request.auth.uid` on every listable collection so cross-tenant scraping is impossible.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/orders/order-1`**: `request.auth == null` -> DENIED.
2. **Email unverified write on `/products/prod-1`**: `request.auth.token.email_verified == false` -> DENIED.
3. **Cross-user PII read on `/users/victim-uid`**: `request.auth.uid == 'attacker'` -> DENIED.
4. **Blanket list query without `ownerId` filter**: `collection('orders')` without `where('ownerId', '==', uid)` -> DENIED.
5. **Identity spoofing on create `/orders/order-1`**: `ownerId: 'victim-uid'` while authenticated as `'attacker'` -> DENIED.
6. **Shadow field injection ("Ghost Field") on `/products/prod-1`**: extra key `isSystemVerified: true` -> DENIED (`hasOnly` check).
7. **Negative stock poisoning on `/inventory/prod-1`**: `availableQty: -5` -> DENIED.
8. **Stale/skipped optimistic lock version on `/inventory/prod-1` update**: `version` unchanged or jumped by 5 instead of `existing().version + 1` -> DENIED.
9. **ID poisoning (oversized path ID > 128 chars or invalid characters `../`)**: -> DENIED (`isValidId`).
10. **Orphaned order item creation on `/orders/nonexistent/items/item-1`**: parent order does not exist in batch -> DENIED (`existsAfter`).
11. **Terminal state mutation on `/orders/order-1`**: trying to change `status: 'CONFIRMED'` back to `'PENDING'` -> DENIED.
12. **Timestamp tampering on `/orders/order-1`**: `createdAt` not equal to `request.time` -> DENIED.
