# Chambal Masala Restaurant 2 — Netlify Admin Edition

This project keeps the existing customer storefront, menu, cart, checkout, map/manual address flow, UPI/COD selection, WhatsApp order summary, customer order tracking, item details and ratings. The Netlify Admin Panel is added at `/admin.html`.


## Public website flow

- `index.html` is the restaurant introduction/brand website, based on the client's public business information.
- The **View Menu & Order** links open `menu.html`.
- `menu.html` is an unchanged copy of the previous customer ordering storefront (`index.html` before this introduction-page addition). Its menu, cart, checkout, payment, WhatsApp order, tracking and existing integrations are retained.
- The Owner Admin Panel remains at `/admin.html`.

## Included Admin Panel

- Owner-only login with credentials stored in Netlify Environment Variables.
- Dashboard with order/payment counts and recent orders.
- Order management: view details, update order status, view payment screenshot.
- Menu management: edit/add/remove menu items, categories, prices, descriptions and emoji. The original 220 menu items are retained as the initial menu.
- Payment management: review UTR and screenshots, manually verify/reject UPI payments, and manually delete a screenshot after delivery with confirmation.
- Customer management: customer list derived from retained orders.
- Delivery management: update order delivery status.
- Reports & analytics: order totals, paid/verified totals, COD counts and retained audit records.
- Website settings: restaurant name, phone, address, UPI ID, QR image path, announcement and opening-hours text.

## Netlify Environment Variables

In Netlify → Site configuration → Environment variables, set:

| Variable | Required | Purpose |
|---|---|---|
| `ADMIN_USER_ID` | Yes | Owner login ID |
| `ADMIN_PASSWORD` | Yes | Strong Owner password |
| `ADMIN_SESSION_SECRET` | Yes | Long random secret used to sign the secure login cookie |
| `GEOAPIFY_API_KEY` | Optional | Server-side address autocomplete/search/reverse geocoding |

Do not put Admin credentials or `ADMIN_SESSION_SECRET` in `config.js`, HTML, Git, or any public file. The Geoapify key is used only by the Netlify `api-geo` Function and is never injected into public JavaScript. Map tiles use OpenStreetMap directly, so the key is not exposed to visitors.

Use a unique, long password and a random session secret (at least 32 random bytes). Never share these values in chat or commit them to the repository.

## Deploy

1. Push the **contents** of this project folder to the root of the Git repository connected to Netlify.
2. In Netlify, set the environment variables listed above.
3. Trigger a fresh deploy. Netlify runs `npm install && node build.js`, publishes the static site, and deploys the Functions.
4. Open `/admin.html`, sign in using `ADMIN_USER_ID` and `ADMIN_PASSWORD`, and test order, payment, menu and settings workflows.
5. Confirm the `scheduled-cleanup` function is deployed and scheduled. Scheduled Functions run on deployed sites, not by opening the HTML file locally.

## Storage and retention rules

- Orders and uploaded payment screenshots are stored in Netlify Blobs, not visitor `localStorage`.
- The Owner can reject an order that the restaurant cannot accept. Rejected orders remain visible as rejected for 24 hours, then the scheduled cleanup permanently deletes the order and its uploaded payment screenshot.
- When the Owner rejects a UPI payment, the `Payment rejected` state and rejection time are saved. Customer tracking displays the rejection. The rejected order and its uploaded payment screenshot are permanently deleted after 24 hours.
- The Owner can also use **Delete order permanently** to immediately delete an order and its stored payment screenshot. This action cannot be undone.
- UPI screenshot upload accepts JPG, PNG or WEBP up to 8 MB.
- Only when an Owner marks an order **Delivered** does its 60-day retention clock start.
- The scheduled cleanup removes full order/customer text after 60 days: customer name, phone, address, item list, notes and other delivery details.
- Pending, accepted, preparing, ready and out-for-delivery orders are not removed by the 60-day cleanup.
- The 60-day cleanup **does not delete payment screenshots**. After delivery, the Owner must use **Delete screenshot** in the Admin Panel and confirm. Screenshots remain stored until that manual action.
- After text cleanup, a compact payment-audit record remains: Order ID, UTR, amount, payment method/status, payment verification date, payment date, delivery date, screenshot deletion date and the screenshot reference while it still exists.
- The cleanup function runs every 15 minutes. Rejected orders/payment-rejected orders are removed on the first run after their 24-hour retention deadline (normally within 15 minutes after the deadline). The existing delivered-order text cleanup still begins after 60 days and runs on that same schedule.

## Free-plan storage caution

Netlify Free has finite usage and storage allowances. This setup reduces retained order text, but it cannot guarantee storage will never fill. Payment screenshots intentionally remain until the Owner manually deletes them. Regularly review delivered orders in the Admin Panel, delete screenshots after payment review, and monitor Netlify usage. Do not upload unnecessary or duplicate screenshots.

## Operational notes

- UPI payments are manually verified. The Owner must compare the UTR and amount with the actual bank/UPI account before choosing **Verify payment**.
- The Admin Panel is owner-authenticated; the static `/admin.html` page itself is not secret, but all order data and admin actions require the signed HTTP-only session cookie.
- Website settings are stored in Netlify Blobs and are served publicly only for storefront display. Never store passwords, private API tokens or secrets in Website Settings.
- The UPI QR setting accepts an existing file path under `assets/`; upload the QR image to that folder through the repository before selecting its path. Map tiles use OpenStreetMap, while optional address search uses the server-side Geoapify key.
- Customer ratings remain in the visitor's browser as in the original site; they are not a cross-device shared rating database.
- Opening `index.html` directly from disk does not run Netlify Functions or persist orders. Test through a deployed Netlify site.
- Netlify Blobs and Functions are the only backend/storage services used by this implementation. WhatsApp, Geoapify and OpenStreetMap remain existing customer-facing integrations from the original site.
