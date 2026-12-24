import { getStore } from '@netlify/blobs';
// Run frequently so a rejected order is removed shortly after its 24-hour retention window.
export const config = { schedule: '*/15 * * * *' };
const REJECTED_RETENTION_MS = 24 * 60 * 60 * 1000;
const DELIVERED_RETENTION_MS = 60 * 24 * 60 * 60 * 1000;
export default async () => {
  const store = getStore('chambal-orders');
  const listing = await store.list({ prefix: 'order:' });
  const now = Date.now();
  let rejectedDeleted = 0;
  let deliveredCleaned = 0;

  for (const item of listing.blobs) {
    const order = await store.get(item.key, { type: 'json' });
    if (!order) continue;

    // Rejected orders and payment-rejected orders are fully deleted after 24 hours.
    // Delete the associated uploaded screenshot too, so it does not occupy Blobs storage.
    const rejectedAt = order.orderRejectedAt || order.paymentRejectedAt;
    const rejectionExpiry = order.autoDeleteAt
      ? Date.parse(order.autoDeleteAt)
      : (rejectedAt ? Date.parse(rejectedAt) + REJECTED_RETENTION_MS : NaN);
    if (Number.isFinite(rejectionExpiry) && rejectionExpiry <= now) {
      try {
        if (order.screenshotKey) await store.delete(order.screenshotKey);
        await store.delete(item.key);
        rejectedDeleted++;
      } catch (error) {
        // Keep the order record if its screenshot could not be removed; the next run retries.
        console.error('Rejected order cleanup failed:', item.key, error);
      }
      continue;
    }

    // Existing policy retained: after delivery, replace customer/order text with a compact
    // payment-audit record after 60 days. Payment screenshots remain until Owner deletes them.
    const deliveredAt = Date.parse(order.deliveredAt || '');
    if (order.status !== 5 || !Number.isFinite(deliveredAt) || deliveredAt > now - DELIVERED_RETENTION_MS) continue;
    const audit = {
      id: order.id, status: 'retained-audit', payment: order.payment || '', utr: order.utr || '', total: Number(order.total || 0),
      paymentStatus: order.paymentStatus || '', paymentVerifiedAt: order.paymentVerifiedAt || null,
      paymentDate: order.time || order.createdAt || null, deliveredAt: order.deliveredAt,
      screenshotKey: order.screenshotKey || null, screenshotDeletedAt: order.screenshotDeletedAt || null,
      cleanedAt: new Date().toISOString()
    };
    await store.setJSON(item.key, audit);
    deliveredCleaned++;
  }

  return {
    rejectedDeleted,
    deliveredCleaned,
    policy: 'Order/payment rejections are fully deleted after 24 hours; delivered order text is reduced to a payment audit after 60 days.'
  };
};
