/*
 * إشعارات أثَر — الحساب والتخزين، من غير أي جدول جديد.
 * كل حاجة محفوظة في حساب المستخدم (Clerk unsafeMetadata) تحت المفتاح notify.
 */

export type Reminder = {
  id: string;
  text: string;
  at: string; // "YYYY-MM-DDTHH:MM" بالتوقيت المحلي
  repeat: "once" | "daily" | "weekly";
  doneAt?: string;
  /** تذكير صلاة: الوقت بيتحدد كل يوم من مواعيد المدينة بدل وقت ثابت. */
  preset?: "prayer";
  prayer?: "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha";
};

export type PrayerCity = { id: string; name: string; lat: number; lng: number };

export const PRAYER_CITIES: PrayerCity[] = [
  { id: "manzala", name: "المنزلة (الدقهلية)", lat: 31.146535, lng: 31.9172218 },
  { id: "damietta", name: "دمياط", lat: 31.4165, lng: 31.8133 },
  { id: "mansoura", name: "المنصورة", lat: 31.0409, lng: 31.3785 },
  { id: "cairo", name: "القاهرة", lat: 30.0444, lng: 31.2357 },
  { id: "alexandria", name: "الإسكندرية", lat: 31.2001, lng: 29.9187 },
  { id: "tanta", name: "طنطا", lat: 30.7865, lng: 31.0004 },
  { id: "zagazig", name: "الزقازيق", lat: 30.5877, lng: 31.5020 },
  { id: "assiut", name: "أسيوط", lat: 27.1809, lng: 31.1837 },
  { id: "aswan", name: "أسوان", lat: 24.0889, lng: 32.8998 },
];

export type StoredNotify = {
  v: 1;
  seen?: Record<string, string>;
  reminders?: Reminder[];
  prayers?: { on: boolean; cityId: string };
  /** تذكير مهام اليوم: افتراضي ٨ الصبح، وقابل للتغيير أو القفل. */
  dailyPlan?: { on: boolean; at: string };
  browser?: { on: boolean };
};

export type NoticeTone = "late" | "today" | "info" | "ok";
export type NoticeKind = "plan" | "review" | "announcement" | "reminder";

export type Notice = {
  id: string;
  kind: NoticeKind;
  tone: NoticeTone;
  title: string;
  body?: string;
  href?: string;
  at?: string;
  priority: number;
};

export const emptyNotify = (): StoredNotify => ({ v: 1 });

export function readNotify(meta: unknown): StoredNotify {
  const raw = meta && typeof meta === "object" ? (meta as Record<string, unknown>).notify : null;
  if (!raw || typeof raw !== "object") return emptyNotify();
  const value = raw as Partial<StoredNotify>;
  if (value.v !== 1) return emptyNotify();
  const reminders = Array.isArray(value.reminders)
    ? value.reminders.filter(item => !!item && typeof item.id === "string" && typeof item.text === "string" && typeof item.at === "string")
    : [];
  return {
    v: 1,
    seen: value.seen && typeof value.seen === "object" ? value.seen : {},
    reminders: reminders.map(item => ({
      id: item.id,
      text: item.text,
      at: item.at,
      repeat: item.repeat === "daily" ? "daily" : item.repeat === "weekly" ? "weekly" : "once",
      doneAt: typeof item.doneAt === "string" ? item.doneAt : undefined,
      preset: item.preset === "prayer" ? "prayer" as const : undefined,
      prayer: typeof item.prayer === "string" ? item.prayer as Reminder["prayer"] : undefined,
    })),
    prayers: value.prayers && typeof value.prayers === "object"
      ? { on: !!value.prayers.on, cityId: typeof value.prayers.cityId === "string" ? value.prayers.cityId : "manzala" }
      : undefined,
    dailyPlan: value.dailyPlan && typeof value.dailyPlan === "object"
      ? { on: value.dailyPlan.on !== false, at: /^\d{2}:\d{2}$/.test(String(value.dailyPlan.at)) ? String(value.dailyPlan.at) : "08:00" }
      : undefined,
    browser: value.browser && typeof value.browser === "object" ? { on: !!value.browser.on } : undefined,
  };
}

export function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function localNowInput(now = new Date()) {
  return `${localToday(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function arDigits(value: number | string) {
  return String(value).replace(/\d/g, digit => "٠١٢٣٤٥٦٧٨٩"[Number(digit)] ?? digit);
}

export function formatDay(value: string | undefined) {
  if (!value) return "";
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("ar-EG", { day: "numeric", month: "long" });
}

export function formatClock(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
}

export function daysBetween(due: string, today: string) {
  const a = Date.parse(`${due.slice(0, 10)}T00:00:00`);
  const b = Date.parse(`${today}T00:00:00`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
  return Math.round((a - b) / 86_400_000);
}

export type PlanStepRef = { id: string; text: string; due?: string; done: boolean; area: string };

export type NotifyInput = {
  steps: PlanStepRef[];
  reviews: { id: string; title: string; status: string; note?: string | null; at?: string | null; module?: string }[];
  announcements: { id: string; title: string; description?: string | null; at?: string | null }[];
  reminders: Reminder[];
  prayerTimes?: PrayerTimes | null;
  prayerCityName?: string;
  /** مهام النهاردة من الخطة — بتغذّي إشعار «مهام النهاردة». */
  todayTasks?: { id: string; text: string; done: boolean }[];
  dailyPlanAt?: string;
  now: Date;
};

export function buildNotices(input: NotifyInput): Notice[] {
  const today = localToday(input.now);
  const notices: Notice[] = [];

  // ١) خطة السنة: خطوات فات تاريخها أو مستحقة النهاردة أو الأسبوع ده.
  let weekCount = 0;
  for (const step of input.steps) {
    if (step.done || !step.due) continue;
    const remaining = daysBetween(step.due, today);
    if (remaining < 0) {
      notices.push({
        id: `plan:late:${step.id}:${step.due.slice(0, 10)}`,
        kind: "plan",
        tone: "late",
        title: `خطوة فات تاريخها: ${step.text}`,
        body: `كانت مستهدفة ${formatDay(step.due)} · مجال ${step.area}`,
        href: `/task/step/${encodeURIComponent(step.id)}`,
        at: `${step.due.slice(0, 10)}T00:00:00`,
        priority: 0,
      });
      continue;
    }
    if (remaining === 0) {
      notices.push({
        id: `plan:today:${step.id}:${today}`,
        kind: "plan",
        tone: "today",
        title: `مستحقة النهاردة: ${step.text}`,
        body: `مجال ${step.area}`,
        href: `/task/step/${encodeURIComponent(step.id)}`,
        at: input.now.toISOString(),
        priority: 1,
      });
      continue;
    }
    if (remaining <= 7) weekCount += 1;
  }
  if (weekCount > 0) {
    notices.push({
      id: `plan:week:${today}`,
      kind: "plan",
      tone: "info",
      title: `${arDigits(weekCount)} ${weekCount === 1 ? "خطوة" : "خطوات"} مستحقة الأسبوع ده`,
      body: "افتح خطتك السنوية تشوفها وتعلّم اللي خلص.",
      href: "/plan",
      at: input.now.toISOString(),
      priority: 2,
    });
  }

  // ٢) مراجعة تسليمات المستخدم (قبول أو طلب تعديل).
  for (const review of input.reviews) {
    if (!review.at) continue;
    const approved = review.status === "approved";
    notices.push({
      id: `review:${review.id}:${review.status}:${review.at}`,
      kind: "review",
      tone: approved ? "ok" : "today",
      title: approved ? `اتقبل تسليمك: ${review.title}` : `تسليمك محتاج تعديل: ${review.title}`,
      body: review.note?.trim() || (approved ? "شكرًا، التسليم اتقبل من فريق أثر." : "افتح الوحدة تشوف ملاحظات فريق أثر."),
      href: "/dashboard",
      at: review.at,
      priority: approved ? 3 : 1,
    });
  }

  // ٣) رسائل وإعلانات الإدارة.
  for (const item of input.announcements) {
    notices.push({
      id: `announcement:${item.id}`,
      kind: "announcement",
      tone: "info",
      title: item.title,
      body: item.description?.trim() || undefined,
      href: "/dashboard",
      at: item.at ?? undefined,
      priority: 2,
    });
  }

  // ٤) تذكيرات المستخدم (مرة / كل يوم / كل أسبوع) وتذكيرات الصلوات.
  for (const reminder of input.reminders) {
    if (reminder.doneAt) continue;
    if (reminder.preset === "prayer" && reminder.prayer) {
      const time = input.prayerTimes?.[reminder.prayer];
      if (!time) continue;
      const [hours, minutes] = time.split(":").map(Number);
      if (!Number.isFinite(hours) || !Number.isFinite(minutes)) continue;
      const at = new Date(input.now);
      at.setHours(hours, minutes, 0, 0);
      if (at.getTime() > input.now.getTime()) continue;
      const label = PRAYER_LABELS.find(entry => entry.key === reminder.prayer)?.label ?? "الصلاة";
      notices.push({
        id: `prayer:${reminder.prayer}:${today}`,
        kind: "reminder",
        tone: "today",
        title: `صلاة ${label} — ${time}`,
        body: input.prayerCityName ? `مواعيد ${input.prayerCityName} النهاردة` : undefined,
        href: "/notifications",
        at: at.toISOString(),
        priority: 1,
      });
      continue;
    }
    if (reminder.repeat === "weekly") {
      const stored = new Date(reminder.at);
      if (Number.isNaN(stored.getTime())) continue;
      const at = new Date(input.now);
      at.setHours(stored.getHours(), stored.getMinutes(), 0, 0);
      if (stored.getDay() !== input.now.getDay() || at.getTime() > input.now.getTime()) continue;
      notices.push({
        id: `reminder:${reminder.id}:${today}`,
        kind: "reminder",
        tone: "today",
        title: `تذكير: ${reminder.text}`,
        body: `كل يوم ${WEEKDAYS[stored.getDay()]} الساعة ${pad(stored.getHours())}:${pad(stored.getMinutes())}`,
        href: "/notifications",
        at: at.toISOString(),
        priority: 1,
      });
      continue;
    }
    const due = new Date(reminder.at);
    if (Number.isNaN(due.getTime())) continue;
    if (reminder.repeat === "daily") {
      const [hours, minutes] = reminder.at.slice(11, 16).split(":").map(Number);
      const todayAt = new Date(input.now);
      todayAt.setHours(hours, minutes, 0, 0);
      if (todayAt.getTime() > input.now.getTime()) continue;
      notices.push({
        id: `reminder:${reminder.id}:${today}`,
        kind: "reminder",
        tone: "today",
        title: `تذكير: ${reminder.text}`,
        body: `كل يوم الساعة ${formatClock(todayAt.toISOString())}`,
        href: "/notifications",
        at: todayAt.toISOString(),
        priority: 1,
      });
      continue;
    }
    if (due.getTime() > input.now.getTime()) continue;
    notices.push({
      id: `reminder:${reminder.id}:${reminder.at}`,
      kind: "reminder",
      tone: "today",
      title: `تذكير: ${reminder.text}`,
      body: `${formatDay(reminder.at)} · ${formatClock(due.toISOString())}`,
      href: "/notifications",
      at: due.toISOString(),
      priority: 1,
    });
  }

  // مهام النهاردة: إشعار واحد بس في اليوم، وبس لو فيه مهام لسه مفتوحة.
  const openTasks = (input.todayTasks ?? []).filter(task => !task.done);
  const dailyAt = input.dailyPlanAt ?? "08:00";
  const nowMinutes = input.now.getHours() * 60 + input.now.getMinutes();
  const atMinutes = Number(dailyAt.slice(0, 2)) * 60 + Number(dailyAt.slice(3, 5));
  if (openTasks.length > 0 && nowMinutes >= atMinutes) {
    notices.push({
      id: `tasks:${today}`,
      kind: "plan",
      tone: "today",
      title: `مهام النهاردة: ${openTasks.length}`,
      body: openTasks.slice(0, 2).map(task => task.text).join(" · "),
      href: "/notifications",
      at: input.now.toISOString(),
      priority: 1,
    });
  }

  return notices.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return (b.at ?? "").localeCompare(a.at ?? "");
  });
}

export function unreadOf(notices: Notice[], seen: Record<string, string> | undefined) {
  return notices.filter(notice => !seen?.[notice.id]);
}

/* ------------------------------------------------------------------ */
/* مواعيد الصلاة — من واجهة AlAdhan المجانية (طريقة الهيئة المصرية)     */
/* ------------------------------------------------------------------ */

export type PrayerTimes = { fajr: string; sunrise: string; dhuhr: string; asr: string; maghrib: string; isha: string };

export const PRAYER_LABELS: { key: keyof PrayerTimes; label: string }[] = [
  { key: "fajr", label: "الفجر" },
  { key: "sunrise", label: "الشروق" },
  { key: "dhuhr", label: "الظهر" },
  { key: "asr", label: "العصر" },
  { key: "maghrib", label: "المغرب" },
  { key: "isha", label: "العشاء" },
];

function cacheKey(cityId: string, day: string) {
  return `athar-prayers-${cityId}-${day}`;
}

function readCache(cityId: string, day: string): PrayerTimes | null {
  try {
    const raw = localStorage.getItem(cacheKey(cityId, day));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PrayerTimes;
    return parsed && parsed.fajr && parsed.maghrib ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(cityId: string, day: string, times: PrayerTimes) {
  try {
    localStorage.setItem(cacheKey(cityId, day), JSON.stringify(times));
  } catch {
    /* التخزين المحلي مش متاح — نكمل من غير كاش */
  }
}

/**
 * مواعيد الصلاة ليوم معيّن. بتُجلب من واجهة AlAdhan (مجانية، بدون مفتاح) بطريقة
 * الهيئة المصرية العامة للمساحة، وبتتخزن محليًا لليوم كله. لو الجلب فشل بنرجّع null
 * بدل ما نعرض وقت تقديري غلط.
 */
export async function fetchPrayerTimes(city: PrayerCity, day: string, signal?: AbortSignal): Promise<PrayerTimes | null> {
  const cached = readCache(city.id, day);
  if (cached) return cached;
  const [year, month, date] = day.split("-");
  const url = `https://api.aladhan.com/v1/timings/${date}-${month}-${year}?latitude=${city.lat}&longitude=${city.lng}&method=5&school=0`;
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: { timings?: Record<string, string> } };
    const timings = payload.data?.timings;
    if (!timings?.Fajr || !timings?.Maghrib) return null;
    const times: PrayerTimes = {
      fajr: timings.Fajr.slice(0, 5),
      sunrise: (timings.Sunrise ?? "").slice(0, 5),
      dhuhr: timings.Dhuhr.slice(0, 5),
      asr: timings.Asr.slice(0, 5),
      maghrib: timings.Maghrib.slice(0, 5),
      isha: (timings.Isha ?? "").slice(0, 5),
    };
    writeCache(city.id, day, times);
    return times;
  } catch {
    return null;
  }
}

export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** تذكيرات الصلوات الخمس كتذكيرات يومية بوقت بيتحدد كل يوم من مواعيد المدينة. */
export function prayerReminders(): Reminder[] {
  return PRAYER_LABELS.filter(entry => entry.key !== "sunrise").map((entry, index) => ({
    id: `prayer-${entry.key}`,
    text: `صلاة ${entry.label}`,
    at: `2027-01-01T00:00`,
    repeat: "daily" as const,
    preset: "prayer" as const,
    prayer: entry.key,
  }));
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
