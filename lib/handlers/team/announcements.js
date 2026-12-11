import { getDb, isFirebaseAdminConfigured } from '../../firebase-admin.js';
import { json, handleOptions, serializeTimestamp, PUBLIC_CACHE_HEADERS } from '../../http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET() {
  if (!isFirebaseAdminConfigured()) {
    return json({ ok: true, announcements: [] });
  }

  try {
    const db = getDb();
    const snap = await db
      .collection('ctfAnnouncements')
      .orderBy('createdAt', 'desc')
      .limit(40)
      .get();

    const announcements = snap.docs
      .map((doc) => {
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
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.createdAt || 0) - (a.createdAt || 0));

    return json({ ok: true, announcements }, 200, PUBLIC_CACHE_HEADERS);
  } catch (err) {
    return json({ ok: false, error: err?.message || 'Failed to load announcements' }, 500);
  }
}
