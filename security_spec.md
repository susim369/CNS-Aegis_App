# CNS Edges AEGIS — Security Specification (Phase 0)

## 1. Data Invariants
1. All operational records (`contacts`, `assignments`, `knowledgeArticles`, `tickets`, `customerAccounts`) belong strictly to an authenticated, email-verified user (`ownerId == request.auth.uid`) or a verified administrator (`isAdmin()`).
2. No unauthenticated or unverified-email request may read or write any collection.
3. PII fields (`phone`, `email`, `primaryContact`) are strictly isolated to the owning user or verified administrator; blanket `isSignedIn()` reads or list queries are forbidden.
4. All document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. `ownerId` and `createdAt` are immutable after document creation.
6. `createdAt` (on create) and `updatedAt` (on create and update) must strictly equal `request.time`.
7. Closed IT tickets (`existing().status == 'Closed'`) are terminal-locked against standard edits unless explicitly reopened by an administrator or via an authorized reopen action.
8. Completed assignments (`existing().status == 'Completed'`) cannot be silently mutated without an authorized state transition or admin override.
9. Every string field enforces strict `.size()` bounds matching `firebase-blueprint.json` verbatim.
10. Every `create` enforces `hasAll` + `hasOnly` to prevent shadow fields; every `update` enforces `affectedKeys().hasOnly(...)` per action.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated List**: `list /contacts` without auth token -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `create /tickets/{id}` with `email: "sonawanesusim@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-Owner PII Read**: User B attempts `get /customerAccounts/{userA_docId}` -> `PERMISSION_DENIED`.
4. **Owner Spoofing on Create**: User A attempts `create /contacts/{id}` with `ownerId: "userB_uid"` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: User A creates `/tickets/{id}` with valid fields plus `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Immutable Field Tampering**: User A updates `/customerAccounts/{id}` attempting to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User A creates `/assignments/{id}` with client-supplied past timestamp `createdAt != request.time` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User A attempts `create /contacts/{150-char-invalid-id}` -> `PERMISSION_DENIED`.
9. **Resource Exhaustion (1MB String)**: User A updates `/knowledgeArticles/{id}` with `content` exceeding 8000 characters -> `PERMISSION_DENIED`.
10. **Invalid Enum Value**: User A creates `/customerAccounts/{id}` with `planType: "EnterpriseUltra"` -> `PERMISSION_DENIED`.
11. **Terminal State Violation**: Non-admin user attempts to overwrite `issueDescription` on a `Closed` ticket -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: User B queries `/tickets` without scoping to `ownerId == userB.uid` -> `PERMISSION_DENIED`.
