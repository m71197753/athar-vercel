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

function keyToBytes(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalized);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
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

export async function enablePush(cityId: string): Promise<PushStatus> {
  if (!pushSupported()) return "unsupported";
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return permission === "denied" ? "denied" : "off";
    const keyResponse = await fetch(`${basePath}/api/push/key`);
    if (!keyResponse.ok) return "error";
    const { key } = (await keyResponse.json()) as { key?: string };
    if (!key) return "error";
    const registration = await registerAppWorker();
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing ?? await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(key),
    });
    const saved = await fetch(`${basePath}/api/push/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ subscription: subscription.toJSON(), cityId }),
    });
    return saved.ok ? "on" : "error";
  } catch {
    return "error";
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
export async function sendTestPush(): Promise<{ sent: boolean; reason: string }> {
  try {
    const response = await fetch(`${basePath}/api/push/test`, { method: "POST", credentials: "include" });
    const body = (await response.json().catch(() => ({}))) as { sent?: boolean; reason?: string };
    return { sent: !!body.sent, reason: body.reason ?? (response.ok ? "ok" : "failed") };
  } catch {
    return { sent: false, reason: "failed" };
  }
}
