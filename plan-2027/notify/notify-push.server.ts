// إشعارات الموبايل (Web Push) لتذكيرات أثَر: مواعيد الصلاة، تذكيرات المستخدم،
// ومهام اليوم من خطته السنوية. الاشتراك بيتخزن في privateMetadata بتاع المستخدم
// (من غير جدول جديد)، والإرسال بيتم من نقطة /api/push/tick اللي بيتنده عليها من
// أي مشغّل مجاني (cron خارجي أو GitHub Actions أو Vercel Cron).
import webpush from "web-push";
import { clerkClient } from "@clerk/express";
import { pushKeys, validPushEndpoint } from "./roadmap-push";
import { tasksOfDay, type TaskStates } from "./daily-tasks";
import { logger } from "./logger";

export type PushSubscriptionRecord = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  origin?: string;
};

export type PushMeta = {
  subscription?: PushSubscriptionRecord;
  sent?: Record<string, string>;
  cityId?: string;
  consentAt?: string;
};

type City = { id: string; name: string; lat: number; lng: number };

export const PUSH_CITIES: City[] = [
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

const CAIRO_TZ = "Africa/Cairo";
// الشبكة بتتنادى كل ٥ دقايق: النافذة ٢٠ دقيقة كفاية لمرة واحدة، وأي حاجة أقدم من كده
// (السيرفر كان واقف) بتتخطّى بدل ما تتبعت بأثر رجعي.
const WINDOW_MINUTES = 20;
const PRAYERS: { key: string; label: string }[] = [
  { key: "fajr", label: "الفجر" },
  { key: "dhuhr", label: "الظهر" },
  { key: "asr", label: "العصر" },
  { key: "maghrib", label: "المغرب" },
  { key: "isha", label: "العشاء" },
];

/** التاريخ والوقت الحاليين بتوقيت القاهرة بصيغة YYYY-MM-DD و HH:MM. */
export function cairoNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CAIRO_TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(now);
  const pick = (type: string) => parts.find(part => part.type === type)?.value ?? "00";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return { day: `${pick("year")}-${pick("month")}-${pick("day")}`, clock: `${hour}:${pick("minute")}`, minutes: Number(hour) * 60 + Number(pick("minute")) };
}

export function minutesOf(clock: string) {
  const [hours, minutes] = clock.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return Number.NaN;
  return hours * 60 + minutes;
}

const prayerCache = new Map<string, { fajr: string; dhuhr: string; asr: string; maghrib: string; isha: string }>();

export async function prayerTimesFor(city: City, day: string) {
  const key = `${city.id}:${day}`;
  const cached = prayerCache.get(key);
  if (cached) return cached;
  const [year, month, date] = day.split("-");
  try {
    const response = await fetch(`https://api.aladhan.com/v1/timings/${date}-${month}-${year}?latitude=${city.lat}&longitude=${city.lng}&method=5&school=0`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: { timings?: Record<string, string> } };
    const timings = payload.data?.timings;
    if (!timings?.Fajr || !timings?.Isha) return null;
    const value = {
      fajr: timings.Fajr.slice(0, 5), dhuhr: timings.Dhuhr.slice(0, 5), asr: timings.Asr.slice(0, 5),
      maghrib: timings.Maghrib.slice(0, 5), isha: timings.Isha.slice(0, 5),
    };
    if (prayerCache.size > 200) prayerCache.clear();
    prayerCache.set(key, value);
    return value;
  } catch {
    return null;
  }
}

type PlanStep = { id: string; text: string; due?: string; done: boolean };

export function planStepsOf(plan: unknown): PlanStep[] {
  const value = plan as { templateId?: string; steps?: Record<string, { done?: boolean; due?: string }>; extra?: { id: string; text: string; due?: string; areaId: string }[] } | undefined;
  if (!value || typeof value !== "object") return [];
  const state = value.steps ?? {};
  const steps: PlanStep[] = [];
  // خطوات القالب بتتقري من نص الخطة نفسه لو محفوظ، وإلا بنكتفي بالخطوات المضافة.
  for (const [id, item] of Object.entries(state)) {
    if (!item || typeof item !== "object") continue;
    if (!item.due) continue;
    steps.push({ id, text: "", due: item.due, done: !!item.done });
  }
  for (const extra of value.extra ?? []) {
    if (!extra || typeof extra.text !== "string") continue;
    const item = state[extra.id];
    steps.push({ id: extra.id, text: extra.text, due: item?.due ?? extra.due, done: !!item?.done });
  }
  return steps;
}

type DuePush = { key: string; title: string; body: string; url: string; tag: string };

/** الإشعارات المستحقة دلوقتي لمستخدم واحد، من غير أي إرسال. */
export function duePushes(input: {
  now: Date;
  sent: Record<string, string>;
  reminders: { id: string; text: string; at: string; repeat?: string; preset?: string; prayer?: string; doneAt?: string }[];
  planSteps: PlanStep[];
  /** مهام النهاردة من الخطة السنوية (١–٣ مهام). */
  todayTasks?: { id: string; text: string; done: boolean }[];
  /** وقت تذكير مهام اليوم — افتراضي ٨ الصبح. */
  dailyPlanAt?: string;
  times: { fajr: string; dhuhr: string; asr: string; maghrib: string; isha: string } | null;
  cityName: string;
}): DuePush[] {
  const { day, clock, minutes } = cairoNow(input.now);
  const out: DuePush[] = [];
  const windowMinutes = WINDOW_MINUTES;
  const fresh = (key: string) => !input.sent[key];
  // مستحق في النافذة: الوقت عدّى، بس مش أكتر من النافذة (يعني مش إرسال بأثر رجعي).
  const inWindow = (at: number) => minutes >= at && minutes - at <= windowMinutes;

  if (input.times) {
    for (const prayer of PRAYERS) {
      const time = input.times[prayer.key as keyof typeof input.times];
      const at = minutesOf(time);
      if (!Number.isFinite(at)) continue;
      if (!inWindow(at)) continue;
      const key = `prayer:${prayer.key}:${day}`;
      if (!fresh(key)) continue;
      out.push({ key, title: `صلاة ${prayer.label} — ${time}`, body: `مواعيد ${input.cityName} النهاردة.`, url: "/notifications", tag: `prayer-${prayer.key}` });
    }
  }

  for (const reminder of input.reminders) {
    if (reminder.doneAt || reminder.preset === "prayer") continue;
    const stored = new Date(reminder.at);
    if (Number.isNaN(stored.getTime())) continue;
    const storedClock = reminder.at.slice(11, 16);
    const at = minutesOf(storedClock);
    if (!Number.isFinite(at)) continue;
    if (!inWindow(at)) continue;
    if (reminder.repeat === "weekly" && stored.getDay() !== new Date(`${day}T12:00:00`).getDay()) continue;
    if (reminder.repeat === "once" && reminder.at.slice(0, 10) !== day) continue;
    const key = `reminder:${reminder.id}:${day}`;
    if (!fresh(key)) continue;
    out.push({ key, title: `تذكير: ${reminder.text}`, body: `الساعة ${storedClock}`, url: "/notifications", tag: `reminder-${reminder.id}` });
  }

  // مهام النهاردة: تذكير واحد بس في اليوم، وبس لو فيه مهام لسه مفتوحة.
  const openTasks = (input.todayTasks ?? []).filter(task => !task.done);
  const planKey = `tasks:${day}`;
  const dailyAt = minutesOf(input.dailyPlanAt ?? "08:00");
  if (openTasks.length > 0 && Number.isFinite(dailyAt) && minutes >= dailyAt && minutes - dailyAt <= 45 && fresh(planKey)) {
    out.push({
      key: planKey,
      title: `مهام النهاردة: ${openTasks.length}`,
      body: openTasks.map(task => task.text).join(" · ").slice(0, 180),
      url: "/notifications",
      tag: "tasks-today",
    });
  }

  void clock;
  return out;
}

export function readPushMeta(privateMetadata: unknown): PushMeta {
  const raw = privateMetadata && typeof privateMetadata === "object" ? (privateMetadata as Record<string, unknown>).push : null;
  if (!raw || typeof raw !== "object") return {};
  const value = raw as PushMeta;
  return {
    subscription: value.subscription && typeof value.subscription === "object" ? value.subscription : undefined,
    sent: value.sent && typeof value.sent === "object" ? value.sent : {},
    cityId: typeof value.cityId === "string" ? value.cityId : undefined,
    consentAt: typeof value.consentAt === "string" ? value.consentAt : undefined,
  };
}

function pruneSent(sent: Record<string, string>) {
  const entries = Object.entries(sent);
  if (entries.length <= 120) return sent;
  entries.sort((a, b) => (b[1] ?? "").localeCompare(a[1] ?? ""));
  return Object.fromEntries(entries.slice(0, 120));
}

export async function subscribeUser(userId: string, subscription: unknown, cityId: string | undefined) {
  if (!subscription || typeof subscription !== "object") throw new Error("invalid subscription");
  const candidate = subscription as PushSubscriptionRecord;
  if (typeof candidate.endpoint !== "string" || !validPushEndpoint(candidate.endpoint)) throw new Error("invalid endpoint");
  if (!candidate.keys || typeof candidate.keys.p256dh !== "string" || typeof candidate.keys.auth !== "string") throw new Error("invalid keys");
  const user = await clerkClient.users.getUser(userId);
  const existing = user.privateMetadata as Record<string, unknown>;
  const push = readPushMeta(existing);
  const city = PUSH_CITIES.find(item => item.id === cityId) ?? PUSH_CITIES[0];
  await clerkClient.users.updateUserMetadata(userId, {
    privateMetadata: {
      ...existing,
      push: {
        subscription: { endpoint: candidate.endpoint, keys: candidate.keys, origin: candidate.origin },
        sent: push.sent ?? {},
        cityId: city.id,
        consentAt: new Date().toISOString(),
      },
    },
  });
  return { cityId: city.id };
}

/** حالة الاشتراك على السيرفر — للتشخيص من غير ما نكشف الاشتراك نفسه. */
export async function pushStatusOf(userId: string) {
  const user = await clerkClient.users.getUser(userId);
  const push = readPushMeta(user.privateMetadata);
  let endpointHost: string | null = null;
  try { endpointHost = push.subscription ? new URL(push.subscription.endpoint).host : null; } catch { endpointHost = null; }
  return {
    subscribed: !!push.subscription,
    endpointHost,
    consentAt: push.consentAt ?? null,
    cityId: push.cityId ?? null,
    sentKeys: Object.keys(push.sent ?? {}).length,
    lastSentAt: Object.values(push.sent ?? {}).sort().pop() ?? null,
    vapidConfigured: (() => { try { pushKeys(); return true; } catch { return false; } })(),
  };
}

/** تنبيه تجريبي للمستخدم نفسه — للتأكد إن الإشعارات بتوصله فعلاً على جهازه. */
export async function sendTestPush(userId: string) {
  const user = await clerkClient.users.getUser(userId);
  const push = readPushMeta(user.privateMetadata);
  if (!push.subscription) return { sent: false, reason: "no-subscription" as const };
  const keys = pushKeys();
  try {
    await webpush.sendNotification(push.subscription as webpush.PushSubscription, JSON.stringify({
      title: "تجربة من أثَر",
      body: "لو وصلك التنبيه ده، إشعاراتك شغالة تمام.",
      url: "/notifications",
      tag: "test-push",
    }), {
      vapidDetails: { ...keys, subject: push.subscription.origin ?? "https://athar-edu.vercel.app" },
      TTL: 600,
      timeout: 8000,
    });
    return { sent: true, reason: "ok" as const };
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    const body = typeof (error as { body?: unknown }).body === "string" ? String((error as { body?: string }).body) : "";
    if (status === 404 || status === 410) {
      await unsubscribeUser(userId).catch(() => undefined);
      return { sent: false, reason: "expired" as const, status, error: body.slice(0, 200) || "subscription gone" };
    }
    logger.warn({ userId, status }, "Test push failed");
    return {
      sent: false,
      reason: status === 401 || status === 403 ? "keys" as const : "failed" as const,
      status,
      error: (body || (error instanceof Error ? error.message : "")).slice(0, 200),
    };
  }
}

export async function unsubscribeUser(userId: string) {
  const user = await clerkClient.users.getUser(userId);
  const existing = user.privateMetadata as Record<string, unknown>;
  // Clerk بيدمج الـmetadata بدل ما يستبدلها، فحذف المفتاح من الكائن مش بيمسحه.
  // لازم نكتب null صريح عشان readPushMeta يرجّع فاضي والاشتراك يتشال فعلاً.
  await clerkClient.users.updateUserMetadata(userId, { privateMetadata: { ...existing, push: null } });
}

/**
 * دورة إرسال واحدة: بتمشي على المستخدمين اللي فعّلوا الإشعارات وتبعت اللي مستحق.
 * آمنة لو اتنادت كذا مرة — كل إشعار بيتبعت مرة واحدة في اليوم بفضل سجل sent.
 */
export async function deliverDuePushes(now = new Date(), limit = 40) {
  const keys = pushKeys();
  let sent = 0;
  let users = 0;
  let offset = 0;
  while (users < limit) {
    const page = await clerkClient.users.getUserList({ limit: 100, offset });
    const rows = page.data ?? [];
    if (rows.length === 0) break;
    for (const user of rows) {
      if (users >= limit) break;
      const push = readPushMeta(user.privateMetadata);
      if (!push.subscription) continue;
      users += 1;
      const unsafe = (user.unsafeMetadata ?? {}) as Record<string, unknown>;
      const notify = (unsafe.notify ?? {}) as { reminders?: unknown[]; prayers?: { on?: boolean; cityId?: string }; dailyPlan?: { on?: boolean; at?: string } };
      const plan = (unsafe.annualPlan ?? {}) as { templateId?: string; year?: number; taskStates?: TaskStates };
      const todayTasks = plan.templateId
        ? tasksOfDay(plan.templateId, plan.year ?? 2027, cairoNow(now).day, plan.taskStates).map(task => ({ id: task.id, text: task.text, done: task.done }))
        : [];
      const city = PUSH_CITIES.find(item => item.id === (push.cityId ?? notify.prayers?.cityId)) ?? PUSH_CITIES[0];
      const times = notify.prayers?.on === false ? null : await prayerTimesFor(city, cairoNow(now).day);
      const due = duePushes({
        now,
        sent: push.sent ?? {},
        reminders: Array.isArray(notify.reminders) ? (notify.reminders as Parameters<typeof duePushes>[0]["reminders"]) : [],
        planSteps: planStepsOf(unsafe.annualPlan),
        todayTasks,
        dailyPlanAt: notify.dailyPlan?.on === false ? undefined : notify.dailyPlan?.at ?? "08:00",
        times,
        cityName: city.name,
      });
      if (due.length === 0) continue;
      const nextSent = { ...(push.sent ?? {}) };
      for (const item of due) {
        try {
          await webpush.sendNotification(push.subscription as webpush.PushSubscription, JSON.stringify({
            title: item.title, body: item.body, url: item.url, tag: item.tag,
          }), { vapidDetails: { ...keys, subject: push.subscription?.origin ?? "https://athar-edu.vercel.app" }, TTL: 3600, timeout: 8000 });
          nextSent[item.key] = new Date().toISOString();
          sent += 1;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            logger.info({ userId: user.id }, "Push subscription expired; removing");
            await unsubscribeUser(user.id).catch(() => undefined);
            break;
          }
          logger.warn({ userId: user.id, status }, "Push delivery failed");
        }
      }
      await clerkClient.users.updateUserMetadata(user.id, {
        privateMetadata: { ...(user.privateMetadata as Record<string, unknown>), push: { ...push, sent: pruneSent(nextSent) } },
      }).catch(() => undefined);
    }
    if (rows.length < 100) break;
    offset += 100;
  }
  return { users, sent };
}
