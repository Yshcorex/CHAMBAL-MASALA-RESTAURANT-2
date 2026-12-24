import { getStore } from '@netlify/blobs';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const store = () => getStore('chambal-orders');
export default async (req) => {
  const db = store();
  if (req.method === 'POST') {
    let form; try { form = await req.formData(); } catch { return json({ error: 'Invalid order submission.' }, 400); }
    let order; try { order = JSON.parse(form.get('order') || '{}'); } catch { return json({ error: 'Invalid order data.' }, 400); }
    const required = ['id','name','phone','addr','items','total'];
    if (required.some(k => !order[k]) || !/^CMR-[0-9]{6}$/.test(String(order.id)) || !/^[6-9][0-9]{9}$/.test(String(order.phone))) return json({ error: 'Missing or invalid order details.' }, 400);
    if (!Number.isFinite(Number(order.total)) || Number(order.total) <= 0 || !order.items || typeof order.items !== 'object' || Array.isArray(order.items)) return json({ error: 'Invalid order amount or items.' }, 400);
    if (await db.get(`order:${order.id}`)) return json({ error: 'Order ID collision. Please submit again.' }, 409);
    const proof = form.get('screenshot'); let screenshotKey = null;
    if (order.payment === 'UPI payment (manual verification)') {
      if (!order.utr || !(proof instanceof File) || proof.size < 1 || proof.size > 8 * 1024 * 1024 || !['image/png','image/jpeg','image/webp'].includes(proof.type)) return json({ error: 'A valid UTR and JPG, PNG or WEBP screenshot (max 8 MB) are required.' }, 400);
      screenshotKey = `screenshots/${order.id}`; await db.set(screenshotKey, proof, { metadata: { contentType: proof.type, originalName: proof.name, uploadedAt: new Date().toISOString() } });
    }
    const now = new Date().toISOString();
    const record = { ...order, status: 0, paymentStatus: order.payment === 'UPI payment (manual verification)' ? 'Pending verification' : 'Cash on delivery', screenshotKey, screenshotDeletedAt: null, deliveredAt: null, createdAt: now };
    await db.setJSON(`order:${order.id}`, record);
    return json({ ok: true, order: { id: record.id, status: record.status, paymentStatus: record.paymentStatus } }, 201);
  }
  if (req.method === 'GET') {
    const url = new URL(req.url), id = (url.searchParams.get('id') || '').trim(), phone = (url.searchParams.get('phone') || '').trim();
    if (!/^CMR-[0-9]{6}$/.test(id) || !/^[6-9][0-9]{9}$/.test(phone)) return json({ error: 'Enter a valid order ID and mobile number.' }, 400);
    const order = await db.get(`order:${id}`, { type: 'json' });
    if (!order || order.phone !== phone || order.status === 'retained-audit') return json({ error: 'No matching order found.' }, 404);
    return json({
      id: order.id,
      status: order.status,
      items: order.items || {},
      total: order.total,
      payment: order.payment,
      paymentStatus: order.paymentStatus,
      paymentVerifiedAt: order.paymentVerifiedAt || null,
      paymentRejectedAt: order.paymentRejectedAt || null,
      orderRejectedAt: order.orderRejectedAt || null,
      orderRejectionReason: order.orderRejectionReason || null,
      autoDeleteAt: order.autoDeleteAt || null,
      createdAt: order.createdAt || order.time,
      deliveredAt: order.deliveredAt || null
    });
  }
  return json({ error: 'Method not allowed.' }, 405);
};
