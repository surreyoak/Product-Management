/**
 * Security Rules Verification Matrix for INHIRE PRODUCTS Business Command Centre
 * Covers all 12 Dirty Dozen payloads defined in security_spec.md.
 */
export const dirtyDozenSecurityCases = [
  { id: 1, name: 'Unauthenticated read on /users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email creating /product_research/doc1', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Privilege escalation: non-admin setting role=Super Admin on create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow update: injecting ghost field isVerified=true on /users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'ID poisoning: invalid document ID characters or >128 length', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Owner spoofing: setting ownerId to another user UID', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Timestamp tampering: client-supplied createdAt != request.time', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Cross-user PII leak: non-admin reading /users/{otherUid}', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Customer PII leak: non-owner non-admin listing /customers', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Self-approval bypass: non-admin creating approval with currentStatus=Approved', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Compliance bypass: non-admin marking compliance_records status=Approved', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Admin table tampering: non-admin writing /admins/{uid}', expected: 'PERMISSION_DENIED' },
];
