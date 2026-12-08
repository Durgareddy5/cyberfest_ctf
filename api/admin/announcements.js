import { getDb, FieldValue } from '../../lib/firebase-admin.js';
import { requireAdmin, handleApiError } from '../../lib/auth.js';
import { logAdminAction } from '../../lib/audit.js';
import { json, errorResponse, readJsonBody, handleOptions, serializeTimestamp } from '../../lib/http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET(request) {
  try {
    await requireAdmin(request);
    const db = getDb();
    const snap = await db.collection('ctfAnnouncements').orderBy('createdAt', 'desc').limit(50).get();
    const announcements = snap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        title: d.title || '',
        message: d.message || '',
        severity: d.severity || 'info',
        pinned: Boolean(d.pinned),
        createdBy: d.createdBy || 'ADMIN',
        createdAt: serializeTimestamp(d.createdAt),
      };
    });
    return json({ ok: true, announcements });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    const body = await readJsonBody(request);
    const title = String(body.title || '').trim();
    const message = String(body.message || '').trim();
    const severity = ['info', 'warning', 'urgent', 'first_blood'].includes(body.severity)
      ? body.severity
      : 'info';
    const pinned = Boolean(body.pinned);

    if (!title || !message) {
      return errorResponse('Title and message are required.', 400, 'MISSING_FIELDS');
    }

    const db = getDb();
    const ref = await db.collection('ctfAnnouncements').add({
      title,
      message,
      severity,
      pinned,
      createdBy: admin.email,
      createdAt: FieldValue.serverTimestamp(),
    });

    await logAdminAction(db, admin, 'announcements.create', { id: ref.id, title, severity, pinned });

    return json(
      {
        ok: true,
        id: ref.id,
        announcement: {
          id: ref.id,
          title,
          message,
          severity,
          pinned,
          createdBy: admin.email,
          createdAt: Date.now(),
        },
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request) {
  try {
    const admin = await requireAdmin(request);
    const body = await readJsonBody(request);
    const id = String(body.id || '').trim();
    if (!id) return errorResponse('Announcement id is required.', 400, 'MISSING_ID');

    const db = getDb();
    const updates = {};
    if (body.pinned !== undefined) updates.pinned = Boolean(body.pinned);
    if (body.title !== undefined) updates.title = String(body.title).trim();
    if (body.message !== undefined) updates.message = String(body.message).trim();

    await db.collection('ctfAnnouncements').doc(id).update(updates);
    await logAdminAction(db, admin, 'announcements.update', { id, updates });

    return json({ ok: true, id });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request) {
  try {
    const admin = await requireAdmin(request);
    const url = new URL(request.url);
    const body = await readJsonBody(request).catch(() => ({}));
    const id = String(url.searchParams.get('id') || body.id || '').trim();
    if (!id) return errorResponse('Announcement id is required.', 400, 'MISSING_ID');

    const db = getDb();
    await db.collection('ctfAnnouncements').doc(id).delete();
    await logAdminAction(db, admin, 'announcements.delete', { id });

    return json({ ok: true, deletedId: id });
  } catch (err) {
    return handleApiError(err);
  }
}
