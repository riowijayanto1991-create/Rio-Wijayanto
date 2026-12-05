# Security Specification & Hardening Blueprint (WHU Operational System)

## 1. Data & Access Invariants
1. **Zero Unauthenticated Access**: Every operational, configuration, allowlist, and audit collection strictly rejects `request.auth == null` or `request.auth.token.email_verified != true`.
2. **Closed Allowlist Gate**: Only accounts explicitly registered and active (`isActive == true`) in `/user_allowlist/{emailLower}`, or the bootstrapped Administrator (`riowijayanto1991@gmail.com`), may access Firestore or `/api/*`. Public self-registration is disabled.
3. **Strict 3-Tier Role Isolation**:
   - **Petugas (`WildlifeOfficer`)**: Can create `patrol_reports`, `occurrence_reports`, `strike_reports`, `vehicle_reports` stamped with their own `createdByUid == request.auth.uid` and `createdByEmail == authEmail()`. Can `get`/`list`/`update` ONLY their own reports (`resource.data.createdByUid == request.auth.uid || resource.data.createdByEmail == authEmail()`). Cannot modify `signatures.supervisor`, delete reports, edit unit settings/rosters/KKOP/zones/recipients, or read other officers' reports.
   - **Supervisor / Pleton Commander (`DataReviewer`)**: Can `get`/`list` all unit operational reports and monthly report archives, and can `update` ONLY verification/signature fields (`signatures`, `updatedAt`, `status`, `statusLaporan`, `keteranganStatus`, `statusVerifikasi`, `catatanRingkasan`, `verifiedBy`, `verifiedAt`). Cannot delete reports, manage allowlist/users, or edit system configs (`zone_config`, `kkop_*`, `roster_config`, `management_recipients`, `whms_settings`).
   - **Administrator (`AirportAdmin` / `SuperAdmin`)**: Full read/write/delete on unit operational collections and configurations, manages `user_allowlist` (with strict self-role escalation guard), and reads `audit_logs`.
4. **No Self-Role Escalation**: A user (including AirportAdmin) CANNOT change their own `role` or `isActive` status in `user_allowlist`, nor delete/demote the bootstrapped SuperAdmin (`riowijayanto1991@gmail.com`).
5. **Immutable Audit Trail (`audit_logs`)**: Append-only for verified active allowlisted users with `actorUid == request.auth.uid`, `actorEmail == authEmail()`, and `createdAt == request.time`. `update` and `delete` are permanently denied (`if false`).
6. **Path & Payload Poisoning Protection**: Document IDs must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars) or `isValidEmailId()` for `user_allowlist`. Every write validates strict key allowlists (`hasAll` + `hasOnly`) and type/size bounds.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated List Scrape**: `getDocs(collection(db, 'patrol_reports'))` with `auth == null`. -> **DENIED**.
2. **Email Spoofing (`email_verified == false`)**: Authenticated user token claiming `email: 'riowijayanto1991@gmail.com'` with `email_verified: false`. -> **DENIED**.
3. **Unlisted Sign-In Access**: Verified Google user `stranger@gmail.com` absent from `user_allowlist` attempting to read `zone_config/active`. -> **DENIED**.
4. **Disabled Account Access**: User present in `user_allowlist` with `isActive: false` attempting `patrol_reports` create. -> **DENIED**.
5. **Petugas Cross-Officer Read (`list` without owner filter)**: `WildlifeOfficer` querying `collection(db, 'strike_reports')` without `where('createdByUid', '==', uid)`. -> **DENIED**.
6. **Petugas Identity Spoofing on Create**: `WildlifeOfficer` creating `patrol_reports/patrol-1` with `createdByUid: 'other-officer-uid'`. -> **DENIED**.
7. **Petugas Self-Approval Tampering**: `WildlifeOfficer` updating own `patrol_reports/patrol-1` while injecting `signatures.supervisor`. -> **DENIED**.
8. **Petugas Privilege Escalation**: `WildlifeOfficer` writing to `user_allowlist/officer@cgk.co.id` with `role: 'SuperAdmin'`. -> **DENIED**.
9. **Admin Self-Role Escalation**: `AirportAdmin` updating `user_allowlist/{ownEmail}` to set `role: 'SuperAdmin'`. -> **DENIED**.
10. **Supervisor Unauthorized Deletion or Body Alteration**: `DataReviewer` attempting `deleteDoc('strike_reports/strike-1')` or altering `kronologiStrike` via `updateDoc`. -> **DENIED**.
11. **Shadow / Ghost Field Injection**: Officer sending `{ ...validPatrol, adminOverride: true }` on `patrol_reports` create. -> **DENIED** by `hasOnly(...)`.
12. **Audit Log Tampering / Forged Timestamp**: Any user attempting `updateDoc` or `deleteDoc` on `audit_logs/{id}`, or `create` with backdated `createdAt != request.time` or spoofed `actorUid`. -> **DENIED**.
