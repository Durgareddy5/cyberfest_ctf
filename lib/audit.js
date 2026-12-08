/**
 * Immutable Admin Audit Logger -> `ctfAuditLogs`.
 */
import { FieldValue } from './firebase-admin.js';

export async function logAdminAction(db, adminUser, action, details = {}) {
  try {
    await db.collection('ctfAuditLogs').add({
      action,
      adminUid: adminUser.uid,
      adminEmail: adminUser.email,
      adminName: adminUser.name || adminUser.email,
      details,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error('[AuditLog] Failed to write audit log:', err?.message || err);
  }
}
