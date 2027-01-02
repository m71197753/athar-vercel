import { registerAppWorker } from "../lib/app-service-worker";

/*
 * تسجيل إشعارات الموبايل (Web Push) من المتصفح:
 * اشتراك المتصفح بيتبعت للسيرفر ويتخزن في حساب المستخدم، والسيرفر بيبعت
 * التذكيرات المستحقة من /api/push/tick. مفيش أي خدمة مدفوعة.
 */

export type PushStatus = "on" | "off" | "unsupported" | "denied" | "error";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** أي خطوة بتاخد وقت أكتر من المسموح بترجع خطأ بدل ما تسيب الزرار بيلف. */
function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(label)), ms)),
  ]);
}

export type EnableResult = { status: PushStatus; detail?: string };

function keyToBytes(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalized);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

/** المفتاح العام الحالي من السيرفر، أو null لو مش متاح. */
async function serverKey(): Promise<Uint8Array | null> {
  const response = await withTimeout(fetch(`${basePath}/api/push/key`), 12_000, "key").catch(() => null);
  if (!response || !response.ok) return null;
  const { key } = (await response.json()) as { key?: string };
  return key ? keyToBytes(key) : null;
}

/** هل الاشتراك ده اتعمل بنفس المفتاح اللي السيرفر بيبعت بيه دلوقتي؟ */
function madeWithKey(subscription: PushSubscription, wanted: Uint8Array) {
  const used = subscription.options?.applicationServerKey
    ? new Uint8Array(subscription.options.applicationServerKey as ArrayBuffer) : null;
  return !!used && used.length === wanted.length && used.every((byte, index) => byte === wanted[index]);
}

async function saveSubscription(subscription: PushSubscription, cityId: string) {
  const saved = await withTimeout(fetch(`${basePath}/api/push/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ subscription: subscription.toJSON(), cityId }),
  }), 15_000, "save").catch(() => null);
  return !!saved && saved.ok;
}

/**
 * إصلاح ذاتي عند فتح الصفحة، من غير ما المستخدم يدوس حاجة:
 * - الاشتراك موجود على المتصفح بس مش محفوظ على السيرفر → بنحفظه.
 * - الاشتراك اتعمل بمفتاح قديم بعد ما مفاتيح السيرفر اتغيرت → بنعيد الاشتراك بالمفتاح الحالي.
 */
export async function resyncPush(cityId: string): Promise<PushStatus | null> {
  if (!pushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration(`${basePath}/`);
    if (!registration) return null;
    const existing = await registration.pushManager.getSubscription();
    if (!existing) return null;
    const wanted = await serverKey();
    if (!wanted) return null;
    if (!madeWithKey(existing, wanted)) {
      await existing.unsubscribe().catch(() => undefined);
      const fresh = await withTimeout(registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: wanted,
      }), 25_000, "subscribe").catch(() => null);
      if (!fresh) return null;
      return (await saveSubscription(fresh, cityId)) ? "on" : null;
    }
    const status = await fetchServerPushStatus();
    if (status && !status.subscribed) {
      return (await saveSubscription(existing, cityId)) ? "on" : null;
    }
    return "on";
  } catch {
    return null;
  }
}

export async function currentPushStatus(): Promise<PushStatus> {
  if (!pushSupported()) return "unsupported";
  try {
    const registration = await navigator.serviceWorker.getRegistration(`${basePath}/`);
    const subscription = await registration?.pushManager.getSubscription();
    return subscription ? "on" : "off";
  } catch {
    return "off";
  }
}

export async function enablePush(cityId: string): Promise<EnableResult> {
  if (!pushSupported()) return { status: "unsupported", detail: "المتصفح ده مش بيدعم إشعارات الموبايل." };
  try {
    // ١) إذن المتصفح — لو نافذة السماح اتقفلت من غير رد، الوعد ده ممكن يفضل معلّق للأبد.
    const permission = await withTimeout(Notification.requestPermission(), 20_000, "permission").catch(error => {
      throw new Error(error instanceof Error && error.message === "permission" ? "permission-waiting" : "permission");
    });
    if (permission !== "granted") {
      return permission === "denied"
        ? { status: "denied", detail: "المتصفح رافض الإشعارات للموقع ده. فعّلها من إعدادات الموقع (القفل جنب العنوان ← الإشعارات ← السماح) وجرب تاني." }
        : { status: "off", detail: "لسه مفيش إذن — دوس «السماح» في النافذة اللي بتظهر من المتصفح." };
    }

    // ٢) المفتاح العام
    const keyResponse = await withTimeout(fetch(`${basePath}/api/push/key`), 12_000, "key").catch(() => null);
    if (!keyResponse || !keyResponse.ok) return { status: "error", detail: "مقدرتش أجيب مفتاح الإشعارات من السيرفر. جرّب تاني." };
    const { key } = (await keyResponse.json()) as { key?: string };
    if (!key) return { status: "error", detail: "السيرفر رجّع مفتاح فاضي — الإشعارات مش متظبطة عليه." };

    // ٣) خدمة العمل
    const registration = await withTimeout(registerAppWorker(), 25_000, "worker").catch(() => null);
    if (!registration) return { status: "error", detail: "خدمة الإشعارات مش اشتغلت. اعمل ريفريش للصفحة وجرب تاني." };

    // ٤) الاشتراك
    const wanted = keyToBytes(key);
    let existing = await registration.pushManager.getSubscription();
    if (existing) {
      if (!madeWithKey(existing, wanted)) {
        await existing.unsubscribe().catch(() => undefined);
        existing = null;
      }
    }
    const subscription = existing ?? await withTimeout(registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: wanted,
    }), 25_000, "subscribe").catch(() => null);
    if (!subscription) return { status: "error", detail: "المتصفح مش عايز يسجّل اشتراك إشعارات. اقفل النافذة اللي ظهرت (أو نافذة السماح) واعمل ريفريش وجرب تاني." };

    // ٥) رفع الاشتراك للسيرفر
    if (!(await saveSubscription(subscription, cityId))) {
      return { status: "error", detail: "الاشتراك اتكوّن بس ماقدرتش أحفظه في حسابك. جرّب تاني." };
    }
    return { status: "on" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "permission-waiting") {
      return { status: "off", detail: "المتصفح مستني ردك على نافذة السماح — دوس «السماح» (أو اقفل النافذة وأعد المحاولة)." };
    }
    return { status: "error", detail: "حصلت مشكلة وانا بفعّل الإشعارات. جرّب تاني بعد ريفريش." };
  }
}

export async function disablePush(): Promise<PushStatus> {
  if (!pushSupported()) return "unsupported";
  try {
    const registration = await navigator.serviceWorker.getRegistration(`${basePath}/`);
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe().catch(() => undefined);
    await fetch(`${basePath}/api/push/unsubscribe`, { method: "POST", credentials: "include" }).catch(() => undefined);
    return "off";
  } catch {
    return "error";
  }
}

/** تنبيه تجريبي للمستخدم نفسه عشان يتأكد إن الإشعارات بتوصله. */
export async function sendTestPush(): Promise<{ sent: boolean; reason: string; status?: number; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`${basePath}/api/push/test`, { method: "POST", credentials: "include", signal: controller.signal });
    const body = (await response.json().catch(() => ({}))) as { sent?: boolean; reason?: string; status?: number; error?: string };
    return { sent: !!body.sent, reason: body.reason ?? (response.ok ? "ok" : "failed"), status: body.status, error: body.error };
  } catch {
    return { sent: false, reason: "timeout" };
  } finally {
    clearTimeout(timer);
  }
}

export type ServerPushStatus = {
  subscribed: boolean;
  endpointHost: string | null;
  consentAt: string | null;
  cityId: string | null;
  sentKeys?: number;
  lastSentAt?: string | null;
  vapidConfigured?: boolean;
};

/** حالة الاشتراك على السيرفر — بتظهر للمستخدم عشان يعرف المشكلة فين بالظبط. */
export async function fetchServerPushStatus(): Promise<ServerPushStatus | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const response = await fetch(`${basePath}/api/push/status`, { credentials: "include", signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return null;
    return (await response.json()) as ServerPushStatus;
  } catch {
    return null;
  }
}
