set -e
HERE0=$(pwd)
npm install --prefix "$HERE0" --no-save --no-package-lock @vercel/blob@2.9.0 unpdf
export NODE_PATH="$HERE0/node_modules"
rm -rf _athar
git clone --depth 1 https://github.com/m71197753/athar.git _athar
HERE=$(pwd)
cd _athar
node "$HERE/phone-patch.mjs" .
node "$HERE/patch-link.mjs" .
node "$HERE/image-patch.mjs" .
node "$HERE/plan-patch.mjs" .
cat > artifacts/api-server/src/lib/academy-storage.ts <<'ZZEOF'
// Vercel Blob replacement for the Replit App Storage module (same exports).
import { del, get, head } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { randomUUID } from "node:crypto";
import { PassThrough, Readable, Transform } from "node:stream";
import type { AcademyUploadMime } from "./academy-content";
import { validAcademyExtraHeader } from "./academy-library-formats";

const MAX_BYTES = 200 * 1024 * 1024;
const token = () => {
  const t = process.env.BLOB_READ_WRITE_TOKEN;
  if (!t) throw new Error("Blob storage is not configured");
  return t;
};

export async function createAcademyUpload(): Promise<{ objectPath: string; uploadUrl: string }> {
  const objectPath = `academy/${randomUUID()}`;
  const clientToken = await generateClientTokenFromReadWriteToken({
    token: token(),
    pathname: objectPath,
    maximumSizeInBytes: MAX_BYTES,
    addRandomSuffix: false,
    allowOverwrite: false,
    validUntil: Date.now() + 2 * 60 * 60 * 1000,
  });
  const uploadUrl = `https://vercel.com/api/blob/?pathname=${encodeURIComponent(objectPath)}#vbtoken=${clientToken}`;
  return { objectPath, uploadUrl };
}

async function readHead(path: string, n: number): Promise<Buffer> {
  const res = await get(path, { access: "private", token: token(), headers: { Range: `bytes=0-${n - 1}` } });
  if (!res || !res.stream) throw new Error("missing");
  const reader = res.stream.getReader();
  const parts: Buffer[] = [];
  let len = 0;
  while (len < n) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(Buffer.from(value));
    len += value.length;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(parts).subarray(0, n);
}

export async function validateAcademyUpload(
  path: string,
  mime: AcademyUploadMime,
  expectedSize: number,
  maxBytes: number | null = null,
): Promise<string | null> {
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 1 ||
    (maxBytes !== null && expectedSize > maxBytes)) return null;
  let meta;
  try { meta = await head(path, { token: token() }); } catch { return null; }
  if (Number(meta.size) !== expectedSize || meta.contentType?.split(";")[0] !== mime) return null;
  const header = await readHead(path, 16);
  const valid = validAcademyExtraHeader(header, mime) ||
    (mime === "application/pdf" && header.subarray(0, 5).toString("ascii") === "%PDF-") ||
    (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
      header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04) ||
    (mime === "text/plain" && header.length > 0 && !header.includes(0)) ||
    (mime === "image/jpeg" && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) ||
    (mime === "image/png" && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (mime === "image/webp" &&
      header.subarray(0, 4).toString("ascii") === "RIFF" &&
      header.subarray(8, 12).toString("ascii") === "WEBP") ||
    (mime === "video/mp4" && header.subarray(4, 8).toString("ascii") === "ftyp") ||
    (mime === "video/webm" && header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])));
  if (!valid) {
    await del(path, { token: token() }).catch(() => {});
    return null;
  }
  // The upload token disallows overwrite, so the verified object cannot be replaced.
  return path;
}

export async function readAcademyAsset(path: string): Promise<Buffer> {
  const res = await get(path, { access: "private", token: token() });
  if (!res || !res.stream) throw new Error("File not found");
  return Buffer.from(await new Response(res.stream).arrayBuffer());
}

export function streamAcademyAsset(path: string, range?: { start: number; end: number }) {
  const out = new PassThrough();
  (async () => {
    const res = await get(path, {
      access: "private",
      token: token(),
      ...(range ? { headers: { Range: `bytes=${range.start}-${range.end}` } } : {}),
    });
    if (!res || !res.stream) throw new Error("File not found");
    let src: Readable = Readable.fromWeb(res.stream as any);
    if (range && !res.headers.get("content-range")) {
      // Server ignored the range header: slice locally.
      let pos = 0;
      src = src.pipe(new Transform({
        transform(chunk: Buffer, _enc, cb) {
          const s = pos, e = pos + chunk.length;
          pos = e;
          const from = Math.max(range.start, s), to = Math.min(range.end + 1, e);
          cb(null, from < to ? chunk.subarray(from - s, to - s) : null);
        },
      }));
    }
    src.on("error", err => out.destroy(err));
    src.pipe(out);
  })().catch(err => out.destroy(err));
  return out;
}

export async function deleteAcademyAsset(path: string): Promise<void> {
  await del(path, { token: token() }).catch(() => {});
}
ZZEOF
npx --yes pnpm@10 install --frozen-lockfile --config.strict-dep-builds=false
(cd artifacts/athar-students && PORT=3000 BASE_PATH=/ NODE_ENV=production npx --yes pnpm@10 run build)
OUT="$HERE/.vercel/output"
rm -rf "$OUT"
mkdir -p "$OUT/static" "$OUT/functions/api.func"
cp -r artifacts/athar-students/dist/public/. "$OUT/static/"
cat > "$OUT/static/blob-upload-shim.js" <<'ZZEOF'
// Lets the app's XHR PUT uploads go straight to Vercel Blob (token travels in the URL fragment).
(function () {
  var open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send, setH = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__vb = null; this.__ct = "";
    if (method === "PUT" && typeof url === "string" && url.indexOf("https://vercel.com/api/blob/") === 0 && url.indexOf("#vbtoken=") > 0) {
      var i = url.indexOf("#"); this.__vb = url.slice(i + 9); url = url.slice(0, i);
    }
    return open.apply(this, [method, url].concat([].slice.call(arguments, 2)));
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    if (this.__vb !== null && String(k).toLowerCase() === "content-type") { this.__ct = v; return; }
    return setH.call(this, k, v);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if (this.__vb) {
      var t = this.__vb, store = t.split("_")[3] || "";
      setH.call(this, "authorization", "Bearer " + t);
      setH.call(this, "x-api-version", "13");
      setH.call(this, "x-vercel-blob-access", "private");
      if (this.__ct) setH.call(this, "x-content-type", this.__ct);
      if (store) setH.call(this, "x-vercel-blob-store-id", store);
      setH.call(this, "x-api-blob-request-id", store + ":" + Date.now() + ":" + Math.random().toString(16).slice(2));
      setH.call(this, "x-api-blob-request-attempt", "0");
    }
    return send.call(this, body);
  };
})();
ZZEOF
sed -i 's#<head>#<head><script src="/blob-upload-shim.js"></script>#' "$OUT/static/index.html"
grep -c blob-upload-shim "$OUT/static/index.html"
node "$HERE/bundle-api.mjs" "$PWD" "$OUT/functions/api.func/index.mjs"
echo '{"runtime":"nodejs22.x","handler":"index.mjs","launcherType":"Nodejs","shouldAddHelpers":false,"maxDuration":30}' > "$OUT/functions/api.func/.vc-config.json"
cat > "$OUT/config.json" <<ZZCFG
{"version":3,"routes":[{"src":"/(.*)","headers":{"X-Content-Type-Options":"nosniff","X-Frame-Options":"SAMEORIGIN","Referrer-Policy":"strict-origin-when-cross-origin","Permissions-Policy":"camera=(), geolocation=(), payment=(), microphone=(self)","Cross-Origin-Opener-Policy":"same-origin-allow-popups","Content-Security-Policy-Report-Only":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://*.clerk.accounts.dev https://vercel.com https://*.blob.vercel-storage.com; frame-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'"},"continue":true},{"src":"/api(/.*)?","dest":"/api","headers":{"X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}},{"handle":"filesystem"},{"src":"/(.*)","dest":"/index.html"}]}
ZZCFG
cd "$HERE"
find .vercel/output -maxdepth 3 | head -20
