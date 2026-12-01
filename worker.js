/**
 * CartGuard licence endpoint.
 *
 * Verifies a licence key against Payhip's licence API (v2). Allowed keys:
 *   PAYHIP_PRODUCT_SECRET  – the product secret key from the Payhip product page
 *                            (Advanced options → license keys). Sent as the
 *                            `product-secret-key` header, never to the browser.
 *   PAYHIP_PRODUCT_LINK    – optional. The product's Payhip link code, e.g. "mVT0".
 *                            When set, keys from other products are rejected.
 *   MANUAL_KEYS            – optional comma-separated list of keys you hand out
 *                            yourself (support, gifts, pre-launch testing).
 *
 * Every other request is served from the static assets in ./public.
 */

const RATE_LIMIT = { windowMs: 60_000, max: 20 };
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now - entry.start > RATE_LIMIT.windowMs) {
    hits.set(ip, { start: now, count: 1 });
    if (hits.size > 5000) hits.clear();
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT.max;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function verifyLicence(rawKey, env) {
  const key = String(rawKey || "").trim().toUpperCase();
  if (!key) return { valid: false, reason: "empty" };
  if (key.length < 6 || key.length > 120) return { valid: false, reason: "invalid" };

  const manual = String((env && env.MANUAL_KEYS) || "")
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
  if (manual.includes(key)) return { valid: true, source: "manual", email: "" };

  const secret = env && env.PAYHIP_PRODUCT_SECRET;
  if (!secret) {
    // Manual keys are a real way to hand out access; an unknown key is then just wrong.
    return { valid: false, reason: manual.length ? "invalid" : "not_configured" };
  }

  const url = new URL("https://payhip.com/api/v2/license/verify");
  url.searchParams.set("license_key", key);

  let response;
  try {
    response = await fetch(url.toString(), {
      method: "GET",
      headers: { "product-secret-key": secret, accept: "application/json" },
    });
  } catch (error) {
    console.error("Payhip licence request failed", error);
    return { valid: false, reason: "upstream" };
  }

  if (response.status === 401 || response.status === 403) {
    console.error("Payhip rejected the product secret key (check PAYHIP_PRODUCT_SECRET)");
    return { valid: false, reason: "not_configured" };
  }
  // 400 and 404 are how Payhip says "no such key"; only 5xx and friends are outages.
  if (!response.ok && response.status !== 400 && response.status !== 404) {
    return { valid: false, reason: "upstream" };
  }

  const text = await response.text();
  let data = null;
  try {
    const parsed = text ? JSON.parse(text) : null;
    const payload = parsed && parsed.data ? parsed.data : null;
    // An unknown key can come back as an empty body, a `400`, or `"data": []`.
    data = Array.isArray(payload) ? payload[0] || null : payload;
  } catch (error) {
    data = null;
  }

  if (!data || data.enabled !== true) return { valid: false, reason: "invalid" };

  const expectedProduct = env && env.PAYHIP_PRODUCT_LINK;
  if (expectedProduct && data.product_link !== expectedProduct) {
    return { valid: false, reason: "wrong_product" };
  }

  return {
    valid: true,
    source: "payhip",
    email: typeof data.buyer_email === "string" ? data.buyer_email : "",
    product: typeof data.product_name === "string" ? data.product_name : "",
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/licence") {
      if (request.method !== "POST") return json({ valid: false, reason: "bad_method" }, 405);

      const ip = request.headers.get("cf-connecting-ip") || "local";
      if (rateLimited(ip)) return json({ valid: false, reason: "rate_limited" }, 429);

      let key = "";
      try {
        const body = await request.json();
        key = typeof body.key === "string" ? body.key : "";
      } catch (error) {
        key = "";
      }
      const result = await verifyLicence(key, env);
      return json(result, 200);
    }

    if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};
