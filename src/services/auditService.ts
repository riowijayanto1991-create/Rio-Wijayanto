import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { authFetch } from '../utils/apiClient';

export interface AuditEventInput {
  action: string;
  entityType: string;
  entityId: string;
  details?: string;
  result?: 'SUCCESS' | 'DENIED' | 'FAILED';
  actorRole?: string;
  airportId?: string;
}

function generateAuditDocId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `aud_${Date.now()}_${rand}`;
}

/**
 * Records an immutable audit event in Firestore (`audit_logs`)
 * and mirrors to the server hash-chained audit ledger when online.
 */
export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) return;

  const id = generateAuditDocId();
  const nowIso = new Date().toISOString();
  const emailLower = fbUser.email.toLowerCase();

  // Matches firestore.rules isValidAuditLog strict allowlist
  const firestorePayload = {
    id,
    actorUid: fbUser.uid,
    actorEmail: emailLower,
    actorRole: (input.actorRole || 'UNKNOWN').slice(0, 64),
    action: input.action.slice(0, 120),
    entityType: input.entityType.slice(0, 80),
    entityId: String(input.entityId || '-').slice(0, 160),
    details: input.details ? String(input.details).slice(0, 1000) : '',
    result: input.result || 'SUCCESS',
    timestamp: nowIso,
    createdAt: serverTimestamp()
  };

  try {
    await Promise.race([
      setDoc(doc(db, 'audit_logs', id), firestorePayload),
      new Promise<void>((resolve) => setTimeout(resolve, 6000))
    ]);
  } catch {
    // Do not block primary operation if offline or quota-limited
  }

  // Also mirror into backend tamper-evident SHA-256 ledger when authenticated & online
  if (typeof navigator === 'undefined' || navigator.onLine) {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 6000) : undefined;
      try {
        await authFetch('/api/auth/audit/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          skipAuthErrorEvent: true,
          airportId: input.airportId || 'WIII',
          signal: controller?.signal,
          body: JSON.stringify({
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId,
            details: input.details || '',
            result: input.result || 'SUCCESS',
            airportId: input.airportId || 'WIII'
          })
        });
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    } catch {
      // Ignore offline/network audit mirror failures
    }
  }
}
