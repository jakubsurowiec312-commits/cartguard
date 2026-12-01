# CartGuard

**Buy:** [CartGuard — $29.99](https://payhip.com/b/3FmhB) · **Free audit:** [cartguard-6q8a4o.freebuff.site](https://cartguard-6q8a4o.freebuff.site) · **Shop:** [payhip.com/HelooYiv](https://payhip.com/HelooYiv) · **Facebook:** [facebook.com/CartRounds](https://www.facebook.com/CartRounds)

A guided **30-point checkout path audit** for small shops. The owner walks one real
purchase — product page, cart, order form, payment — records what happened, and gets a
report they can print and a ticket a developer can act on.

Runs entirely in the browser: no account, no database, no analytics. Audits are stored in
`localStorage` and can be exported as a JSON backup.

Sold as a **one-time purchase** ($29.99) through Payhip; the licence key unlocks Pro
(unlimited shops, printable report, ticket export, re-test log).

---

## What is in here

```
public/index.html   marketing page: sample report, 30 checks, price, FAQ
public/privacy.html what leaves the browser and what never does
public/terms.html   licence scope, no-warranty, refunds via Payhip
public/app.html     the audit app
public/app.js       audit state, rendering, licence gate, report, ticket, CSV
public/checks.js    the 30 checks: instruction, reason, severity
public/config.js    brand, price, Payhip link, support email  ← edit this
public/styles.css   all styling, including print rules
public/favicon.svg  icon
worker.js           /api/licence (Payhip verification) + static assets
server.mjs          local dev server, runs the same worker
sites.manifest.json hosting manifest
LICENSE             commercial licence: private source, paid keys
```

## Free and Pro

| | Free | Pro (one payment) |
| --- | --- | --- |
| All 30 checks | yes | yes |
| Audits in progress | one shop | unlimited |
| Report on screen | yes | yes |
| Print / save as PDF | — | yes |
| Ticket export (.md) | — | yes |
| Re-test log with fix notes | — | yes |
| Answers as CSV | — | yes |
| JSON backup and restore | yes | yes |

The gate lives in `public/app.js` (`isPro()`), so it is deliberately soft: this is a
static app, anyone determined can patch their own copy. The licence key stops casual
sharing and refund abuse.

An **example audit** (invented notes, one verified fix) is one click away from the empty
state, so a buyer can see the report and the ticket before entering anything about their
own shop.

## Local development

```bash
npm run dev                      # http://localhost:3000
```

Test the Pro unlock without Payhip by handing yourself a key:

```bash
MANUAL_KEYS=CART-TEST-0001 npm run dev
```

Paste `CART-TEST-0001` in **Data & licence** and everything unlocks. Without
`PAYHIP_PRODUCT_SECRET` or `MANUAL_KEYS`, the app says the licence check is not connected
rather than pretending the key is wrong.

---

## Selling it on Payhip — the steps that matter

1. **Create the product** on Payhip as a digital product, price `29.99`, one-time
   payment. Make it a *product*, not a subscription.
2. On the product's edit page, open **Advanced options** and tick
   **Generate unique license keys for each sale**. Set the usage limit to something
   generous (for example 10 devices) or unlimited — Payhip disables a key automatically
   after a refund.
3. Two values come out of that page:
   - the **product secret key** → `PAYHIP_PRODUCT_SECRET`
   - the **product link code** (looks like `mVT0`) → `PAYHIP_PRODUCT_LINK`

   Put the secret in the host's environment/secret store, never in this repo. The
   `product-secret-key` header is read on the server only; the browser never sees it.
4. Set the checkout URL and contact address in `public/config.js`:

   ```js
   PAYHIP_URL: "https://payhip.com/b/your-product-link",
   SUPPORT_EMAIL: "you@your-domain.com",
   ```

   Until `PAYHIP_URL` is replaced, the buy buttons scroll to the price section instead of
   leading to a dead checkout page.
5. Deploy (below). Then buy your own product once with a real card to confirm the key
   arrives and unlocks the app, and refund yourself from Payhip — the key will be
   disabled, which is also worth confirming.

### How the key is checked

`POST /api/licence { "key": "..." }` → worker → Payhip
`GET https://payhip.com/api/v2/license/verify?license_key=...` with the
`product-secret-key` header. The worker returns `{ valid: true }` only when Payhip says
`enabled: true` and, if `PAYHIP_PRODUCT_LINK` is set, the key belongs to that product.
Unknown keys get an empty body from Payhip, which is treated as invalid. Results are not
cached, and requests are throttled per IP.

Because everything runs client-side, a determined person can always patch their own copy
of a static app. The key check stops casual sharing and refund abuse; it is not DRM.

---

## Deploying

The app is a static bundle plus one tiny Worker route, so any Workers-compatible host
works. With Freebuff Sites:

```bash
# preview only; publishing is a separate, explicit step
sites_deploy with sites.manifest.json
```

Set the same two environment variables on the host (`PAYHIP_PRODUCT_SECRET`,
`PAYHIP_PRODUCT_LINK`). If you host the static files on a plain static host instead, the
`/api/licence` route needs a server — the licence gate stops working without it.

## Changing the product

- **Name, price, links**: `public/config.js`.
- **Checks**: `public/checks.js` — each entry has `stage`, `severity`, `title`, `test`,
  `why`. Add or remove freely; the counts on the landing page and the four stage names in
  `STAGES` are written by hand, so keep them in step.
- **Sample report** on the landing page: static rows in `public/index.html`, labelled as an
  example. Keep the label if you change the rows.
- **Market**: the checks are written for a European/BLIK-and-card context. Change the
  payment checks for your market before selling elsewhere.

## Not included, on purpose

No automated crawling, no monitoring, no accounts, no analytics, no card data. The tool
guides a human through a real purchase in their own shop; it does not test the shop for
them, and the report says so.
