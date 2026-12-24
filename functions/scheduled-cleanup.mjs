import { getStore } from '@netlify/blobs';
export const config = { schedule: '@daily' };
const RETENTION_MS = 60 * 24 * 60 * 60 * 1000;
export default async () => {
  const store = getStore('chambal-orders'); const listing = await store.list({ prefix: 'order:' }); const cutoff = Date.now() - RETENTION_MS; let cleaned = 0;
  for (const item of listing.blobs) {
    const order = await store.get(item.key, { type: 'json' });
    if (!order || order.status !== 5 || !order.deliveredAt || !Number.isFinite(Date.parse(order.deliveredAt)) || Date.parse(order.deliveredAt) > cutoff) continue;
    // Only customer/order text is purged. Payment proof stays until the Owner manually deletes it.
    const audit = {
      id: order.id, status: 'retained-audit', payment: order.payment || '', utr: order.utr || '', total: Number(order.total || 0),
      paymentStatus: order.paymentStatus || '', paymentVerifiedAt: order.paymentVerifiedAt || null,
      paymentDate: order.time || order.createdAt || null, deliveredAt: order.deliveredAt,
      screenshotKey: order.screenshotKey || null, screenshotDeletedAt: order.screenshotDeletedAt || null,
      cleanedAt: new Date().toISOString()
    };
    await store.setJSON(item.key, audit); cleaned++;
  }
  return { cleaned, policy: 'Delivered order text removed after 60 days; screenshot remains until Owner confirms deletion.' };
};
