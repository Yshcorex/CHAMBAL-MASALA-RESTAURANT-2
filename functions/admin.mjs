import { getStore } from '@netlify/blobs';
import { createHmac, timingSafeEqual } from 'node:crypto';

const db = () => getStore('chambal-orders');
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
const secret = () => process.env.ADMIN_SESSION_SECRET || '';
const sign = value => createHmac('sha256', secret()).update(value).digest('base64url');
function safeEqual(a, b) { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); }
function cookieValue(req, name) { return (req.headers.get('cookie') || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`))?.slice(name.length + 1) || ''; }
function validSession(req) {
  if (!secret()) return false;
  const raw = cookieValue(req, 'cmr_admin'); const [payload, signature] = raw.split('.');
  if (!payload || !signature) return false;
  if (!safeEqual(signature, sign(payload))) return false;
  try { const data = JSON.parse(Buffer.from(payload, 'base64url').toString()); return data.exp > Date.now() && data.role === 'owner'; } catch { return false; }
}
const cookie = (value, maxAge) => `cmr_admin=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
const defaultSettings = { storeName: 'Chambal Masala Restaurant 2', phone: '+91 94257 00099', address: 'C32, Gandhi Nagar, Gwalior, Madhya Pradesh', upiId: '9425700099@ptaxis', upiQr: 'assets/upi-qr.webp', announcement: 'All India Food Service', openingHours: 'Please call to confirm availability' };
async function readOrders(store) {
  const listing = await store.list({ prefix: 'order:' }); const orders = [];
  for (const item of listing.blobs) { const o = await store.get(item.key, { type: 'json' }); if (o) orders.push(o); }
  return orders.sort((a,b) => new Date(b.createdAt || b.time || 0) - new Date(a.createdAt || a.time || 0));
}
function validateMenu(items) {
  if (!Array.isArray(items) || items.length > 1000) return false;
  return items.every(x => Array.isArray(x) && typeof x[0] === 'string' && x[0].trim() && x[0].length <= 100 && !/[<>\"`\\]/.test(x[0]) && typeof x[1] === 'string' && x[1].trim() && x[1].length <= 60 && !/[<>\"`\\]/.test(x[1]) && (x[2] === null || (Number.isFinite(Number(x[2])) && Number(x[2]) >= 0 && Number(x[2]) <= 1000000)) && typeof x[3] === 'string' && x[3].length <= 500 && !/[<>`]/.test(x[3]) && typeof (x[4] || '🍽️') === 'string' && String(x[4] || '🍽️').length <= 12);
}
export default async (req) => {
  const url = new URL(req.url), action = url.searchParams.get('action') || '', store = db();
  // Public storefront configuration contains no secrets.
  if (req.method === 'GET' && action === 'public-config') {
    const settings = await store.get('settings:site', { type: 'json' }) || defaultSettings;
    const menu = await store.get('settings:menu', { type: 'json' });
    return json({ settings, menu: menu || null });
  }
  if (!process.env.ADMIN_USER_ID || !process.env.ADMIN_PASSWORD || !secret()) return json({ error: 'Admin environment variables are not configured in Netlify.' }, 503);
  if (req.method === 'POST' && action === 'login') {
    let body; try { body = await req.json(); } catch { return json({ error: 'Invalid login.' }, 400); }
    const userOk = safeEqual(body.userId || '', process.env.ADMIN_USER_ID), passOk = safeEqual(body.password || '', process.env.ADMIN_PASSWORD);
    if (!userOk || !passOk) return json({ error: 'Invalid User ID or Password.' }, 401);
    const payload = Buffer.from(JSON.stringify({ role: 'owner', exp: Date.now() + 8 * 60 * 60 * 1000 })).toString('base64url');
    return json({ ok: true }, 200, { 'set-cookie': cookie(`${payload}.${sign(payload)}`, 8 * 60 * 60) });
  }
  if (req.method === 'POST' && action === 'logout') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  if (!validSession(req)) return json({ error: 'Owner login required.' }, 401);

  if (req.method === 'GET' && action === 'orders') return json({ orders: await readOrders(store) });
  if (req.method === 'GET' && action === 'menu') return json({ menu: await store.get('settings:menu', { type: 'json' }) || null });
  if (req.method === 'POST' && action === 'menu') {
    let body; try { body = await req.json(); } catch { return json({ error: 'Invalid menu data.' }, 400); }
    if (!validateMenu(body.menu)) return json({ error: 'Menu format is invalid. No changes were saved.' }, 400);
    await store.setJSON('settings:menu', body.menu); return json({ ok: true, count: body.menu.length });
  }
  if (req.method === 'GET' && action === 'settings') return json({ settings: await store.get('settings:site', { type: 'json' }) || defaultSettings });
  if (req.method === 'POST' && action === 'settings') {
    let body; try { body = await req.json(); } catch { return json({ error: 'Invalid settings.' }, 400); }
    const s = body.settings || {};
    const clean = {
      storeName: String(s.storeName || defaultSettings.storeName).slice(0,100),
      phone: String(s.phone || defaultSettings.phone).slice(0,40),
      address: String(s.address || defaultSettings.address).slice(0,300),
      upiId: String(s.upiId || '').slice(0,120),
      upiQr: /^assets\/[a-zA-Z0-9._-]+$/.test(String(s.upiQr || '')) ? String(s.upiQr) : defaultSettings.upiQr,
      announcement: String(s.announcement || '').slice(0,180),
      openingHours: String(s.openingHours || '').slice(0,180)
    };
    await store.setJSON('settings:site', clean); return json({ ok: true, settings: clean });
  }
  if (req.method === 'GET' && action === 'screenshot') {
    const id = url.searchParams.get('id') || ''; const order = await store.get(`order:${id}`, { type: 'json' });
    if (!order?.screenshotKey || order.screenshotDeletedAt) return json({ error: 'Screenshot is not available.' }, 404);
    const blob = await store.get(order.screenshotKey, { type: 'blob' }); if (!blob) return json({ error: 'Screenshot not found.' }, 404);
    return new Response(blob, { headers: { 'content-type': blob.type || 'application/octet-stream', 'cache-control': 'no-store', 'content-disposition': 'inline', 'x-content-type-options': 'nosniff' } });
  }
  if (req.method === 'POST' && action === 'update') {
    let body; try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
    const order = await store.get(`order:${body.id}`, { type: 'json' }); if (!order) return json({ error: 'Order not found.' }, 404);
    if (body.action === 'status') {
      const status = Number(body.status); if (!Number.isInteger(status) || status < 0 || status > 5 || order.status === 'retained-audit' || order.orderRejectedAt) return json({ error: 'Invalid status. Rejected orders cannot be progressed.' }, 400);
      order.status = status; if (status === 5 && !order.deliveredAt) order.deliveredAt = new Date().toISOString();
    } else if (body.action === 'verify') {
      if (!['Paid — manually verified', 'Payment rejected'].includes(body.paymentStatus)) return json({ error: 'Invalid payment status.' }, 400);
      if (order.payment !== 'UPI payment (manual verification)') return json({ error: 'Only UPI orders can be verified or rejected.' }, 400);
      const now = new Date();
      order.paymentStatus = body.paymentStatus;
      if (body.paymentStatus.startsWith('Paid')) {
        order.paymentVerifiedAt = now.toISOString();
        order.paymentRejectedAt = null;
        if (!order.orderRejectedAt) order.autoDeleteAt = null;
      } else {
        order.paymentVerifiedAt = null;
        order.paymentRejectedAt = now.toISOString();
        order.autoDeleteAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
      }
    } else if (body.action === 'reject-order') {
      if (order.status === 5 || order.status === 'retained-audit') return json({ error: 'A delivered or archived order cannot be rejected.' }, 409);
      if (order.orderRejectedAt) return json({ error: 'This order has already been rejected.' }, 409);
      const now = new Date();
      order.orderRejectedAt = now.toISOString();
      order.orderRejectionReason = String(body.reason || 'Order not accepted by restaurant.').slice(0, 240);
      order.autoDeleteAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    } else if (body.action === 'delete-order') {
      if (order.screenshotKey) await store.delete(order.screenshotKey);
      await store.delete(`order:${order.id}`);
      return json({ ok: true, deletedId: order.id });
    } else if (body.action === 'delete-screenshot') {
      if (order.status !== 5 && order.status !== 'retained-audit' || !order.deliveredAt) return json({ error: 'Screenshot can only be deleted after delivery.' }, 409);
      if (!order.screenshotKey || order.screenshotDeletedAt) return json({ error: 'Screenshot is already deleted or unavailable.' }, 404);
      await store.delete(order.screenshotKey); order.screenshotDeletedAt = new Date().toISOString(); order.screenshotKey = null;
    } else return json({ error: 'Unknown action.' }, 400);
    await store.setJSON(`order:${order.id}`, order); return json({ ok: true, order });
  }
  return json({ error: 'Not found.' }, 404);
};
