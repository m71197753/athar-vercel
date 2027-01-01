import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useUser } from "@clerk/react";
import {
  CalendarCheck, Check, ChevronDown, CircleCheck, CircleDot, Clock3, LoaderCircle,
  Plus, RotateCcw, Sparkles, Target, Trash2, X,
} from "lucide-react";
import { PLAN_2027_TEMPLATE, PLAN_TEMPLATES } from "./plan-template-2027";
import { PrayerTracker } from "./PrayerTracker";
import { CoursePaths } from "./CoursePaths";
import { EXCEL_COURSE, courseProgress } from "./courses";
import {
  PRAYER_AREA_ID, defaultPrayerSettings, marksOfDay, prayerRate, prayerStepId, setMark,
  type PrayerKey, type PrayerSettings,
} from "./prayer-model";
import {
  PLAN_MAX_BYTES, PLAN_META_KEY, arDigits, buildAreas, countOf, daysUntil, emptyPlan,
  formatDue, localToday, nextStatus, pad, readPlan, statusOf, templateOf,
  type StoredPlan, type ViewArea, type ViewStep,
} from "./plan-model";
import "./annual-plan.css";

/*
 * قسم «خطتي السنوية»: خطة سنة كاملة بمجالات وخطوات، مع تحقق وتواريخ وملاحظات
 * ونِسب تقدّم لكل مجال وللخطة كلها، ومراجعة شهرية قصيرة.
 * الحفظ في حساب المستخدم نفسه (Clerk unsafeMetadata) — من غير جدول جديد في قاعدة البيانات.
 * خطوات القالب بتتخزّن بالمعرّف بس، فخطة محمد الـ٦٤ خطوة مش بتاكل مساحة.
 */

const NOTE_LIMIT = 240;
// خطة محمد بتتجهّز في حسابه أول مرة، من غير ما يحتاج يضغط «ابدأ من خطة ٢٠٢٧».
const OWNER_EMAIL = "m71197753@gmail.com";
type Status = "idle" | "saving" | "saved" | "error" | "too-big";
function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function StatusLine({ status }: { status: Status }) {
  if (status === "saving") return <span className="ap-save ap-save-busy"><LoaderCircle size={14} className="ap-spin"/> بنحفظ في حسابك…</span>;
  if (status === "saved") return <span className="ap-save ap-save-ok"><Check size={14}/> محفوظ في حسابك</span>;
  if (status === "error") return <span className="ap-save ap-save-error"><X size={14}/> الحفظ ما نجحش. جرّب تاني بعد شوية.</span>;
  if (status === "too-big") return <span className="ap-save ap-save-error"><X size={14}/> الخطة كبيرة على الحفظ. اختصر الملاحظات أو احذف خطوات مضافة.</span>;
  return <span className="ap-save">الحفظ تلقائي في حسابك</span>;
}

function StepRow({
  step, today, onToggle, onSave, onDelete, focused, index,
}: {
  step: ViewStep;
  today: string;
  index: number;
  onToggle: () => void;
  onSave: (detail: { note: string; due: string }) => void;
  onDelete?: () => void;
  focused?: boolean;
}) {
  const [open, setOpen] = useState(!!focused);
  const [, navigate] = useLocation();
  const goToTask = (id: string) => navigate(`/task/step/${encodeURIComponent(id)}`);
  const rowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!focused) return;
    setOpen(true);
    const timer = window.setTimeout(() => {
      rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focused]);
  const [draft, setDraft] = useState(step.note ?? "");
  const [draftDue, setDraftDue] = useState(step.due ?? "");
  const remaining = step.due ? daysUntil(step.due, today) : Number.POSITIVE_INFINITY;
  const overdue = !step.done && remaining < 0;
  const soon = !step.done && remaining >= 0 && remaining <= 14;
  useEffect(() => {
    if (open) return;
    setDraft(step.note ?? "");
    setDraftDue(step.due ?? "");
  }, [step.note, step.due, open]);
  return (
    <article
      ref={rowRef}
      className={`ap-card-step ${step.done ? "is-done" : ""} ${step.status === "doing" ? "is-doing" : ""} ${overdue ? "is-overdue" : ""} ${focused ? "is-focused" : ""} ${open ? "is-open" : ""}`}
      data-testid={`plan-step-${step.id}`}
      onClick={() => goToTask(step.id)}
      role="link"
      tabIndex={0}
      onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); goToTask(step.id); } }}
      aria-label={`${step.text} — دوس تفتح صفحة المهمة`}
    >
      <div className="ap-card-top">
        <span className="ap-card-num">{arDigits(index)}</span>
        <button
          type="button"
          className="ap-step-check"
          aria-label={step.status === "done" ? "خلّصتها — دوس ترجّعها لسه ما بدأتش" : step.status === "doing" ? "بدأت — دوس تخلّصها" : "لسه ما بدأتش — دوس تقول بدأت"}
          title={step.status === "done" ? "خلصت" : step.status === "doing" ? "بدأت" : "لسه ما بدأتش"}
          onClick={event => { event.stopPropagation(); onToggle(); }}
          data-testid={`button-plan-toggle-${step.id}`}
          data-status={step.status}
        >
          {step.status === "done" ? <CircleCheck size={18}/> : step.status === "doing" ? <CircleDot size={18}/> : <span className="ap-step-box"/>}
        </button>
      </div>
      <div className="ap-step-body">
        <p className="ap-step-text">{step.text}</p>
        <div className="ap-step-meta">
          {step.due && <span className={`ap-chip ${overdue ? "ap-chip-late" : soon ? "ap-chip-soon" : ""}`}><Clock3 size={12}/>{formatDue(step.due)}{overdue ? " · فات تاريخها" : soon ? " · قريب" : ""}</span>}
          {step.status === "doing" && <span className="ap-chip ap-chip-doing"><CircleDot size={12}/>بدأت فيها</span>}
          {step.done && step.doneAt && <span className="ap-chip ap-chip-done"><Check size={12}/>تمت في {formatDue(step.doneAt)}</span>}
          {step.note && !open && <span className="ap-chip ap-chip-note">{step.note.slice(0, 34)}{step.note.length > 34 ? "…" : ""}</span>}
        </div>
        {open && (
          <div className="ap-note-editor">
            <label className="ap-detail-row">
              <span>التاريخ المستهدف</span>
              <input type="date" value={draftDue} onChange={event => setDraftDue(event.target.value)} aria-label="التاريخ المستهدف للخطوة" data-testid={`input-plan-due-${step.id}`}/>
            </label>
            <textarea value={draft} maxLength={NOTE_LIMIT} rows={2} placeholder="ملاحظة قصيرة: إيه اللي اتعمل، أو إيه اللي محتاج تعديل." onChange={event => setDraft(event.target.value)} aria-label="ملاحظة على الخطوة" data-testid={`input-plan-note-${step.id}`}/>
            <div className="ap-note-actions">
              <button type="button" className="ap-mini ap-mini-primary" onClick={() => { onSave({ note: draft.trim(), due: draftDue }); setOpen(false); }} data-testid={`button-plan-save-note-${step.id}`}>حفظ التفاصيل</button>
              <button type="button" className="ap-mini" onClick={() => { setDraft(step.note ?? ""); setDraftDue(step.due ?? ""); setOpen(false); }}>إلغاء</button>
            </div>
          </div>
        )}
      </div>
      {onDelete && (
        <button type="button" className="ap-icon ap-icon-danger ap-card-delete" aria-label="حذف الخطوة" onClick={event => { event.stopPropagation(); onDelete(); }}><Trash2 size={14}/></button>
      )}
    </article>
  );
}

function AreaCard({
  area, today, onToggle, onNote, onAddStep, onDeleteStep, onDeleteArea, focusStep,
}: {
  area: ViewArea;
  today: string;
  focusStep?: string;
  onToggle: (stepId: string) => void;
  onNote: (stepId: string, detail: { note: string; due: string }) => void;
  onAddStep: (text: string, due: string) => void;
  onDeleteStep: (stepId: string) => void;
  onDeleteArea?: () => void;
}) {
  const hasFocus = !!focusStep && area.steps.some(step => step.id === focusStep);
  const [open, setOpen] = useState(true);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const { done, doing, total, pct } = countOf(area.steps);
  const submit = () => {
    const value = text.trim();
    if (!value) return;
    onAddStep(value, due);
    setText("");
    setDue("");
    setAdding(false);
  };
  return (
    <article className={`ap-area ${open ? "is-open" : ""}`} data-testid={`plan-area-${area.id}`}>
      <header className="ap-area-head">
        <button type="button" className="ap-area-toggle" onClick={() => setOpen(value => !value)} aria-expanded={open} data-testid={`button-plan-area-${area.id}`}>
          <span className="ap-area-mark"><Target size={16}/></span>
          <span className="ap-area-titles">
            <b>{area.title}</b>
            {area.goal && <small>{area.goal}</small>}
          </span>
          <span className="ap-area-score"><b>{arDigits(pct)}٪</b><small>{arDigits(done)} من {arDigits(total)}{doing > 0 ? ` · ${arDigits(doing)} بدأت` : ""}</small></span>
          <ChevronDown size={17} className="ap-area-chevron"/>
        </button>
        <div className="ap-bar"><span style={{ width: `${pct}%` }}/></div>
      </header>
      {open && (
        <div className="ap-steps">
          {area.steps.length === 0 && <p className="ap-area-empty">لسه مفيش خطوات في المجال ده. ابدأ بخطوة واحدة صغيرة.</p>}
          {area.steps.map((step, stepIndex) => (
            <StepRow
              key={step.id}
              step={step}
              index={stepIndex + 1}
              focused={step.id === focusStep}
              today={today}
              onToggle={() => onToggle(step.id)}
              onNote={detail => onNote(step.id, detail)}
              onDelete={step.custom ? () => onDeleteStep(step.id) : undefined}
            />
          ))}
          {adding ? (
            <div className="ap-add-step">
              <input value={text} onChange={event => setText(event.target.value)} placeholder="الخطوة الجديدة…" aria-label="نص الخطوة" data-testid={`input-plan-new-step-${area.id}`}/>
              <input type="date" value={due} onChange={event => setDue(event.target.value)} aria-label="التاريخ المستهدف"/>
              <div className="ap-add-actions">
                <button type="button" className="ap-mini ap-mini-primary" onClick={submit} disabled={!text.trim()} data-testid={`button-plan-add-step-save-${area.id}`}>أضف</button>
                <button type="button" className="ap-mini" onClick={() => { setAdding(false); setText(""); setDue(""); }}>إلغاء</button>
              </div>
            </div>
          ) : (
            <div className="ap-area-foot">
              <button type="button" className="ap-mini ap-mini-ghost" onClick={() => setAdding(true)} data-testid={`button-plan-add-step-${area.id}`}><Plus size={14}/> خطوة جديدة</button>
              {onDeleteArea && <button type="button" className="ap-mini ap-mini-ghost ap-mini-danger" onClick={onDeleteArea}><Trash2 size={14}/> حذف المجال</button>}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export function AnnualPlanPage() {
  const { isLoaded, user } = useUser();
  const [plan, setPlan] = useState<StoredPlan | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [addingArea, setAddingArea] = useState(false);
  const [areaTitle, setAreaTitle] = useState("");
  const [areaGoal, setAreaGoal] = useState("");
  const [reviewMonth, setReviewMonth] = useState(() => new Date().getMonth() + 1);
  const [confirmReset, setConfirmReset] = useState(false);
  const loadedRef = useRef(false);
  const dirtyRef = useRef(false);
  const userRef = useRef(user);
  const today = useMemo(localToday, []);
  // ?step=<id> جاي من صفحة الإشعارات: بنفتح المجال بتاعه وننزل عليه.
  const focusStep = useMemo(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("step") ?? "";
  }, []);

  useEffect(() => { userRef.current = user; }, [user]);

  useEffect(() => {
    if (!isLoaded || loadedRef.current) return;
    loadedRef.current = true;
    setPlan(readPlan(user?.unsafeMetadata));
  }, [isLoaded, user]);

  // تجهيز خطة ٢٠٢٧ جاهزة في حساب صاحب المنصة أول مرة بس.
  const seededRef = useRef(false);
  useEffect(() => {
    if (!plan || seededRef.current) return;
    const email = user?.primaryEmailAddress?.emailAddress?.toLowerCase();
    if (email !== OWNER_EMAIL) { seededRef.current = true; return; }
    if (plan.templateId || (plan.areas ?? []).length > 0) { seededRef.current = true; return; }
    seededRef.current = true;
    dirtyRef.current = true;
    setPlan({ ...plan, templateId: PLAN_2027_TEMPLATE.id, year: PLAN_2027_TEMPLATE.year });
  }, [plan, user]);

  const persist = useCallback(async (next: StoredPlan) => {
    const current = userRef.current;
    if (!current) return;
    if (JSON.stringify(next).length > PLAN_MAX_BYTES) { setStatus("too-big"); return; }
    setStatus("saving");
    try {
      await current.update({
        unsafeMetadata: { ...((current.unsafeMetadata ?? {}) as Record<string, unknown>), [PLAN_META_KEY]: next },
      });
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    if (!plan || !dirtyRef.current) return;
    const timer = setTimeout(() => { dirtyRef.current = false; void persist(plan); }, 700);
    return () => clearTimeout(timer);
  }, [plan, persist]);

  const update = useCallback((mutator: (current: StoredPlan) => StoredPlan) => {
    dirtyRef.current = true;
    setPlan(previous => (previous ? { ...mutator(previous), updatedAt: new Date().toISOString() } : previous));
  }, []);

  const areas = useMemo(() => (plan ? buildAreas(plan) : []), [plan]);
  const prayerLog = plan?.prayer?.log;
  const prayerSettings: PrayerSettings = {
    on: plan?.prayer?.on !== false,
    cityId: plan?.prayer?.cityId ?? defaultPrayerSettings().cityId,
  };
  // مجال «العبادات» بيتحرّك من سجل الصلوات النهاردة — نفس البيانات اللي في الويدجت.
  const areasLive = useMemo(() => {
    const todayMarks = marksOfDay(prayerLog, today);
    return areas.map(area => area.id !== PRAYER_AREA_ID ? area : {
      ...area,
      steps: area.steps.map(step => {
        const done = todayMarks.find(mark => prayerStepId(mark.key) === step.id)?.done ?? false;
        return { ...step, done, status: done ? "done" as const : "todo" as const, startedAt: undefined };
      }),
    });
  }, [areas, prayerLog, today]);
  const allSteps = useMemo(() => areasLive.flatMap(area => area.steps), [areasLive]);
  const worshipCount = useMemo(() => areasLive.filter(area => area.id === PRAYER_AREA_ID).reduce((sum, area) => sum + area.steps.length, 0), [areasLive]);
  const normalSteps = useMemo(() => areasLive.filter(area => area.id !== PRAYER_AREA_ID).flatMap(area => area.steps), [areasLive]);
  const prayerRatePct = prayerRate(prayerLog, today, 30);
  const courseStates = plan?.courses;
  const courseCount = courseProgress(courseStates, EXCEL_COURSE);
  const overall = useMemo(() => {
    const base = countOf(normalSteps);
    const done = base.done + Math.round((prayerRatePct / 100) * worshipCount) + courseCount.done;
    const total = base.total + worshipCount + courseCount.total;
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
  }, [normalSteps, worshipCount, prayerRatePct, courseCount.done, courseCount.total]);
  const overdueCount = allSteps.filter(step => !step.done && step.due && daysUntil(step.due, today) < 0).length;
  const weekCount = allSteps.filter(step => !step.done && step.due && daysUntil(step.due, today) >= 0 && daysUntil(step.due, today) <= 7).length;
  const template = plan ? templateOf(plan.templateId) : null;

  const toggleStep = (stepId: string) => {
    if (stepId.startsWith("worship-")) {
      const key = stepId.replace("worship-", "") as PrayerKey;
      const marked = marksOfDay(plan?.prayer?.log, today).find(mark => mark.key === key)?.done ?? false;
      markPrayer(key, !marked);
      return;
    }
    update(current => {
      const state = { ...(current.steps ?? {}) };
      const previous = state[stepId] ?? {};
      const status = nextStatus(statusOf(previous));
      state[stepId] = {
        ...previous,
        done: status === "done",
        doneAt: status === "done" ? localToday() : undefined,
        startedAt: status === "todo" ? undefined : previous.startedAt ?? new Date().toISOString(),
      };
      return { ...current, steps: state };
    });
  };

  // تعليم صلاة بيكتب في سجل الصلوات (مش في خطوات الخطة)، فالويدجت والمجال بيفضلوا نفس الحاجة.
  const markPrayer = (key: PrayerKey, done: boolean) => update(current => ({
    ...current,
    prayer: { ...(current.prayer ?? {}), log: setMark(current.prayer?.log, today, key, done) },
  }));
  const setPrayerCity = (cityId: string) => update(current => ({ ...current, prayer: { ...(current.prayer ?? {}), cityId } }));
  const setPrayerOn = (on: boolean) => update(current => ({ ...current, prayer: { ...(current.prayer ?? {}), on } }));

  // تعليم حلقة كورس: بيتخزن في الخطة، ونسبة المسار بتتحرك فورًا.
  const cycleEpisode = (episodeId: string) => update(current => {
    const courses = { ...(current.courses ?? {}) };
    const previous = courses[episodeId] ?? {};
    const status = nextStatus(statusOf(previous));
    if (status === "todo") delete courses[episodeId];
    else courses[episodeId] = {
      doneAt: status === "done" ? new Date().toISOString() : undefined,
      startedAt: status === "doing" ? new Date().toISOString() : previous.startedAt,
    };
    return { ...current, courses };
  });

  const setNote = (stepId: string, detail: { note: string; due: string }) => update(current => {
    const state = { ...(current.steps ?? {}) };
    state[stepId] = { ...(state[stepId] ?? {}), note: detail.note || undefined, due: detail.due || "" };
    return { ...current, steps: state };
  });

  const addStep = (areaId: string, text: string, due: string) => update(current => ({
    ...current,
    extra: [...(current.extra ?? []), { id: newId("s"), areaId, text, due: due || undefined }],
  }));

  const deleteStep = (stepId: string) => update(current => {
    const steps = { ...(current.steps ?? {}) };
    delete steps[stepId];
    return { ...current, extra: (current.extra ?? []).filter(step => step.id !== stepId), steps };
  });

  const addArea = () => {
    const title = areaTitle.trim();
    if (!title) return;
    update(current => ({ ...current, areas: [...(current.areas ?? []), { id: newId("a"), title, goal: areaGoal.trim() || undefined }] }));
    setAreaTitle("");
    setAreaGoal("");
    setAddingArea(false);
  };

  const deleteArea = (areaId: string) => update(current => ({
    ...current,
    areas: (current.areas ?? []).filter(area => area.id !== areaId),
    extra: (current.extra ?? []).filter(step => step.areaId !== areaId),
  }));

  const startFromTemplate = (templateId: string) => {
    const picked = templateOf(templateId);
    if (!picked) return;
    update(current => ({ v: 1, year: picked.year, templateId: picked.id, steps: current.steps ?? {}, hidden: [], areas: current.areas ?? [], extra: current.extra ?? [], reviews: current.reviews ?? {} }));
  };

  const resetPlan = () => {
    update(() => emptyPlan());
    setConfirmReset(false);
  };

  const setReview = (value: string) => {
    if (!plan) return;
    const key = `${plan.year}-${pad(reviewMonth)}`;
    update(current => ({ ...current, reviews: { ...(current.reviews ?? {}), [key]: value } }));
  };

  if (!isLoaded || !plan) {
    return <main className="annual-plan" dir="rtl"><div className="ap-state"><LoaderCircle size={22} className="ap-spin"/><b>بنجهّز خطتك…</b></div></main>;
  }

  const reviewKey = `${plan.year}-${pad(reviewMonth)}`;
  const reviewValue = plan.reviews?.[reviewKey] ?? "";
  const monthNames = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  const currentMonth = new Date().getMonth() + 1;

  return (
    <main className="annual-plan" dir="rtl">
      <header className="ap-hero">
        <div className="ap-hero-mark"><CalendarCheck size={26}/></div>
        <div className="ap-hero-copy">
          <span className="ap-eyebrow">سنة واحدة، خطوات واضحة</span>
          <h1>خطتي السنوية {arDigits(plan.year)}</h1>
          <p>{template ? `${template.description} كل خطوة عليها علامة تحقق، وتاريخ مستهدف، وملاحظة.` : "قسّم سنتك لمجالات، وحتّ كل مجال خطوات صغيرة بتاريخ وملاحظة، وتابع نسبة إنجازك أول بأول."}</p>
        </div>
        <div className="ap-hero-ring" style={{ ["--ap-pct" as string]: `${overall.pct}%` }}>
          <b>{arDigits(overall.pct)}٪</b>
          <small>التقدّم الكلي</small>
        </div>
      </header>

      {plan.templateId && (
        <PrayerTracker
          log={prayerLog}
          settings={prayerSettings}
          today={today}
          onMark={markPrayer}
          onCity={setPrayerCity}
          onToggleOn={setPrayerOn}
        />
      )}

      <section className="ap-stats" aria-label="ملخص الخطة">
        <div className="ap-stat"><span className="ap-stat-icon ap-stat-done"><CircleCheck size={17}/></span><b>{arDigits(overall.done)}</b><small>خطوة تمت</small></div>
        <div className="ap-stat"><span className="ap-stat-icon"><Target size={17}/></span><b>{arDigits(overall.total - overall.done)}</b><small>خطوة متبقية</small></div>
        <div className="ap-stat"><span className="ap-stat-icon ap-stat-late"><Clock3 size={17}/></span><b>{arDigits(overdueCount)}</b><small>فات تاريخها</small></div>
        <div className="ap-stat"><span className="ap-stat-icon ap-stat-soon"><Sparkles size={17}/></span><b>{arDigits(weekCount)}</b><small>مستحقة الأسبوع ده</small></div>
      </section>

      {overall.total === 0 && (
        <section className="ap-start">
          <div className="ap-start-copy">
            <span className="ap-eyebrow">ابدأ من هنا</span>
            <h2>مفيش خطة لسه</h2>
            <p>تقدر تبدأ من خطة جاهزة فيها ٦٤ خطوة في ٨ مجالات وتعدّلها زي ما تحب، أو تبني خطة فاضية بمجالاتك أنت.</p>
          </div>
          <div className="ap-start-actions">
            {PLAN_TEMPLATES.map(item => (
              <button key={item.id} type="button" className="ap-primary" onClick={() => startFromTemplate(item.id)} data-testid={`button-plan-template-${item.id}`}>
                <Sparkles size={16}/> ابدأ من {item.title}
              </button>
            ))}
            <button type="button" className="ap-secondary" onClick={() => setAddingArea(true)} data-testid="button-plan-empty-add-area"><Plus size={16}/> خطة فاضية بمجالاتي</button>
          </div>
        </section>
      )}

      {plan.templateId && <CoursePaths states={courseStates} onCycle={cycleEpisode}/>}

      {overall.total > 0 && (
        <section className="ap-areas" aria-label="مجالات الخطة">
          {areasLive.map(area => (
            <AreaCard
              key={area.id}
              area={area}
              today={today}
              focusStep={focusStep}
              onToggle={toggleStep}
              onNote={setNote}
              onAddStep={(text, due) => addStep(area.id, text, due)}
              onDeleteStep={deleteStep}
              onDeleteArea={area.custom ? () => deleteArea(area.id) : undefined}
            />
          ))}
        </section>
      )}

      <section className="ap-tools">
        {addingArea ? (
          <div className="ap-new-area">
            <label>اسم المجال<input value={areaTitle} onChange={event => setAreaTitle(event.target.value)} placeholder="مثال: الصحة، اللغة، المشروع" aria-label="اسم المجال" data-testid="input-plan-area-title"/></label>
            <label>الهدف في سطر<input value={areaGoal} onChange={event => setAreaGoal(event.target.value)} placeholder="إيه اللي عايز توصله في المجال ده؟" aria-label="هدف المجال" data-testid="input-plan-area-goal"/></label>
            <div className="ap-new-area-actions">
              <button type="button" className="ap-primary" onClick={addArea} disabled={!areaTitle.trim()} data-testid="button-plan-save-area"><Check size={15}/> أضف المجال</button>
              <button type="button" className="ap-secondary" onClick={() => { setAddingArea(false); setAreaTitle(""); setAreaGoal(""); }}>إلغاء</button>
            </div>
          </div>
        ) : (
          <div className="ap-tools-row">
            <button type="button" className="ap-secondary" onClick={() => setAddingArea(true)} data-testid="button-plan-add-area"><Plus size={15}/> مجال جديد</button>
            {!template && PLAN_TEMPLATES.map(item => (
              <button key={item.id} type="button" className="ap-secondary" onClick={() => startFromTemplate(item.id)}><Sparkles size={15}/> ابدأ من {item.title}</button>
            ))}
            {overall.total > 0 && (confirmReset ? (
              <span className="ap-confirm">
                <span>هتحذف الخطة كلها وترجع من الأول. متأكد؟</span>
                <button type="button" className="ap-mini ap-mini-danger" onClick={resetPlan} data-testid="button-plan-reset-confirm">امسح الخطة</button>
                <button type="button" className="ap-mini" onClick={() => setConfirmReset(false)}>إلغاء</button>
              </span>
            ) : (
              <button type="button" className="ap-secondary ap-secondary-quiet" onClick={() => setConfirmReset(true)}><RotateCcw size={15}/> ابدأ الخطة من جديد</button>
            ))}
          </div>
        )}
      </section>

      {overall.total > 0 && <section className="ap-review" aria-labelledby="ap-review-title">
        <div className="ap-review-head">
          <div>
            <span className="ap-eyebrow">مراجعة شهرية</span>
            <h2 id="ap-review-title">دقيقة واحدة في آخر كل شهر</h2>
            <p>إيه اللي نجح، وإيه اللي اتأخر، وإيه اللي هتعدّله الشهر الجاي.</p>
          </div>
          <div className="ap-months">
            {monthNames.map((name, index) => {
              const key = `${plan.year}-${pad(index + 1)}`;
              const filled = !!(plan.reviews?.[key] ?? "").trim();
              return (
                <button key={name} type="button" className={`ap-month ${reviewMonth === index + 1 ? "is-active" : ""} ${filled ? "is-filled" : ""} ${currentMonth === index + 1 ? "is-now" : ""}`} onClick={() => setReviewMonth(index + 1)} data-testid={`button-plan-month-${index + 1}`}>
                  {name}
                </button>
              );
            })}
          </div>
        </div>
        <textarea
          className="ap-review-input"
          rows={3}
          maxLength={NOTE_LIMIT}
          value={reviewValue}
          placeholder={`مراجعة ${monthNames[reviewMonth - 1]}: إيه اللي اشتغل، وإيه اللي محتاج تعديل؟`}
          onChange={event => setReview(event.target.value)}
          aria-label={`مراجعة ${monthNames[reviewMonth - 1]}`}
          data-testid="input-plan-review"
        />
      </section>}

      <footer className="ap-foot">
        <StatusLine status={status}/>
        <span className="ap-foot-note">خطتك محفوظة في حسابك في أثر، وتظهر على أي جهاز تدخل منه.</span>
      </footer>
    </main>
  );
}

export default AnnualPlanPage;
