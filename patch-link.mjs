// Visible project-link field on the achievement form + bare-domain links in achievement text show as chips.
import fs from "node:fs";
import path from "node:path";
const root = process.argv[2] || ".";
const F = path.join(root, "artifacts/athar-students/src/App.tsx");
let s = fs.readFileSync(F, "utf8");
const once = (from, to) => {
  if (s.split(from).length !== 2) throw new Error("patch-link: anchor not unique/missing: " + from.slice(0, 60));
  s = s.replace(from, () => to);
};
once("  const create = useCreateAchievement();\n  const update = useUpdateAchievement();",
  "  const create = useCreateAchievement();\n  const addLink = useCreateAchievementAttachment();\n  const [linkInput, setLinkInput] = useState('');\n  const [linkError, setLinkError] = useState('');\n  const update = useUpdateAchievement();");
once("    const done = (achievement: Achievement) => {\n      cache.invalidateQueries({ queryKey: getListAchievementsQueryKey() });\n      cache.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });\n      onSaved(achievement, !initial); onClose();\n    };",
  "    const finish = (achievement: Achievement) => {\n      cache.invalidateQueries({ queryKey: getListAchievementsQueryKey() });\n      cache.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });\n      cache.invalidateQueries({ queryKey: getListAchievementAttachmentsQueryKey(achievement.id) });\n      onSaved(achievement, !initial); onClose();\n    };\n    const rawLink = linkInput.trim();\n    const done = (achievement: Achievement) => {\n      if (!rawLink) { finish(achievement); return; }\n      const href = /^https?:\\/\\//i.test(rawLink) ? rawLink : 'https://' + rawLink.replace(/^\\/+/, '');\n      let host = href; try { host = new URL(href).hostname.replace(/^www\\./, ''); } catch { /* keep raw */ }\n      addLink.mutateAsync({ id: achievement.id, data: { kind: 'link', title: host, url: href } as AchievementAttachmentInput })\n        .then(() => finish(achievement))\n        .catch(() => { setLinkError('تم حفظ الإنجاز لكن تعذّر حفظ الرابط. تأكد من صحته وأعد المحاولة من زر التعديل.'); cache.invalidateQueries({ queryKey: getListAchievementsQueryKey() }); });\n    };");
once("      <label className=\"field\">المهارات التي استخدمتها",
  "      <label className=\"field field-wide\"><span>رابط المشروع أو العمل (اختياري)</span><span className=\"field-hint\">مثال: https://example.com، يظهر كزر ظاهر أسفل الإنجاز.</span><input type=\"text\" inputMode=\"url\" dir=\"ltr\" maxLength={2048} value={linkInput} onChange={e => { setLinkInput(e.target.value); setLinkError(''); }} placeholder=\"https://example.com\" data-testid=\"input-achievement-link\"/>{linkError && <span role=\"alert\" style={{ color: '#b42318', fontSize: 13 }}>{linkError}</span>}</label>\n      <label className=\"field\">المهارات التي استخدمتها");
once("  const textLinks = Array.from(new Set(([item.result, item.summary, item.action, item.context].filter(Boolean).join(' ').match(/https?:\\/\\/[^\\s،؛,)]+/g) || [])))\n    .filter(href => !links.some(link => link.href === href)).slice(0, 3);",
  "  const textLinks = Array.from(new Set(([item.result, item.summary, item.action, item.context, item.challenge, item.serviceOffer, item.resumeBullet, item.interviewStory].filter(Boolean).join(' ').match(/(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)+(?:vercel\\.app|netlify\\.app|github\\.io|com|net|org|io|app|dev|me|co|eg)\\b[^\\s،؛,)]*/gi) || []).map(h => /^https?:\\/\\//i.test(h) ? h : 'https://' + h)))\n    .filter(href => !links.some(link => link.href.replace(/\\/$/, '') === href.replace(/\\/$/, ''))).slice(0, 3);");
fs.writeFileSync(F, s);
