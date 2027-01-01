import { timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { requireAuth } from "../middlewares/requireAuth";
import { pushKeys } from "../lib/roadmap-push";
import { deliverDuePushes, pushStatusOf, sendTestPush, subscribeUser, unsubscribeUser } from "../lib/notify-push";

const router: IRouter = Router();

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
}

/** المفتاح العام اللي المتصفح بيسجّل بيه الاشتراك. */
router.get("/push/key", (_req, res) => {
  try {
    res.json({ key: pushKeys().publicKey });
  } catch {
    res.status(503).json({ error: "Push is not configured on this deployment" });
  }
});

router.post("/push/subscribe", requireAuth, async (req, res) => {
  noStore(res);
  const userId = res.locals.userId as string;
  const body = req.body as { subscription?: unknown; cityId?: string };
  try {
    const result = await subscribeUser(userId, body.subscription, body.cityId);
    res.json({ subscribed: true, cityId: result.cityId });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Could not save the subscription" });
  }
});

router.get("/push/status", requireAuth, async (_req, res) => {
  noStore(res);
  try {
    res.json(await pushStatusOf(res.locals.userId as string));
  } catch {
    res.status(500).json({ subscribed: false, error: "status-failed" });
  }
});

router.post("/push/test", requireAuth, async (_req, res) => {
  noStore(res);
  // أي تعليق في Clerk أو web-push ما يعلّقش الزرار في المتصفح — بنرد دايمًا.
  const guard = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 9_000));
  try {
    const result = await Promise.race([sendTestPush(res.locals.userId as string), guard]);
    // بنرجّع 200 دايمًا مع النتيجة جواها، عشان الفرونت يقرأ السبب مهما كان.
    res.json(result);
  } catch (error) {
    const timeout = error instanceof Error && error.message === "timeout";
    res.json({ sent: false, reason: timeout ? "timeout" : "failed", error: timeout ? "server did not answer in 9s" : "unexpected" });
  }
});

router.post("/push/unsubscribe", requireAuth, async (_req, res) => {
  noStore(res);
  try {
    await unsubscribeUser(res.locals.userId as string);
    res.json({ subscribed: false });
  } catch {
    res.status(400).json({ error: "Could not remove the subscription" });
  }
});

/**
 * نقطة التشغيل اللي بينادي عليها الـcron الخارجي كل ٥ دقايق.
 * محمية بـPUSH_TICK_SECRET في الهيدر (أو Authorization: Bearer).
 * لو المتغير مش متظبّط على السيرفر، النقطة مش بتشتغل خالص (503).
 */
function tickSecretOf(req: Request): string {
  const header = req.get("x-push-tick-secret");
  if (header) return header;
  const authorization = req.get("authorization") ?? "";
  return authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
}

function secretMatches(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

router.post("/push/tick", async (req, res) => {
  const expected = process.env.PUSH_TICK_SECRET;
  if (!expected || expected.length < 16) {
    res.status(503).json({ ok: false, error: "Push tick is not configured on this deployment" });
    return;
  }
  const provided = tickSecretOf(req);
  if (!provided || !secretMatches(provided, expected)) {
    res.status(401).json({ ok: false, error: "Unauthorized" });
    return;
  }
  try {
    const result = await deliverDuePushes();
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(500).json({ ok: false, error: error instanceof Error ? error.message : "tick failed" });
  }
});

export default router;
