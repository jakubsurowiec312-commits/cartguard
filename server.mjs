// Local development server. Runs the same Worker code as production, with the
// files in ./public served as static assets.
//
//   npm run dev
//   PAYHIP_PRODUCT_SECRET=... MANUAL_KEYS=TEST-KEY-1234 npm run dev
//
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "./worker.js";

const ROOT = fileURLToPath(new URL("./public/", import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
};

async function serveAssets(request) {
  const url = new URL(request.url);
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const full = normalize(join(ROOT, pathname));

  if (!full.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) {
    return new Response("Forbidden", { status: 403 });
  }

  try {
    const file = await readFile(full);
    return new Response(file, {
      headers: {
        "content-type": TYPES[extname(full).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

const env = {
  PAYHIP_PRODUCT_SECRET: process.env.PAYHIP_PRODUCT_SECRET || "",
  PAYHIP_PRODUCT_LINK: process.env.PAYHIP_PRODUCT_LINK || "",
  MANUAL_KEYS: process.env.MANUAL_KEYS || "",
  ASSETS: { fetch: serveAssets },
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") headers.set(name, value);
      else if (Array.isArray(value)) headers.set(name, value.join(", "));
    }

    let body;
    if (req.method && !["GET", "HEAD"].includes(req.method)) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      body = chunks.length ? Buffer.concat(chunks) : undefined;
    }

    const request = new Request(url, { method: req.method, headers, body });
    const response = await worker.fetch(request, env);

    res.statusCode = response.status;
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    res.statusCode = 500;
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.end("Internal error");
  }
});

server.listen(PORT, HOST, () => {
  const licence = env.PAYHIP_PRODUCT_SECRET
    ? "Payhip product secret loaded"
    : env.MANUAL_KEYS
      ? "no Payhip secret, manual keys enabled"
      : "no Payhip secret and no manual keys: unlocking will report 'not configured'";
  console.log(`CartGuard on http://localhost:${PORT} — ${licence}`);
});
