import { PLAN_2027_TEMPLATE, PLAN_TEMPLATES, type PlanTemplate } from "./plan-template-2027";

/*
 * نموذج خطة السنة المشترك: التخزين في حساب المستخدم (Clerk unsafeMetadata) ودمج
 * خطوات القالب مع خطوات المستخدم. مستخدم كمان في صفحة «خطتي السنوية» وقسم الإشعارات.
 */

export const PLAN_META_KEY = "annualPlan";
export const PLAN_MAX_BYTES = 4000;
const NOTE_LIMIT = 240;

export type StepState = { done?: boolean; doneAt?: string; startedAt?: string; note?: string; due?: string };
/** حالة أي عنصر ليه ٣ مراحل: ما بدأش / بدأ / خلص. */
export type TaskStatus = "todo" | "doing" | "done";

export function statusOf(state: { done?: boolean; doneAt?: string; startedAt?: string } | undefined): TaskStatus {
  if (!state) return "todo";
  if (state.done || state.doneAt) return "done";
  return state.startedAt ? "doing" : "todo";
}

/** الدوسة بتنقل: ما بدأش → بدأ → خلص → ما بدأش. */
export function nextStatus(status: TaskStatus): TaskStatus {
  return status === "todo" ? "doing" : status === "doing" ? "done" : "todo";
}
export type ExtraStep = { id: string; areaId: string; text: string; due?: string };
export type CustomArea = { id: string; title: string; goal?: string };

export type StoredPlan = {
  v: 1;
  year: number;
  templateId?: string;
  steps?: Record<string, StepState>;
  hidden?: string[];
  areas?: CustomArea[];
  extra?: ExtraStep[];
  reviews?: Record<string, string>;
  /** حلقات مسارات الكورسات اللي خلصت (معرّف الحلقة → وقت التعليم). */
  courses?: Record<string, { doneAt?: string }>;
  /** مهام اليوم اللي خلصت (معرّف المهمة → وقت التعليم). */
  taskStates?: Record<string, { doneAt?: string }>;
  /** متابعة الصلوات: الإعدادات + السجل المضغوط (حرف لكل يوم). */
  prayer?: { on?: boolean; cityId?: string; log?: Record<string, string> };
  updatedAt?: string;
};

export type ViewStep = { id: string; text: string; due?: string; done: boolean; status: TaskStatus; doneAt?: string; startedAt?: string; note?: string; custom: boolean };
export type ViewArea = { id: string; title: string; goal?: string; steps: ViewStep[]; custom: boolean };
type Status = "idle" | "saving" | "saved" | "error" | "too-big";

export const emptyPlan = (): StoredPlan => ({ v: 1, year: PLAN_2027_TEMPLATE.year });

export const arDigits = (value: number | string) => String(value).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[Number(d)] ?? d);

export function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function daysUntil(due: string, today: string) {
  const a = Date.parse(`${due}T00:00:00`);
  const b = Date.parse(`${today}T00:00:00`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
  return Math.round((a - b) / 86_400_000);
}

export function formatDue(due: string) {
  const parsed = new Date(`${due}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return due;
  return parsed.toLocaleDateString("ar-EG", { day: "numeric", month: "long" });
}

export function readPlan(meta: unknown): StoredPlan {
  const raw = meta && typeof meta === "object" ? (meta as Record<string, unknown>)[PLAN_META_KEY] : null;
  if (!raw || typeof raw !== "object") return emptyPlan();
  const candidate = raw as Partial<StoredPlan>;
  if (candidate.v !== 1) return emptyPlan();
  return {
    v: 1,
    year: typeof candidate.year === "number" ? candidate.year : PLAN_2027_TEMPLATE.year,
    templateId: typeof candidate.templateId === "string" ? candidate.templateId : undefined,
    steps: candidate.steps && typeof candidate.steps === "object" ? candidate.steps : {},
    hidden: Array.isArray(candidate.hidden) ? candidate.hidden.filter((id): id is string => typeof id === "string") : [],
    areas: Array.isArray(candidate.areas) ? candidate.areas.filter(area => !!area && typeof area.id === "string" && typeof area.title === "string") : [],
    extra: Array.isArray(candidate.extra) ? candidate.extra.filter(step => !!step && typeof step.id === "string" && typeof step.areaId === "string" && typeof step.text === "string") : [],
    reviews: candidate.reviews && typeof candidate.reviews === "object" ? candidate.reviews : {},
    courses: candidate.courses && typeof candidate.courses === "object" ? candidate.courses : {},
    taskStates: candidate.taskStates && typeof candidate.taskStates === "object" ? candidate.taskStates : {},
    prayer: candidate.prayer && typeof candidate.prayer === "object"
      ? {
          on: candidate.prayer.on !== false,
          cityId: typeof candidate.prayer.cityId === "string" ? candidate.prayer.cityId : undefined,
          log: candidate.prayer.log && typeof candidate.prayer.log === "object" ? candidate.prayer.log : {},
        }
      : undefined,
    updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : undefined,
  };
}

export function templateOf(id: string | undefined): PlanTemplate | null {
  if (!id) return null;
  return PLAN_TEMPLATES.find(template => template.id === id) ?? null;
}

export function buildAreas(plan: StoredPlan): ViewArea[] {
  const template = templateOf(plan.templateId);
  const hidden = new Set(plan.hidden ?? []);
  const state = plan.steps ?? {};
  const areas: ViewArea[] = [];
  if (template) {
    for (const area of template.areas) {
      const steps = area.steps
        .filter(step => !hidden.has(step.id))
        .map<ViewStep>(step => ({
          id: step.id,
          text: step.text,
          due: state[step.id]?.due ?? step.due,
          done: !!state[step.id]?.done,
          status: statusOf(state[step.id]),
          doneAt: state[step.id]?.doneAt,
          startedAt: state[step.id]?.startedAt,
          note: state[step.id]?.note,
          custom: false,
        }));
      areas.push({ id: area.id, title: area.title, goal: area.goal, steps, custom: false });
    }
  }
  for (const area of plan.areas ?? []) {
    areas.push({ id: area.id, title: area.title, goal: area.goal, steps: [], custom: true });
  }
  for (const step of plan.extra ?? []) {
    const area = areas.find(item => item.id === step.areaId);
    if (!area) continue;
    const stored = state[step.id];
    area.steps.push({
      id: step.id,
      text: step.text,
      due: stored?.due ?? step.due,
      done: !!stored?.done,
      status: statusOf(stored),
      doneAt: stored?.doneAt,
      startedAt: stored?.startedAt,
      note: stored?.note,
      custom: true,
    });
  }
  return areas;
}

export function countOf(steps: ViewStep[]) {
  const done = steps.filter(step => step.done).length;
  const doing = steps.filter(step => step.status === "doing").length;
  const total = steps.length;
  return { done, doing, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
