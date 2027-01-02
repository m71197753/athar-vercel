// Pages Function: proxies /api/* to the current Athar API on Vercel.
// Keeps the browser same-origin so Clerk cookies keep working.
const API_ORIGIN = "https://athar-edu.vercel.app";

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, API_ORIGIN);

  const headers = new Headers(request.headers);
  headers.set("host", new URL(API_ORIGIN).host);
  headers.set("origin", API_ORIGIN);
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", url.protocol.replace(":", ""));
  headers.delete("cf-connecting-ip");
  headers.delete("cf-ipcountry");

  const init = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;

  const upstream = await fetch(target, init);
  const out = new Response(upstream.body, upstream);

  const cookies = upstream.headers.getSetCookie ? upstream.headers.getSetCookie() : [];
  if (cookies.length) {
    out.headers.delete("set-cookie");
    for (const c of cookies) out.headers.append("set-cookie", c.replace(/;\s*Domain=[^;]+/gi, ""));
  }
  return out;
}
