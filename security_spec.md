# Security Specification for DigiCanteen Firestore Rules

## 1. Data Invariants
- A user document must have an ID matching their auth UID upon self-creation.
- Non-admin users cannot elevate their own role to MAIN_ADMIN or SUB_ADMIN.
- Order creation requires authentication, and incoming.userId must strictly match request.auth.uid.
- Order listing is scoped strictly to resource.data.userId == request.auth.uid or admin privilege.
- Outlet write operations (creation, editing, deactivation) are restricted to college administrators.
- Audit logs are append-only by administrators and cannot be altered or deleted.
- Student academic and contact PII is protected under `/users/{userId}/private/{profileId}` readable only by the owner or administrator.

## 2. Dirty Dozen Threat Vectors Tested
1. Ghost field privilege escalation (attaching `role: "MAIN_ADMIN"` during self-registration).
2. Identity spoofing on order creation (`userId: "victim_user"` with `request.auth.uid: "attacker"`).
3. Client query scraping on orders (`allow list: if isSignedIn()` prevented via `resource.data.userId == request.auth.uid`).
4. ID poisoning attack (injecting >128 byte non-alphanumeric document keys).
5. Unbounded array denial-of-wallet payload.
6. Outlet deactivation or tampering by unauthorized student accounts.
7. Modifying historical audit logs or order timestamps.
8. Unverified email spoofing for administrative bypass.
9. Cross-tenant or cross-student PII profile reads.
10. State shortcutting from cancelled to collected on orders.
11. Direct write to administrative collections without admin credentials.
12. Null pointer exception from `request.resource` in `allow delete` blocks.
