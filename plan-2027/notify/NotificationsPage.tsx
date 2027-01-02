import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import { Link } from "wouter";
import { useQueries } from "@tanstack/react-query";
import {
  Bell, BellRing, CalendarDays, Check, ChevronLeft, CircleCheck, CircleDot, Clock3,
  LoaderCircle, Megaphone, Plus, Target, Trash2,
} from "lucide-react";
import {
  getGetPlatformContentQueryKey, getGetPlatformAccessQueryKey,
  getListModuleSubmissionsQueryOptions,
  useGetPlatformAccess, useGetPlatformContent,
} from "@workspace/api-client-react";
import { PLAN_META_KEY, buildAreas, localToday as planToday, readPlan } from "../plan/plan-model";
import { dayProgress, tasksOfDay, type TaskStates } from "../plan/daily-tasks";
import {
  currentPushStatus, disablePush, enablePush, fetchServerPushStatus, pushSupported, resyncPush, sendTestPush,
  type PushStatus, type ServerPushStatus,
} from "./push-client";
import {
  PRAYER_CITIES, PRAYER_LABELS, WEEKDAYS, arDigits, buildNotices, emptyNotify, fetchPrayerTimes,
  formatClock, formatDay, localNowInput, localToday, newId, prayerReminders, readNotify, unreadOf,
  type Notice, type PrayerCity, type PrayerTimes, type Reminder, type StoredNotify,
} from "./notifications";
import "./notifications.css";

/*
 * إشعارات أثَر: جرس بعدد غير المقروء + صفحة بكل الإشعارات.
 * الإشعارات بتتولّد من بيانات المستخدم نفسه (خطته السنوية وتذكيراتها) ومن حاجات
 * المنصة اللي عنده وصول ليها (إعلانات الإدارة، ومراجعة تسليماته)، وحالة «مقروء»
 * بتتحفظ في حسابه (Clerk unsafeMetadata) تحت المفتاح notify — من غير جداول جديدة.
 */

const NOTIFY_KEY = "notify";
const SEEN_LIMIT = 200;
// تذكيرات محمد بتتجهّز جاهزة في حسابه أول مرة (صلوات المنزلة).
const OWNER_EMAIL = "m71197753@gmail.com";

function pruneSeen(seen: Record<string, string>) {
  const entries = Object.entries(seen);
  if (entries.length <= SEEN_LIMIT) return seen;
  entries.sort((a, b) => (b[1] ?? "").localeCompare(a[1] ?? ""));
  return Object.fromEntries(entries.slice(0, SEEN_LIMIT));
}

function useNotifyStore() {
  const { isLoaded, user } = useUser();
  const [store, setStore] = useState<StoredNotify | null>(null);
  const [saving, setSaving] = useState(false);
  const userRef = useRef(user);
  const meta = user?.unsafeMetadata;

  useEffect(() => { userRef.current = user; }, [user]);
  // الجرس والصفحة بيقروا نفس المفتاح، فلازم الجرس يتابع أي تغيير في حساب المستخدم
  // (تذكير جديد مثلًا) بدل ما يفضل على الحالة اللي قُرأت أول مرة.
  useEffect(() => {
    if (!isLoaded) return;
    setStore(readNotify(meta));
  }, [isLoaded, meta]);

  const save = useCallback(async (next: StoredNotify) => {
    const current = userRef.current;
    if (!current) return;
    setStore(next);
    setSaving(true);
    try {
      await current.update({
        unsafeMetadata: { ...((current.unsafeMetadata ?? {}) as Record<string, unknown>), [NOTIFY_KEY]: next },
      });
    } catch {
      /* الحفظ هيفشل بهدوء؛ الشاشة بتفضل على الحالة المحلية والمستخدم يقدر يعيد */
    } finally {
      setSaving(false);
    }
  }, []);

  return { isLoaded, store, saving, save };
}

type ReviewItem = { id: string; title: string; status: string; note?: string | null; at?: string | null; module?: string };

function useNotifyDigest(includeReviews: boolean) {
  const { isLoaded, user } = useUser();
  const { store, save, saving } = useNotifyStore();
  const access = useGetPlatformAccess({ query: { queryKey: getGetPlatformAccessQueryKey(), staleTime: 60_000 } });
  const platform = useGetPlatformContent({ query: { queryKey: getGetPlatformContentQueryKey(), staleTime: 60_000 } });
  const modules = useMemo(() => (access.data?.enabledModules ?? []).slice(0, 3), [access.data?.enabledModules]);
  const submissionQueries = useQueries({
    queries: includeReviews
      ? modules.map(moduleKey => ({ ...getListModuleSubmissionsQueryOptions(moduleKey), staleTime: 120_000 }))
      : [],
  });

  const steps = useMemo(() => {
    if (!isLoaded) return [];
    const plan = readPlan(user?.unsafeMetadata);
    return buildAreas(plan).flatMap(area => area.steps.map(step => ({
      id: step.id, text: step.text, due: step.due, done: step.done, area: area.title,
    })));
  }, [isLoaded, user?.unsafeMetadata]);

  const reviews = useMemo<ReviewItem[]>(() => {
    const items: ReviewItem[] = [];
    for (const query of submissionQueries) {
      const data = query.data as { items?: { id: string; title: string; status: string; reviewNote?: string | null; reviewedAt?: string | null; moduleKey?: string }[] } | undefined;
      for (const item of data?.items ?? []) {
        if (item.status !== "approved" && item.status !== "rejected") continue;
        if (!item.reviewedAt) continue;
        items.push({ id: item.id, title: item.title, status: item.status, note: item.reviewNote, at: item.reviewedAt, module: item.moduleKey });
      }
    }
    return items;
  }, [submissionQueries]);

  const announcements = useMemo(() => {
    const items = (platform.data?.items ?? []).filter(item => item.kind === "announcement" && item.published);
    return items.map(item => ({
      id: item.id,
      title: item.title,
      description: item.description ?? null,
      at: (item as { createdAt?: string }).createdAt ?? null,
    }));
  }, [platform.data?.items]);

  const prayerOn = !!store?.prayers?.on;
  const prayerCity: PrayerCity = useMemo(
    () => PRAYER_CITIES.find(item => item.id === (store?.prayers?.cityId ?? "manzala")) ?? PRAYER_CITIES[0],
    [store?.prayers?.cityId],
  );
  const [prayerTimes, setPrayerTimes] = useState<PrayerTimes | null>(null);
  const [prayerState, setPrayerState] = useState<"idle" | "loading" | "error">("idle");
  const day = localToday();
  useEffect(() => {
    if (!prayerOn) { setPrayerTimes(null); setPrayerState("idle"); return; }
    const controller = new AbortController();
    setPrayerState("loading");
    fetchPrayerTimes(prayerCity, day, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setPrayerTimes(result);
      setPrayerState(result ? "idle" : "error");
    });
    return () => controller.abort();
  }, [prayerOn, prayerCity, day]);

  // محمد بيلاقي تذكيراته جاهزة من أول مرة: صلوات المنزلة الخمسة + مواعيدها.
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current || !store || !user) return;
    const email = user.primaryEmailAddress?.emailAddress?.toLowerCase();
    if (email !== OWNER_EMAIL) return;
    if ((store.reminders ?? []).some(item => item.preset === "prayer")) { seededRef.current = true; return; }
    seededRef.current = true;
    const kept = (store.reminders ?? []).filter(item => item.preset !== "prayer");
    void save({ ...store, prayers: { on: true, cityId: "manzala" }, reminders: [...kept, ...prayerReminders()] });
  }, [store, user, save]);

  const todayTasks = useMemo(() => {
    if (!isLoaded) return [];
    const plan = readPlan(user?.unsafeMetadata);
    return tasksOfDay(plan.templateId, plan.year, planToday(), plan.taskStates)
      .map(task => ({ id: task.id, text: task.text, done: task.done }));
  }, [isLoaded, user?.unsafeMetadata]);

  const notices = useMemo<Notice[]>(() => buildNotices({
    steps,
    reviews,
    announcements,
    reminders: store?.reminders ?? [],
    prayerTimes,
    prayerCityName: prayerCity.name,
    todayTasks,
    dailyPlanAt: store?.dailyPlan?.on === false ? "23:59" : store?.dailyPlan?.at ?? "08:00",
    now: new Date(),
  }), [steps, reviews, announcements, store?.reminders, prayerTimes, prayerCity.name, todayTasks, store?.dailyPlan]);

  const seen = store?.seen ?? {};
  const unread = useMemo(() => unreadOf(notices, seen), [notices, seen]);

  const markRead = useCallback((ids: string[]) => {
    if (!store || ids.length === 0) return;
    const stamp = new Date().toISOString();
    const next: StoredNotify = { ...store, seen: pruneSeen({ ...(store.seen ?? {}), ...Object.fromEntries(ids.map(id => [id, stamp])) }) };
    void save(next);
  }, [store, save]);

  return { isLoaded, store, save, saving, notices, unread, markRead, prayerTimes, prayerState, prayerCity };
}

function kindIcon(notice: Notice) {
  if (notice.kind === "plan") return Target;
  if (notice.kind === "review") return CircleCheck;
  if (notice.kind === "announcement") return Megaphone;
  return Clock3;
}

export function NotificationBell() {
  const { unread } = useNotifyDigest(false);
  const count = unread.length;
  return (
    <Link href="/notifications" className={`nt-bell ${count > 0 ? "has-unread" : ""}`} aria-label={count > 0 ? `الإشعارات، ${arDigits(count)} غير مقروء` : "الإشعارات"} title="الإشعارات" data-testid="link-notifications">
      <Bell size={18}/>
      {count > 0 && <span className="nt-bell-count" data-testid="badge-notifications-unread">{count > 9 ? "٩+" : arDigits(count)}</span>}
    </Link>
  );
}

function reminderTiming(reminder: Reminder) {
  if (reminder.preset === "prayer") return "كل يوم · وقت الصلاة";
  if (reminder.repeat === "daily") return `كل يوم ${reminder.at.slice(11, 16)}`;
  if (reminder.repeat === "weekly") {
    const stored = new Date(reminder.at);
    return Number.isNaN(stored.getTime()) ? `كل أسبوع ${reminder.at.slice(11, 16)}` : `كل يوم ${WEEKDAYS[stored.getDay()]} ${reminder.at.slice(11, 16)}`;
  }
  return `${formatDay(reminder.at)} · ${reminder.at.slice(11, 16)}`;
}

function RemindersCard({ store, save }: { store: StoredNotify | null; save: (next: StoredNotify) => Promise<void> }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(() => localNowInput());
  const [repeat, setRepeat] = useState<Reminder["repeat"]>("once");
  const reminders = store?.reminders ?? [];
  const upcoming = useMemo(() => {
    const now = Date.now();
    return [...reminders]
      .filter(item => !item.doneAt)
      .filter(item => item.preset === "prayer" || item.repeat !== "once" || Date.parse(item.at) >= now - 86_400_000)
      .sort((a, b) => reminderTiming(a).localeCompare(reminderTiming(b)));
  }, [reminders]);
  const add = () => {
    const value = text.trim();
    if (!value || !at) return;
    const reminder: Reminder = { id: newId("r"), text: value, at, repeat };
    void save({ ...(store ?? emptyNotify()), reminders: [...reminders, reminder] });
    setText("");
  };
  const remove = (id: string) => {
    void save({ ...(store ?? emptyNotify()), reminders: reminders.filter(item => item.id !== id) });
  };
  return (
    <section className="nt-card" aria-labelledby="nt-reminders-title">
      <div className="nt-card-head"><span className="nt-card-mark"><Clock3 size={16}/></span><div><h2 id="nt-reminders-title">تذكيراتي</h2><p>عنوان، ووقت، وإمتى يتكرر — ويوصلك في الإشعارات.</p></div></div>
      <div className="nt-reminder-form">
        <input value={text} onChange={event => setText(event.target.value)} placeholder="مثال: أسلّم ملف التخرج" aria-label="نص التذكير" data-testid="input-reminder-text"/>
        <div className="nt-reminder-row">
          <input type="datetime-local" value={at} onChange={event => setAt(event.target.value)} aria-label="وقت التذكير" data-testid="input-reminder-time"/>
          <select value={repeat} onChange={event => setRepeat(event.target.value === "daily" ? "daily" : event.target.value === "weekly" ? "weekly" : "once")} aria-label="التكرار" data-testid="select-reminder-repeat">
            <option value="once">مرة واحدة</option>
            <option value="daily">كل يوم</option>
            <option value="weekly">كل أسبوع</option>
          </select>
        </div>
        <button type="button" className="nt-primary" onClick={add} disabled={!text.trim() || !at} data-testid="button-add-reminder"><Plus size={15}/> ضيف تذكير</button>
      </div>
      {upcoming.length === 0 ? (
        <p className="nt-muted">مفيش تذكيرات لسه. أول تذكير بتكتبه هنا بيظهر في الإشعارات في وقته.</p>
      ) : (
        <ul className="nt-reminder-list">
          {upcoming.map(item => (
            <li key={item.id} className="nt-reminder">
              <span className="nt-reminder-when">{reminderTiming(item)}</span>
              <b>{item.text}</b>
              <button type="button" className="nt-icon nt-icon-danger" aria-label="حذف التذكير" onClick={() => remove(item.id)} data-testid={`button-remove-reminder-${item.id}`}><Trash2 size={14}/></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PrayerCard({
  store, save, times, state, city,
}: {
  store: StoredNotify | null;
  save: (next: StoredNotify) => Promise<void>;
  times: PrayerTimes | null;
  state: "idle" | "loading" | "error";
  city: PrayerCity;
}) {
  const on = !!store?.prayers?.on;
  const reminders = store?.reminders ?? [];
  const hasPrayerReminders = reminders.some(item => item.preset === "prayer");
  const toggle = () => {
    void save({ ...(store ?? emptyNotify()), prayers: { on: !on, cityId: city.id } });
  };
  const changeCity = (nextCity: string) => {
    void save({ ...(store ?? emptyNotify()), prayers: { on, cityId: nextCity } });
  };
  const addPrayerReminders = () => {
    const kept = reminders.filter(item => item.preset !== "prayer");
    void save({ ...(store ?? emptyNotify()), prayers: { on: true, cityId: city.id }, reminders: [...kept, ...prayerReminders()] });
  };
  return (
    <section className="nt-card" aria-labelledby="nt-prayer-title">
      <div className="nt-card-head"><span className="nt-card-mark"><CalendarDays size={16}/></span><div><h2 id="nt-prayer-title">مواعيد الصلاة</h2><p>بتتحدد كل يوم حسب مدينتك، وتوصلك كتذكير في وقتها.</p></div>
        <button type="button" className={`nt-switch ${on ? "is-on" : ""}`} role="switch" aria-checked={on} aria-label="تشغيل مواعيد الصلاة" onClick={toggle} data-testid="button-toggle-prayers"><span/></button>
      </div>
      {on && (
        <>
          <select className="nt-city" value={city.id} onChange={event => changeCity(event.target.value)} aria-label="المدينة" data-testid="select-prayer-city">
            {PRAYER_CITIES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {state === "loading" && <p className="nt-muted"><LoaderCircle size={13} className="nt-spin"/> بنجيب مواعيد النهاردة…</p>}
          {state === "error" && <p className="nt-muted nt-error-text">تعذّر جلب مواعيد النهاردة. جرّب تحديث الصفحة.</p>}
          {times && (
            <ul className="nt-prayer-grid">
              {PRAYER_LABELS.map(entry => (
                <li key={entry.key} className={entry.key === "sunrise" ? "is-sunrise" : ""}>
                  <span>{entry.label}</span><b>{arDigits(times[entry.key])}</b>
                </li>
              ))}
            </ul>
          )}
          {!hasPrayerReminders && (
            <button type="button" className="nt-secondary nt-prayer-add" onClick={addPrayerReminders} data-testid="button-add-prayer-reminders"><BellRing size={14}/> ضيف الصلوات الخمس لتذكيراتي</button>
          )}
          {hasPrayerReminders && <p className="nt-ok-text"><Check size={14}/> الصلوات الخمس في تذكيراتك.</p>}
          <p className="nt-source">المواعيد من واجهة AlAdhan بطريقة الهيئة المصرية العامة للمساحة ({city.name}).</p>
        </>
      )}
    </section>
  );
}

function TodayPlanCard({ store, save }: { store: StoredNotify | null; save: (next: StoredNotify) => Promise<void> }) {
  const { user, isLoaded } = useUser();
  const [saving, setSaving] = useState(false);
  const plan = useMemo(() => (isLoaded ? readPlan(user?.unsafeMetadata) : null), [isLoaded, user?.unsafeMetadata]);
  const today = planToday();
  // حالة المهام محليًا عشان التعليم يظهر على طول، وبعدها بتتزامن مع اللي في الحساب.
  const [localStates, setLocalStates] = useState<TaskStates | null>(null);
  useEffect(() => { setLocalStates(plan?.taskStates ?? null); }, [plan?.taskStates]);
  const states = localStates ?? plan?.taskStates;
  const tasks = useMemo(
    () => (plan ? tasksOfDay(plan.templateId, plan.year, today, states) : []),
    [plan, today, states],
  );
  const progress = dayProgress(tasks);
  const daily = store?.dailyPlan ?? { on: true, at: "08:00" };
  const setDaily = useCallback(async (patch: { on?: boolean; at?: string }) => {
    if (!store) return;
    await save({ ...store, dailyPlan: { ...daily, ...patch } });
  }, [store, save, daily]);

  const cycle = useCallback(async (taskId: string, status: "todo" | "doing" | "done") => {
    const current = user?.unsafeMetadata ?? {};
    const stored = readPlan(current);
    const next = { ...(stored.taskStates ?? {}) };
    const previous = next[taskId] ?? {};
    const target = status === "todo" ? "doing" : status === "doing" ? "done" : "todo";
    if (target === "todo") delete next[taskId];
    else next[taskId] = {
      doneAt: target === "done" ? new Date().toISOString() : undefined,
      startedAt: target === "doing" ? new Date().toISOString() : previous.startedAt,
    };
    setLocalStates(next);
    setSaving(true);
    try {
      await user?.update({ unsafeMetadata: { ...current, [PLAN_META_KEY]: { ...stored, taskStates: next, updatedAt: new Date().toISOString() } } });
    } finally {
      setSaving(false);
    }
  }, [user]);

  return (
    <section className="nt-card" aria-labelledby="nt-today-title" data-testid="card-today-tasks">
      <div className="nt-card-head"><span className="nt-card-mark"><Target size={16}/></span><div><h2 id="nt-today-title">مطلوب منك النهاردة</h2><p>مهام صغيرة من خطتك السنوية — علّم اللي خلّصته.</p></div></div>
      <div className="nt-daily-row">
        <label htmlFor="nt-daily-at">تذكير مهام اليوم</label>
        <input
          id="nt-daily-at"
          type="time"
          className="nt-daily-time"
          value={daily.at}
          disabled={!daily.on}
          onChange={event => void setDaily({ at: event.target.value || "08:00" })}
          data-testid="input-daily-plan-time"
        />
        <button
          type="button"
          className={`nt-daily-switch ${daily.on ? "is-on" : ""}`}
          onClick={() => void setDaily({ on: !daily.on })}
          aria-pressed={daily.on}
          data-testid="button-toggle-daily-plan"
        >
          {daily.on ? "شغال" : "مقفول"}
        </button>
      </div>
      {tasks.length === 0 ? (
        <p className="nt-muted">مفيش مهام لسه — ابدأ من خطتك السنوية وأنا هجهّزلك مهام كل يوم.</p>
      ) : (
        <>
          <div className="nt-today-progress"><span>النهاردة: {arDigits(progress.done)} من {arDigits(progress.total)}{progress.doing ? ` · ${arDigits(progress.doing)} بدأت` : ""}</span><div className="nt-today-bar"><i style={{ width: `${progress.pct}%` }}/></div></div>
          <ul className="nt-today-list">
            {tasks.map(item => (
              <li key={item.id} className={`${item.done ? "is-done" : ""} ${item.status === "doing" ? "is-doing" : ""}`}>
                <button
                  type="button"
                  className="nt-today-check"
                  onClick={() => void cycle(item.id, item.status)}
                  disabled={saving}
                  data-status={item.status}
                  title={item.done ? "خلصت" : item.status === "doing" ? "بدأت" : "لسه ما بدأتش"}
                  data-testid={`button-today-task-${item.id}`}
                >
                  {item.done ? <Check size={13}/> : item.status === "doing" ? <CircleDot size={13}/> : null}
                </button>
                <span className="nt-today-area">{item.area}</span>
                <Link href={`/task/day/${encodeURIComponent(item.id)}`} className="nt-today-link" data-testid={`link-today-task-${item.id}`}>
                  <b>{item.text}</b>
                </Link>
                {item.due && <small>{formatDay(item.due)}</small>}
              </li>
            ))}
          </ul>
        </>
      )}
      <Link href="/plan" className="nt-link">افتح خطتي السنوية <ChevronLeft size={14}/></Link>
    </section>
  );
}

function PushCard({ city }: { city: PrayerCity }) {
  const supported = pushSupported();
  const [status, setStatus] = useState<PushStatus>(supported ? "off" : "unsupported");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!supported) return;
    let alive = true;
    currentPushStatus().then(value => {
      if (!alive) return;
      setStatus(value);
      // إصلاح ذاتي: اشتراك قديم بمفتاح قديم، أو مش محفوظ على السيرفر — بنصلحه من غير ما يدوس.
      if (value === "on") {
        resyncPush(city.id).then(next => {
          if (!alive || !next) return;
          setStatus(next);
          fetchServerPushStatus().then(fresh => { if (alive && fresh) setServer(fresh); });
        }).catch(() => undefined);
      }
    });
    return () => { alive = false; };
  }, [supported, city.id]);

  const [detail, setDetail] = useState<string | null>(null);
  const [server, setServer] = useState<ServerPushStatus | null>(null);
  useEffect(() => {
    let alive = true;
    fetchServerPushStatus().then(value => { if (alive) setServer(value); });
    return () => { alive = false; };
  }, []);
  const turnOn = async () => {
    setBusy(true);
    setDetail(null);
    // سقف كلي: مهما حصل، الزرار مش يفضل بيلف.
    const guard = new Promise<{ status: PushStatus; detail?: string }>(resolve =>
      setTimeout(() => resolve({ status: "error", detail: "العملية خدت وقت طويل من غير رد. اعمل ريفريش وجرب تاني." }), 45_000),
    );
    const result = await Promise.race([enablePush(city.id), guard]);
    setStatus(result.status);
    setDetail(result.detail ?? null);
    setBusy(false);
  };
  const turnOff = async () => {
    setBusy(true);
    setStatus(await disablePush());
    setBusy(false);
  };
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ sent: boolean; message: string } | null>(null);
  const testPush = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await sendTestPush();
    const code = result.status ? ` (كود ${arDigits(result.status)})` : "";
    const extra = result.error ? ` — ${result.error}` : "";
    setTestResult({
      sent: result.sent,
      message: result.sent
        ? "اتبعت — المفروض توصلك خلال ثواني."
        : result.reason === "timeout"
          ? "مفيش رد من السيرفر في ٢٥ ثانية — جرّب تاني، ولو كررها اعملي بلاغ."
          : result.reason === "keys"
            ? `السيرفر رفض الإرسال${code}: مفاتيح الإشعارات مش متطابقة. دوس «إيقاف» وبعدين «فعّل» تاني.${extra}`
            : result.reason === "no-subscription"
              ? "مفيش اشتراك محفوظ على حسابك — دوس «فعّل إشعارات الموبايل» تاني."
              : result.reason === "expired"
                ? `الاشتراك انتهى${code} — فعّل الإشعارات من جديد.${extra}`
                : `الإرسال فشل${code}${extra || " — جرّب تاني بعد شوية."}`,
    });
    setTesting(false);
  };

  return (
    <section className="nt-card" aria-labelledby="nt-push-title">
      <div className="nt-card-head"><span className="nt-card-mark"><BellRing size={16}/></span><div><h2 id="nt-push-title">إشعارات الموبايل</h2><p>توصلك حتى لو أثَر مقفول — صلواتك وتذكيراتك ومهام اليوم.</p></div></div>
      {status === "unsupported" && <p className="nt-muted">المتصفح ده مش بيدعم إشعارات الموبايل. على الآيفون: ضيف أثَر لشاشتك الأول (مشاركة ← إضافة إلى الشاشة الرئيسية).</p>}
      {status === "denied" && <p className="nt-muted nt-error-text">الإشعارات مرفوضة من إعدادات المتصفح. فعّلها من إعدادات الموقع وارجع هنا.</p>}
      {status === "error" && <p className="nt-muted nt-error-text">تعذّر تفعيل الإشعارات دلوقتي. جرّب تاني بعد شوية.</p>}
      {status === "on" && (
        <>
          <p className="nt-ok-text"><Check size={14}/> الإشعارات مفعّلة على الجهاز ده ({city.name}).</p>
          <div className="nt-push-actions">
            <button type="button" className="nt-primary" onClick={testPush} disabled={busy || testing} data-testid="button-test-push">
              {testing ? <LoaderCircle size={15} className="nt-spin"/> : <BellRing size={15}/>} ابعتلي تنبيه تجريبي
            </button>
            <button type="button" className="nt-secondary" onClick={turnOff} disabled={busy} data-testid="button-disable-push">إيقاف الإشعارات على الجهاز ده</button>
          </div>
          {testResult && <p className={testResult.sent ? "nt-ok-text" : "nt-muted nt-error-text"}>{testResult.message}</p>}
        </>
      )}
      {(status === "off" || status === "error") && (
        <button type="button" className="nt-primary" onClick={turnOn} disabled={busy} data-testid="button-enable-push">
          {busy ? <LoaderCircle size={15} className="nt-spin"/> : <BellRing size={15}/>} {busy ? "بنجهّز الإشعارات…" : "فعّل إشعارات الموبايل"}
        </button>
      )}
      {detail && <p className="nt-muted nt-error-text" data-testid="text-push-detail">{detail}</p>}
      {server && (
        <p className="nt-push-server" data-testid="text-push-server">
          {server.subscribed
            ? `على السيرفر: فيه اشتراك محفوظ${server.consentAt ? ` (اتعمل ${formatDay(server.consentAt.slice(0, 10))})` : ""}${server.lastSentAt ? ` · آخر إرسال ${formatDay(server.lastSentAt.slice(0, 10))}` : " · مفيش إرسال لسه"}.`
            : "على السيرفر: مفيش اشتراك محفوظ لحسابك لسه."}
          {server.vapidConfigured === false ? " مفاتيح الإشعارات مش متظبطة على السيرفر." : ""}
        </p>
      )}
      <p className="nt-source">مجاني بالكامل، ومن غير أي خدمة مدفوعة.</p>
    </section>
  );
}

export function NotificationsPage() {
  const { isLoaded, store, save, notices, unread, markRead, prayerTimes, prayerState, prayerCity } = useNotifyDigest(true);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const seen = store?.seen ?? {};
  const visible = filter === "unread" ? unread : notices;

  if (!isLoaded) {
    return <main className="notify" dir="rtl"><div className="nt-state"><LoaderCircle size={20} className="nt-spin"/><b>بنجهّز إشعاراتك…</b></div></main>;
  }

  return (
    <main className="notify" dir="rtl">
      <header className="nt-hero">
        <div className="nt-hero-mark"><Bell size={24}/></div>
        <div className="nt-hero-copy">
          <span className="nt-eyebrow">كل اللي محتاج انتباهك</span>
          <h1>إشعاراتك</h1>
          <p>{unread.length > 0 ? `عندك ${arDigits(unread.length)} إشعار لسه ما اتقراش.` : "مفيش حاجة جديدة دلوقتي — كل حاجة متابَعة."}</p>
        </div>
        <div className="nt-hero-actions">
          <div className="nt-filters" role="tablist" aria-label="تصفية الإشعارات">
            <button type="button" role="tab" aria-selected={filter === "all"} className={filter === "all" ? "is-active" : ""} onClick={() => setFilter("all")} data-testid="tab-notifications-all">الكل</button>
            <button type="button" role="tab" aria-selected={filter === "unread"} className={filter === "unread" ? "is-active" : ""} onClick={() => setFilter("unread")} data-testid="tab-notifications-unread">غير المقروء</button>
          </div>
          {unread.length > 0 && (
            <button type="button" className="nt-secondary" onClick={() => markRead(unread.map(item => item.id))} data-testid="button-mark-all-read"><Check size={15}/> علّم الكل كمقروء</button>
          )}
        </div>
      </header>

      <div className="nt-layout">
        <section className="nt-list" aria-live="polite">
          {visible.length === 0 && (
            <div className="nt-empty">
              <span className="nt-empty-mark"><Bell size={22}/></span>
              <h2>{filter === "unread" ? "مفيش إشعارات غير مقروءة" : "مفيش إشعارات لسه"}</h2>
              <p>لما يكون في خطوة مستحقة في خطتك، أو تسليم اتُراجع، أو إعلان من فريق أثر — هيظهر هنا.</p>
            </div>
          )}
          {visible.map(notice => {
            const Icon = kindIcon(notice);
            const isUnread = !seen[notice.id];
            return (
              <article key={notice.id} className={`nt-item nt-tone-${notice.tone} ${isUnread ? "is-unread" : ""}`} data-testid={`notice-${notice.id}`}>
                <span className="nt-item-icon"><Icon size={16}/></span>
                <div className="nt-item-body">
                  <b>{notice.title}</b>
                  {notice.body && <p>{notice.body}</p>}
                  <div className="nt-item-meta">
                    {notice.at && <span>{formatDay(notice.at)}{notice.kind === "reminder" || notice.kind === "announcement" ? ` · ${formatClock(notice.at)}` : ""}</span>}
                    {notice.href && <Link href={notice.href} className="nt-link">افتح <ChevronLeft size={13}/></Link>}
                  </div>
                </div>
                {isUnread && (
                  <button type="button" className="nt-icon" aria-label="علّمه كمقروء" onClick={() => markRead([notice.id])} data-testid={`button-read-notice-${notice.id}`}><Check size={14}/></button>
                )}
              </article>
            );
          })}
        </section>

        <aside className="nt-side">
          <RemindersCard store={store} save={save}/>
          <TodayPlanCard store={store} save={save}/>
          <PrayerCard store={store} save={save} times={prayerTimes} state={prayerState} city={prayerCity}/>
          <PushCard city={prayerCity}/>
        </aside>
      </div>

      <footer className="nt-foot">
        <span className="nt-save">{unread.length > 0 ? `${arDigits(unread.length)} غير مقروء` : "كله مقروء"}</span>
        <span className="nt-source">الإشعارات محفوظة في حسابك في أثَر.</span>
      </footer>
    </main>
  );
}

export default NotificationsPage;
