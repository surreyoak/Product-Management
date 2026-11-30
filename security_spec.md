# Security Specification — INHIRE PRODUCTS Business Command Centre

## 1. Data Invariants
1. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Owner & Workspace Isolation**: Every operational record must belong to `workspaceId == 'inhire-uk'` and bind `ownerId == request.auth.uid` on creation. List queries evaluate `resource.data.workspaceId == 'inhire-uk'` or `resource.data.ownerId == request.auth.uid` without `get()`/`exists()` inside `allow list`.
3. **Privilege Escalation Prevention**: Users creating their own `/users/{userId}` profile cannot assign themselves `'Super Admin'` or management roles unless their verified token email matches the bootstrapped owner (`surreyoaklandscapes@gmail.com`). Role updates are restricted to verified admins.
4. **PII Isolation**: `/users/{userId}` and `/customers/{docId}` contain PII (`email`, `telephone`) and prohibit blanket reads; only the record owner or verified admin can read them.
5. **Approval & Compliance Governance**: Non-admins can submit approval requests (`currentStatus == 'Pending'`), but only verified admins can transition approvals to `'Approved'` or `'Rejected'`, and compliance records cannot be marked `'Approved'` without verified admin authorization.
6. **Temporal Integrity & Immutability**: `createdAt` and `updatedAt` must equal `request.time` on creation, `createdAt` and `ownerId` are immutable on update, and `updatedAt` must equal `request.time` on update.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/users/{uid}` -> `PERMISSION_DENIED`
2. Unverified email user creating `/product_research/doc1` -> `PERMISSION_DENIED`
3. Self-escalation: standard user creating `/users/{uid}` with `role: "Super Admin"` -> `PERMISSION_DENIED`
4. Shadow update: adding ghost field `isVerified: true` to `/users/{uid}` -> `PERMISSION_DENIED`
5. ID poisoning: creating `/tasks/../../etc/passwd` or 500-char ID -> `PERMISSION_DENIED`
6. Owner spoofing: creating `/tasks/t1` with `ownerId: "victim-uid"` -> `PERMISSION_DENIED`
7. Client timestamp tampering: creating `/tasks/t1` with backdated `createdAt` -> `PERMISSION_DENIED`
8. Non-admin reading another user's `/users/{otherUid}` PII -> `PERMISSION_DENIED`
9. Non-admin reading `/customers/{custId}` PII -> `PERMISSION_DENIED`
10. Non-admin approving their own `/approvals/{appId}` (`currentStatus: "Approved"`) -> `PERMISSION_DENIED`
11. Terminal state mutation: non-admin updating an already `Approved` approval -> `PERMISSION_DENIED`
12. Non-admin writing `/admins/{uid}` -> `PERMISSION_DENIED`
