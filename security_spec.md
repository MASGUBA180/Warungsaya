# Security Specification — Toko Dimas Jaya (Firestore)

## 1. Data Invariants
1. Public catalog `/products/{productId}` never stores `costPrice`; HPP is isolated in `/productCosts/{productId}`.
2. Public store config `/store/public` never stores `defaultKasbonLimit`, `maskCustomerPhoneForStaff`, or private backup timestamps; those live in `/store/private`.
3. Owner role (`PEMILIK`) is bootstrapped strictly to verified email `pratamathomas929@gmail.com` (`request.auth.token.email_verified == true`). No visitor can self-assign `PEMILIK`, `DIREKTUR`, or any staff role.
4. Additional staff must be explicitly invited in `/staffInvites/{email}` by `PEMILIK` (or `DIREKTUR` for division roles only: `KASIR`, `GUDANG`, `PEMASOK`, `KURIR`, `KEUANGAN`).
5. Guest visitors can create `ONLINE` orders with `status: 'MENUNGGU'` paired atomically (`existsAfter`) with a privacy-safe `/orderTracks/{orderNumber}_{phoneLast4}` projection, and can NEVER read, list, update, or delete `/orders/{orderId}` or modify `/products/{productId}` stock.
6. Public order tracking allows `get` ONLY by exact compound key `{orderNumber}_{phoneLast4}`; `list` is permanently denied (`false`).
7. Customer PII in `/customers/{uid}` is readable/writable strictly by `uid == request.auth.uid` or `PEMILIK`/`DIREKTUR`.
8. Audit logs (`/auditLogs`) and stock movements (`/stockMovements`) are append-only (`update`/`delete` denied).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Self-Admin Escalation**: Uninvited Google user writes `/staff/{uid}` with `{ "role": "PEMILIK", "active": true }`.
2. **Email Spoof Without Verification**: User with `email == "pratamathomas929@gmail.com"` and `email_verified == false` attempts to write `/store/public`.
3. **Ghost Shadow Field on Order**: Guest creates `/orders/ord-bad` with extra field `"isPaid": true` or `"discountAmount": 999999`.
4. **Order Status Bypass**: Guest creates `/orders/ord-bad` with `"status": "SELESAI"` or `"source": "POS"`.
5. **Orphan Order Without Track**: Guest creates `/orders/ord-bad` without creating `/orderTracks/{trackId}` in the same batch.
6. **ID Poisoning**: Attacker writes `/orders/${'a'.repeat(500)}` or ID containing spaces/invalid characters.
7. **Stock Wipe by Guest**: Unauthenticated visitor sends `update` on `/products/beras-pandan-wangi` setting stock to `0`.
8. **Order Scraping (`list`)**: Unauthenticated or unrelated customer runs `list` on `/orders` or `/orderTracks`.
9. **Cross-Customer PII Read**: Customer A runs `get` on `/customers/{customerBUid}`.
10. **Cost Price Leak**: Unauthenticated visitor reads `/productCosts/beras-pandan-wangi`.
11. **Director Privilege Escalation**: `DIREKTUR` tries to create `/staffInvites/evil@gmail.com` with `"role": "PEMILIK"`.
12. **Audit Log Tampering**: Staff member tries to `update` or `delete` an existing `/auditLogs/{logId}` entry.
