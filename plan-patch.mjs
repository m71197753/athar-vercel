// قسمان جديدان في أثَر:
//  ١) «خطتي السنوية» — خطة سنة بمجالات وخطوات، تحقق وتواريخ وملاحظات، ونِسب تقدّم.
//  ٢) «الإشعارات» — جرس بعدد غير المقروء + صفحة إشعارات + تذكيرات + مواعيد الصلاة.
// الملفات بتتنسخ جوّه شجرة المصدر، وApp.tsx بيتعدّل بنقط ارتكاز — وأي نقطة مش موجودة
// بوقف البناء، فالنسخة الشغالة على الموقع بتفضل زي ما هي.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || ".";

const srcDir = path.join(root, "artifacts/athar-students/src");
if (!fs.existsSync(srcDir)) throw new Error(`plan-patch: source tree not found at ${srcDir}`);

const copy = (folder, files, target) => {
  const dir = path.join(srcDir, target);
  fs.mkdirSync(dir, { recursive: true });
  for (const file of files) fs.copyFileSync(path.join(here, folder, file), path.join(dir, file));
};

copy("plan-2027", ["AnnualPlanPage.tsx", "annual-plan.css", "plan-template-2027.ts", "plan-model.ts", "PrayerTracker.tsx", "prayer-model.ts", "daily-tasks.ts", "CoursePaths.tsx", "courses.ts", "TaskPage.tsx"], "plan");
copy("plan-2027/notify", ["NotificationsPage.tsx", "notifications.ts", "notifications.css", "push-client.ts"], "notify");

// سيرفر إشعارات الموبايل: مكتبة الإرسال + مسار /api/push/*
const serverLib = path.join(root, "artifacts/api-server/src/lib");
const serverRoutes = path.join(root, "artifacts/api-server/src/routes");
fs.mkdirSync(serverLib, { recursive: true });
fs.mkdirSync(serverRoutes, { recursive: true });
fs.copyFileSync(path.join(here, "plan-2027/notify/notify-push.server.ts"), path.join(serverLib, "notify-push.ts"));
// مهام اليوم محتاجة نفس ملفات الخطة في السيرفر كمان (السيرفر بيبعت تذكير ٨ الصبح).
for (const file of ["plan-model.ts", "plan-template-2027.ts", "daily-tasks.ts"]) {
  fs.copyFileSync(path.join(here, "plan-2027", file), path.join(serverLib, file));
}
fs.copyFileSync(path.join(here, "plan-2027/notify/notify-push.route.ts"), path.join(serverRoutes, "notify-push.ts"));

// حارس: أي اسم من push-client بيتستخدم في الصفحة لازم يكون مستورد فعلاً.
// (نشر 39a3362 و7458b61 طلّعوا صفحة الإشعارات مكسورة بـReferenceError لأن الاستيراد ناقص،
// والبناء مش بيعمل typecheck فمحدش لقطها.)
const pushClientNames = ["currentPushStatus", "disablePush", "enablePush", "pushSupported", "sendTestPush", "fetchServerPushStatus"];
const pagePath = path.join(here, "plan-2027/notify/NotificationsPage.tsx");
const pageSource = fs.readFileSync(pagePath, "utf8");
const importMatch = /import\s*\{([\s\S]*?)\}\s*from\s*"\.\/push-client"/.exec(pageSource);
if (!importMatch) throw new Error("plan-patch: NotificationsPage does not import ./push-client");
const imported = importMatch[1];
const body = pageSource.replace(importMatch[0], "");
for (const name of pushClientNames) {
  const used = new RegExp(`\\b${name}\\b`).test(body);
  if (used && !new RegExp(`\\b${name}\\b`).test(imported)) {
    throw new Error(`plan-patch: NotificationsPage uses ${name} without importing it from ./push-client`);
  }
}

// خدمة العمل (sw.js) في public: كانت بتفتح النافذة بس لو الرابط ينتهي بـ/roadmap،
// فكانت إشعارات الصلوات والمهام بتتجاهل الضغط. بنسمح بأي صفحة جوّه أثَر.
const swPath = path.join(srcDir, "..", "public", "sw.js");
if (fs.existsSync(swPath)) {
  let sw = fs.readFileSync(swPath, "utf8");
  const before = "      !url.pathname.endsWith('/roadmap')) return;";
  if (sw.includes(before)) {
    sw = sw.replace(before, "      false) return;");
    fs.writeFileSync(swPath, sw);
    console.log("plan-patch: notification click opens any athar page");
  }
}

const appPath = path.join(srcDir, "App.tsx");
let app = fs.readFileSync(appPath, "utf8");

const edit = (from, to, label) => {
  const hits = app.split(from).length - 1;
  if (hits !== 1) throw new Error(`plan-patch: anchor "${label}" found ${hits} times (expected 1)`);
  app = app.replace(from, () => to);
};

// 1) تحميل الصفحات الجديدة عند الطلب.
edit(
  "const GraduatesPage = lazy(() => import('./graduates/GraduatesPage').then(module => ({ default: module.GraduatesPage })));",
  "const GraduatesPage = lazy(() => import('./graduates/GraduatesPage').then(module => ({ default: module.GraduatesPage })));\n"
  + "const AnnualPlanPage = lazy(() => import('./plan/AnnualPlanPage'));\n"
  + "const NotificationsPage = lazy(() => import('./notify/NotificationsPage'));\n"
  + "const NotificationBell = lazy(() => import('./notify/NotificationsPage').then(module => ({ default: module.NotificationBell })));\n"
  + "const TaskPage = lazy(() => import('./plan/TaskPage').then(module => ({ default: module.TaskPage })));",
  "lazy imports",
);

// 2) أيقونة القسم في القائمة.
edit(
  "  PanelRightClose, PanelRightOpen, UserRound,\n} from 'lucide-react';",
  "  PanelRightClose, PanelRightOpen, UserRound, CalendarCheck,\n} from 'lucide-react';",
  "lucide icon import",
);

// 3) رابط «خطتي السنوية» في القائمة الجانبية، بعد «المستندات والجداول».
edit(
  "    { href: '/office', label: 'المستندات والجداول', icon: NotebookPen },",
  "    { href: '/office', label: 'المستندات والجداول', icon: NotebookPen },\n    { href: '/plan', label: 'خطتي السنوية', icon: CalendarCheck },",
  "sidebar nav item",
);

// 4) عناوين الصفحات في شريط المسار.
edit(
  "    '/assistant': 'المساعد',",
  "    '/assistant': 'المساعد',\n    '/plan': 'خطتي السنوية',\n    '/task': 'المهمة',\n    '/notifications': 'إشعاراتي',",
  "route titles",
);

// 5) جرس الإشعارات في الهيدر (ظاهر على الموبايل كمان: .topbar-right بيتخفي تحت ٥٦٠px).
edit(
  '<ThemeToggle/><div className="topbar-right">',
  '<Suspense fallback={null}><NotificationBell/></Suspense><ThemeToggle/><div className="topbar-right">',
  "notification bell",
);

// 6) المسارات.
edit(
  '      <Route path="/roadmap"><Protected><RoadmapPage/></Protected></Route>',
  '      <Route path="/roadmap"><Protected><RoadmapPage/></Protected></Route>\n      <Route path="/plan"><Protected><AnnualPlanPage/></Protected></Route>\n      <Route path="/task/:kind/:id"><Protected><TaskPage/></Protected></Route>',
  "plan route",
);
edit(
  '      <Route path="/assistant"><Protected><AssistantPage/></Protected></Route>',
  '      <Route path="/assistant"><Protected><AssistantPage/></Protected></Route>\n      <Route path="/notifications"><Protected><NotificationsPage/></Protected></Route>',
  "notifications route",
);

fs.writeFileSync(appPath, app);

// مسارات الإشعارات على السيرفر
const routesIndexPath = path.join(root, "artifacts/api-server/src/routes/index.ts");
let routesIndex = fs.readFileSync(routesIndexPath, "utf8");
const editRoutes = (from, to, label) => {
  const hits = routesIndex.split(from).length - 1;
  if (hits !== 1) throw new Error(`plan-patch: server anchor "${label}" found ${hits} times (expected 1)`);
  routesIndex = routesIndex.replace(from, () => to);
};
editRoutes(
  'import moduleSubmissionsRouter from "./module-submissions";',
  'import moduleSubmissionsRouter from "./module-submissions";\nimport notifyPushRouter from "./notify-push";',
  "notify push import",
);
editRoutes(
  "router.use(moduleSubmissionsRouter);",
  "router.use(moduleSubmissionsRouter);\nrouter.use(notifyPushRouter);",
  "notify push mount",
);
fs.writeFileSync(routesIndexPath, routesIndex);

console.log("plan-patch: annual plan + notifications (web + push) applied");
