// Resize and compress picked images before upload (profile photo, evidence, submissions,
// ads, section media, academy library), and guard empty picks. Fails the build if any anchor is missing,
// so the previous deployment stays live.
import fs from "node:fs";
import path from "node:path";

const root = process.argv[2] || ".";
const edit = (file, from, to) => {
  const p = path.join(root, file);
  const s = fs.readFileSync(p, "utf8");
  if (s.split(from).length !== 2) throw new Error(`image-patch: anchor not unique/missing in ${file}: ${from.slice(0, 60)}`);
  fs.writeFileSync(p, s.replace(from, () => to));
};

// Shared helper: cap the longest side, re-encode, skip empty files.
const HELPER_TS = Buffer.from(
  "LyoqCiAqIFJlc2l6ZSBhbmQgY29tcHJlc3MgYSBwaWNrZWQgaW1hZ2UgYmVmb3JlIGl0IGlzIHVwbG9hZGVkLgogKiBMb25nZXN0IHNpZGUgaXMgY2FwcGVkLCBwaG90b3MgYXJlIHJlLWVuY29kZWQsIGFuZCBlbXB0eSBvciB1bnJlYWRhYmxlIGZpbGVzCiAqIHRocm93IGEgcmVhZGFibGUgQXJhYmljIGVycm9yIGluc3RlYWQgb2YgYmVpbmcgc2VudCB0byBzdG9yYWdlLgogKi8KZXhwb3J0IGNvbnN0IElNQUdFX01BWF9TSURFID0gMTYwMDsKZXhwb3J0IGNvbnN0IElNQUdFX01BWF9CWVRFUyA9IDkwMCAqIDEwMjQ7CmNvbnN0IFBBU1NUSFJPVUdIX1RZUEVTID0gbmV3IFNldChbImltYWdlL2dpZiIsICJpbWFnZS9zdmcreG1sIl0pOwoKdHlwZSBEZWNvZGVkSW1hZ2UgPSB7IHNvdXJjZTogQ2FudmFzSW1hZ2VTb3VyY2U7IHdpZHRoOiBudW1iZXI7IGhlaWdodDogbnVtYmVyOyByZWxlYXNlOiAoKSA9PiB2b2lkIH07CgpmdW5jdGlvbiBvdXRwdXROYW1lKG5hbWU6IHN0cmluZywgZXh0ZW5zaW9uOiBzdHJpbmcpOiBzdHJpbmcgewogIGNvbnN0IGJhc2UgPSBuYW1lLnJlcGxhY2UoL1wuW14uL1xcXSskLywgIiIpIHx8ICJpbWFnZSI7CiAgcmV0dXJuIGJhc2UgKyBleHRlbnNpb247Cn0KCmZ1bmN0aW9uIGhhc1RyYW5zcGFyZW5jeShwaXhlbHM6IFVpbnQ4Q2xhbXBlZEFycmF5KTogYm9vbGVhbiB7CiAgZm9yIChsZXQgaW5kZXggPSAzOyBpbmRleCA8IHBpeGVscy5sZW5ndGg7IGluZGV4ICs9IDQgKiAzNykgewogICAgaWYgKHBpeGVsc1tpbmRleF0gPCAyNTApIHJldHVybiB0cnVlOwogIH0KICByZXR1cm4gZmFsc2U7Cn0KCmZ1bmN0aW9uIHRvQmxvYihjYW52YXM6IEhUTUxDYW52YXNFbGVtZW50LCB0eXBlOiBzdHJpbmcsIHF1YWxpdHk6IG51bWJlcik6IFByb21pc2U8QmxvYiB8IG51bGw+IHsKICByZXR1cm4gbmV3IFByb21pc2UocmVzb2x2ZSA9PiBjYW52YXMudG9CbG9iKHJlc29sdmUsIHR5cGUsIHF1YWxpdHkpKTsKfQoKYXN5bmMgZnVuY3Rpb24gZGVjb2RlSW1hZ2UoZmlsZTogRmlsZSk6IFByb21pc2U8RGVjb2RlZEltYWdlPiB7CiAgaWYgKHR5cGVvZiBjcmVhdGVJbWFnZUJpdG1hcCA9PT0gImZ1bmN0aW9uIikgewogICAgdHJ5IHsKICAgICAgY29uc3QgYml0bWFwID0gYXdhaXQgY3JlYXRlSW1hZ2VCaXRtYXAoZmlsZSwgeyBpbWFnZU9yaWVudGF0aW9uOiAiZnJvbS1pbWFnZSIgfSBhcyBJbWFnZUJpdG1hcE9wdGlvbnMpOwogICAgICByZXR1cm4geyBzb3VyY2U6IGJpdG1hcCwgd2lkdGg6IGJpdG1hcC53aWR0aCwgaGVpZ2h0OiBiaXRtYXAuaGVpZ2h0LCByZWxlYXNlOiAoKSA9PiBiaXRtYXAuY2xvc2UoKSB9OwogICAgfSBjYXRjaCB7CiAgICAgIC8vIE9sZGVyIGJyb3dzZXJzIG9yIHVuc3VwcG9ydGVkIGNvZGVjczogZmFsbCBiYWNrIHRvIGFuIDxpbWc+IGRlY29kZS4KICAgIH0KICB9CiAgY29uc3QgdXJsID0gVVJMLmNyZWF0ZU9iamVjdFVSTChmaWxlKTsKICB0cnkgewogICAgY29uc3QgaW1hZ2UgPSBhd2FpdCBuZXcgUHJvbWlzZTxIVE1MSW1hZ2VFbGVtZW50PigocmVzb2x2ZSwgcmVqZWN0KSA9PiB7CiAgICAgIGNvbnN0IGVsZW1lbnQgPSBuZXcgSW1hZ2UoKTsKICAgICAgZWxlbWVudC5vbmxvYWQgPSAoKSA9PiByZXNvbHZlKGVsZW1lbnQpOwogICAgICBlbGVtZW50Lm9uZXJyb3IgPSAoKSA9PiByZWplY3QobmV3IEVycm9yKCLYqti52LDZkdixINmC2LHYp9ih2Kkg2KfZhNi12YjYsdipLiDYrNix2ZHYqCDYtdmI2LHYqSBKUEcg2KPZiCBQTkcuIikpOwogICAgICBlbGVtZW50LnNyYyA9IHVybDsKICAgIH0pOwogICAgcmV0dXJuIHsgc291cmNlOiBpbWFnZSwgd2lkdGg6IGltYWdlLm5hdHVyYWxXaWR0aCwgaGVpZ2h0OiBpbWFnZS5uYXR1cmFsSGVpZ2h0LCByZWxlYXNlOiAoKSA9PiBVUkwucmV2b2tlT2JqZWN0VVJMKHVybCkgfTsKICB9IGNhdGNoIChlcnJvcikgewogICAgVVJMLnJldm9rZU9iamVjdFVSTCh1cmwpOwogICAgdGhyb3cgZXJyb3I7CiAgfQp9CgpleHBvcnQgYXN5bmMgZnVuY3Rpb24gY29tcHJlc3NJbWFnZUZpbGUoZmlsZTogRmlsZSwgb3B0aW9uczogeyBtYXhTaWRlPzogbnVtYmVyOyBtYXhCeXRlcz86IG51bWJlciB9ID0ge30pOiBQcm9taXNlPEZpbGU+IHsKICBpZiAoIWZpbGUpIHRocm93IG5ldyBFcnJvcigi2YTZhSDZitiq2YUg2KfYrtiq2YrYp9ixINmF2YTZgS4iKTsKICBpZiAoIU51bWJlci5pc1NhZmVJbnRlZ2VyKGZpbGUuc2l6ZSkgfHwgZmlsZS5zaXplIDwgMSkgdGhyb3cgbmV3IEVycm9yKCLYp9mE2YXZhNmBINin2YTYsNmKINin2K7Yqtix2KrZhyDZgdin2LHYui4g2KfYrtiq2LEg2LXZiNix2Kkg2KPYrtix2YkuIik7CiAgY29uc3QgdHlwZSA9IChmaWxlLnR5cGUgfHwgIiIpLnRvTG93ZXJDYXNlKCk7CiAgaWYgKCF0eXBlLnN0YXJ0c1dpdGgoImltYWdlLyIpIHx8IFBBU1NUSFJPVUdIX1RZUEVTLmhhcyh0eXBlKSkgcmV0dXJuIGZpbGU7CiAgY29uc3QgbWF4U2lkZSA9IG9wdGlvbnMubWF4U2lkZSA/PyBJTUFHRV9NQVhfU0lERTsKICBjb25zdCBtYXhCeXRlcyA9IG9wdGlvbnMubWF4Qnl0ZXMgPz8gSU1BR0VfTUFYX0JZVEVTOwogIGNvbnN0IGRlY29kZWQgPSBhd2FpdCBkZWNvZGVJbWFnZShmaWxlKTsKICB0cnkgewogICAgY29uc3Qgd2lkdGggPSBkZWNvZGVkLndpZHRoOwogICAgY29uc3QgaGVpZ2h0ID0gZGVjb2RlZC5oZWlnaHQ7CiAgICBpZiAoIXdpZHRoIHx8ICFoZWlnaHQpIHRocm93IG5ldyBFcnJvcigi2KrYudiw2ZHYsSDZgtix2KfYodipINij2KjYudin2K8g2KfZhNi12YjYsdipLiDYrNix2ZHYqCDYtdmI2LHYqSDYo9iu2LHZiS4iKTsKICAgIGNvbnN0IHNjYWxlID0gTWF0aC5taW4oMSwgbWF4U2lkZSAvIE1hdGgubWF4KHdpZHRoLCBoZWlnaHQpKTsKICAgIGlmIChzY2FsZSA9PT0gMSAmJiBmaWxlLnNpemUgPD0gbWF4Qnl0ZXMpIHJldHVybiBmaWxlOwogICAgY29uc3QgdGFyZ2V0V2lkdGggPSBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHdpZHRoICogc2NhbGUpKTsKICAgIGNvbnN0IHRhcmdldEhlaWdodCA9IE1hdGgubWF4KDEsIE1hdGgucm91bmQoaGVpZ2h0ICogc2NhbGUpKTsKICAgIGNvbnN0IGNhbnZhcyA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoImNhbnZhcyIpOwogICAgY2FudmFzLndpZHRoID0gdGFyZ2V0V2lkdGg7CiAgICBjYW52YXMuaGVpZ2h0ID0gdGFyZ2V0SGVpZ2h0OwogICAgY29uc3QgY29udGV4dCA9IGNhbnZhcy5nZXRDb250ZXh0KCIyZCIpOwogICAgaWYgKCFjb250ZXh0KSB0aHJvdyBuZXcgRXJyb3IoItiq2LnYsNmR2LEg2KrYrNmH2YrYsiDYp9mE2LXZiNix2Kkg2YHZiiDZh9iw2Kcg2KfZhNmF2KrYtdmB2K0uIik7CiAgICBjb250ZXh0LmZpbGxTdHlsZSA9ICIjZmZmZmZmIjsKICAgIGNvbnRleHQuZmlsbFJlY3QoMCwgMCwgdGFyZ2V0V2lkdGgsIHRhcmdldEhlaWdodCk7CiAgICBjb250ZXh0LmRyYXdJbWFnZShkZWNvZGVkLnNvdXJjZSwgMCwgMCwgdGFyZ2V0V2lkdGgsIHRhcmdldEhlaWdodCk7CiAgICBsZXQgdHJhbnNwYXJlbnQgPSBmYWxzZTsKICAgIGlmICh0eXBlID09PSAiaW1hZ2UvcG5nIiB8fCB0eXBlID09PSAiaW1hZ2Uvd2VicCIpIHsKICAgICAgdHJ5IHsKICAgICAgICB0cmFuc3BhcmVudCA9IGhhc1RyYW5zcGFyZW5jeShjb250ZXh0LmdldEltYWdlRGF0YSgwLCAwLCB0YXJnZXRXaWR0aCwgdGFyZ2V0SGVpZ2h0KS5kYXRhKTsKICAgICAgfSBjYXRjaCB7CiAgICAgICAgdHJhbnNwYXJlbnQgPSBmYWxzZTsKICAgICAgfQogICAgfQogICAgY29uc3Qgb3V0cHV0VHlwZSA9IHRyYW5zcGFyZW50ID8gImltYWdlL3BuZyIgOiAiaW1hZ2UvanBlZyI7CiAgICBjb25zdCBleHRlbnNpb24gPSB0cmFuc3BhcmVudCA/ICIucG5nIiA6ICIuanBnIjsKICAgIGxldCBxdWFsaXR5ID0gMC44NTsKICAgIGxldCBibG9iID0gYXdhaXQgdG9CbG9iKGNhbnZhcywgb3V0cHV0VHlwZSwgcXVhbGl0eSk7CiAgICB3aGlsZSAoYmxvYiAmJiAhdHJhbnNwYXJlbnQgJiYgYmxvYi5zaXplID4gbWF4Qnl0ZXMgJiYgcXVhbGl0eSA+IDAuNDUpIHsKICAgICAgcXVhbGl0eSA9IE1hdGgucm91bmQoKHF1YWxpdHkgLSAwLjEpICogMTAwKSAvIDEwMDsKICAgICAgYmxvYiA9IGF3YWl0IHRvQmxvYihjYW52YXMsIG91dHB1dFR5cGUsIHF1YWxpdHkpOwogICAgfQogICAgaWYgKCFibG9iIHx8IGJsb2Iuc2l6ZSA8IDEpIHRocm93IG5ldyBFcnJvcigi2KrYudiw2ZHYsSDYtti62Lcg2KfZhNi12YjYsdipLiDYrNix2ZHYqCDYtdmI2LHYqSDYo9iu2LHZiS4iKTsKICAgIGlmIChibG9iLnNpemUgPj0gZmlsZS5zaXplICYmIHNjYWxlID09PSAxKSByZXR1cm4gZmlsZTsKICAgIHJldHVybiBuZXcgRmlsZShbYmxvYl0sIG91dHB1dE5hbWUoZmlsZS5uYW1lLCBleHRlbnNpb24pLCB7IHR5cGU6IG91dHB1dFR5cGUsIGxhc3RNb2RpZmllZDogZmlsZS5sYXN0TW9kaWZpZWQgfSk7CiAgfSBmaW5hbGx5IHsKICAgIGRlY29kZWQucmVsZWFzZSgpOwogIH0KfQo=",
  "base64",
).toString("utf8");
fs.writeFileSync(path.join(root, "artifacts/athar-students/src/lib/image-compress.ts"), HELPER_TS);

const app = "artifacts/athar-students/src/App.tsx";
const submissions = "artifacts/athar-students/src/sections/StudentModuleSubmissions.tsx";
const adEditor = "artifacts/athar-students/src/ads/AdEditor.tsx";
const sectionEditor = "artifacts/athar-students/src/admin/SectionContentBlockEditor.tsx";

// 1. Achievement evidence: compress images before the signed-URL upload, and guard empty picks.
edit(app, "import { prepareRoadmapPush, pushSupported } from './lib/roadmap-push';",
  "import { compressImageFile } from './lib/image-compress';\nimport { prepareRoadmapPush, pushSupported } from './lib/roadmap-push';");
edit(app, "    for (const file of queuedFiles) {\n      const mime = achievementFileMime(file);",
  "    for (const queued of queuedFiles) {\n      let file = queued;\n      try {\n        file = await compressImageFile(queued);\n      } catch (prepareError) {\n        setError(prepareError instanceof Error && prepareError.message ? prepareError.message : 'تعذّر تجهيز الملف. اختر ملفًا آخر.');\n        continue;\n      }\n      const mime = achievementFileMime(file);");
edit(app, "        setQueuedFiles(current => current.filter(item => item !== file));",
  "        setQueuedFiles(current => current.filter(item => item !== queued));");
// Profile photo: refuse an empty pick before decoding it.
edit(app, "    if (!file || !user) return;",
  "    if (!file) return;\n    if (!user) return;\n    if (!Number.isSafeInteger(file.size) || file.size < 1) {\n      setMsg('الصورة المختارة فارغة. جرّب صورة أخرى.');\n      return;\n    }");

// 2. Module submissions: same treatment.
edit(submissions, "import \"./student-module-submissions.css\";",
  "import { compressImageFile } from \"../lib/image-compress\";\nimport \"./student-module-submissions.css\";");
edit(submissions, "      for (const [index, file] of files.entries()) {\n        setActiveUpload({ name: file.name, index: index + 1, total: files.length });\n        const mime = getSupportedMime(file);",
  "      for (const [index, queued] of files.entries()) {\n        setActiveUpload({ name: queued.name, index: index + 1, total: files.length });\n        const file = await compressImageFile(queued);\n        const mime = getSupportedMime(file);");

// 3. Ad creative uploads (admin): compress images, keep video as is.
edit(adEditor, "import { uploadFile } from '../lib/upload-file';",
  "import { compressImageFile } from '../lib/image-compress';\nimport { uploadFile } from '../lib/upload-file';");
edit(adEditor, "    if (!Number.isSafeInteger(file.size) || file.size < 1) return setUpload({ state: 'err', text: 'اختر ملفًا غير فارغ بحجم صالح.' });\n    setUpload({ state: 'busy', text: 'جارٍ تجهيز الرفع…' });\n    try {\n      const slot = await requestUpload.mutateAsync({ data: { mime: file.type as AdAssetInputMime, size: file.size } });\n      setUpload({ state: 'busy', text: 'جارٍ رفع الملف…' });\n      setUploadPercent(0);\n      await uploadFile(slot.uploadUrl, file, file.type, setUploadPercent);",
  "    if (!Number.isSafeInteger(file.size) || file.size < 1) return setUpload({ state: 'err', text: 'اختر ملفًا غير فارغ بحجم صالح.' });\n    setUpload({ state: 'busy', text: 'جارٍ تجهيز الرفع…' });\n    try {\n      const prepared = isVideo ? file : await compressImageFile(file);\n      if (!allowed.includes(prepared.type)) return setUpload({ state: 'err', text: isVideo ? 'الفيديو يجب أن يكون MP4 أو WebM.' : 'الصورة يجب أن تكون JPG أو PNG أو WebP أو GIF.' });\n      setUploadName(prepared.name);\n      const slot = await requestUpload.mutateAsync({ data: { mime: prepared.type as AdAssetInputMime, size: prepared.size } });\n      setUpload({ state: 'busy', text: 'جارٍ رفع الملف…' });\n      setUploadPercent(0);\n      await uploadFile(slot.uploadUrl, prepared, prepared.type, setUploadPercent);");

// 4. Section content media (admin): compress images in the batch before tickets are requested.
edit(sectionEditor, "import { uploadFile, UploadSessionExpiredError } from \"../lib/upload-file\";",
  "import { compressImageFile } from \"../lib/image-compress\";\nimport { uploadFile, UploadSessionExpiredError } from \"../lib/upload-file\";");
edit(sectionEditor, "    const selectedFiles = files.map(file => {",
  "    let preparedFiles: File[];\n    try {\n      preparedFiles = [];\n      for (const file of files) preparedFiles.push(await compressImageFile(file));\n    } catch (prepareError) {\n      setUploadError(prepareError instanceof Error && prepareError.message ? prepareError.message : \"تعذّر تجهيز الملف المختار.\");\n      return;\n    }\n    files = preparedFiles;\n    const selectedFiles = files.map(file => {");

console.log("image compression patch applied");

// 5. Academy library (student files): images are allowed there too.
const academyFiles = "artifacts/athar-students/src/academy/StudentPages.tsx";
edit(academyFiles, "import { uploadFile } from '../lib/upload-file';",
  "import { compressImageFile } from '../lib/image-compress';\nimport { uploadFile } from '../lib/upload-file';");
edit(academyFiles, "      for (const [index, file] of files.entries()) {\n        const mime = studentFileMime(file.name);",
  "      for (const [index, queued] of files.entries()) {\n        let file = queued;\n        try {\n          file = await compressImageFile(queued);\n        } catch (prepareError) {\n          failures.push(queued.name + ' (' + (prepareError instanceof Error && prepareError.message ? prepareError.message : 'تعذّر تجهيز الملف') + ')');\n          continue;\n        }\n        const mime = studentFileMime(file.name);");
