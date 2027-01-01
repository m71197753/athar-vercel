import { PLAN_2027_TEMPLATE, type PlanTemplateArea, type PlanTemplateStep } from "./plan-template-2027";
import { pad } from "./plan-model";

/*
 * «مطلوب مني النهاردة» — مهام يومية من خطة السنة.
 *
 * نوعين مهام:
 *   ١) عادة: خطوة فيها «كل يوم / يوميًا / أسبوعي» بتتحوّل لمهمة متكررة في الفترة بتاعتها
 *      (يومية كل يوم، أسبوعية في يوم ثابت في الأسبوع). دي اللي بتعبّي الأيام.
 *   ٢) محطة: خطوة عليها تاريخ استحقاق بتتقسّم لجلسات صغيرة في آخر ٦ أسابيع قبل التاريخ بس —
 *      مفيش مهمة بتظهر قبل بدايتها الطبيعية.
 *
 * كل يوم بيطلع ١–٣ مهام: الجلسات المستحقة الأول، وبعدها العادات بترتيب ثابت (مش عشوائي).
 * الحالة بتتخزن في الخطة نفسها: taskStates فيه المهام اللي خلصت بس.
 */

export type TaskKind = "habit" | "session";
export type TaskSlot = {
  id: string;
  stepId: string;
  areaId: string;
  area: string;
  kind: TaskKind;
  /** نص المهمة زي ما بيتعرض في بلوك اليوم. */
  text: string;
  /** الخطوة الأصلية اللي المهمة جاية منها. */
  source: string;
  due?: string;
  done: boolean;
  status: "todo" | "doing" | "done";
  doneAt?: string;
  startedAt?: string;
};
export type TaskStates = Record<string, { doneAt?: string; startedAt?: string }>;

const DAY = 86_400_000;
const MAX_PER_DAY = 3;
const SESSION_LEAD_DAYS = 42;

// خطوة الصلاة في «العادات» مش بتتحوّل لمهمة يومية — ويدجت الصلوات هو اللي بيتابعها.
const HIDDEN_STEPS = /^(prayer|worship|habits-19)$/;
const HABIT_DAILY = /(كل يوم|يوميًا|يوميا|أسبوعيًا|اسبوعيا|أسبوعي|اسبوعي)/;
const HABIT_PERIODIC = /(كل شهرين|كل شهر|شهريًا|شهريا)/;
const HABIT_WEEKLY = /(أسبوعي|اسبوعي|أسبوعيًا|اسبوعيا)/;

function startOf(day: string) {
  return new Date(`${day}T00:00:00`);
}

function iso(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(day: string, amount: number) {
  return iso(new Date(startOf(day).getTime() + amount * DAY));
}

function diffDays(from: string, to: string) {
  return Math.round((startOf(to).getTime() - startOf(from).getTime()) / DAY);
}

/** رقم ثابت من معرّف الخطوة — عشان الترتيب والمواعيد ما يتغيروش بين تشغيل وتشغيل. */
function stableIndex(id: string, modulo: number) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) % 100_003;
  return modulo > 0 ? hash % modulo : 0;
}

export type StepPlan = {
  step: PlanTemplateStep;
  area: PlanTemplateArea;
  kind: TaskKind;
  /** أيام الأسبوع للعادات الأسبوعية (0 = الأحد). */
  weekday?: number;
  /** كل كام يوم للعادات الدورية (كل شهرين = ٦٠). */
  everyDays?: number;
  /** أيام الجلسات للمحطات. */
  sessions: string[];
  /** أول يوم تظهر فيه المهمة. */
  startsOn: string;
};

export function buildYearPlan(templateId: string | undefined, year: number): StepPlan[] {
  const template = templateId === PLAN_2027_TEMPLATE.id ? PLAN_2027_TEMPLATE : null;
  if (!template) return [];
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-20`;
  const plans: StepPlan[] = [];

  for (const area of template.areas) {
    // مجال العبادات ليه ويدجته ومتابعته اليومية — مش محتاج مهمة يومية زيادة هنا.
    if (area.id === "worship") continue;
    for (const step of area.steps) {
      if (HIDDEN_STEPS.test(step.id)) continue;
      const periodic = HABIT_PERIODIC.test(step.text) && !HABIT_DAILY.test(step.text);
      if (periodic) {
        plans.push({
          step,
          area,
          kind: "habit",
          everyDays: /شهرين/.test(step.text) ? 60 : 30,
          sessions: [],
          startsOn: step.from && step.from > yearStart ? step.from : yearStart,
        });
        continue;
      }
      const isHabit = HABIT_DAILY.test(step.text);
      if (isHabit) {
        const weekly = HABIT_WEEKLY.test(step.text) && !/كل يوم|يوميًا|يوميا/.test(step.text);
        plans.push({
          step,
          area,
          kind: "habit",
          weekday: weekly ? stableIndex(step.id, 7) : undefined,
          sessions: [],
          startsOn: step.from && step.from > yearStart ? step.from : yearStart,
        });
        continue;
      }
      // محطة: جلسات صغيرة في آخر ٦ أسابيع قبل الاستحقاق، أو موزّعة على السنة لو مفيش تاريخ.
      const due = step.due && step.due <= yearEnd ? step.due : yearEnd;
      const lead = Math.min(SESSION_LEAD_DAYS, Math.max(7, diffDays(yearStart, due)));
      const count = /(١٠٠|٩٠|٣ مشاريع|بورتفوليو|داشبورد|٦ عروض|قناة|مشروع التخرج)/.test(step.text) ? 3 : 2;
      const sessions: string[] = [];
      for (let index = 0; index < count; index += 1) {
        const offset = Math.round((lead * (index + 1)) / (count + 0.5));
        sessions.push(addDays(due, -Math.max(1, lead - offset)));
      }
      plans.push({ step, area, kind: "session", sessions, startsOn: sessions[0] ?? due });
    }
  }
  return plans;
}

export function taskIdOf(stepId: string, suffix: string) {
  return `${stepId}~${suffix}`;
}

function sessionText(step: PlanTemplateStep, index: number, count: number) {
  const part = count > 1 ? ` (جلسة ${index + 1} من ${count})` : "";
  return `${step.text}${part}`;
}

/** مهام يوم معيّن، ١–٣ بس، بترتيب ثابت. */
export function tasksOfDay(
  templateId: string | undefined,
  year: number,
  day: string,
  states: TaskStates | undefined,
): TaskSlot[] {
  const plans = buildYearPlan(templateId, year);
  const due: TaskSlot[] = [];
  const habits: TaskSlot[] = [];
  const weekday = startOf(day).getDay();

  for (const plan of plans) {
    const state = (id: string) => states?.[id];
    if (plan.kind === "habit") {
      if (day < plan.startsOn) continue;
      if (plan.weekday !== undefined && plan.weekday !== weekday) continue;
      if (plan.everyDays) {
        const since = diffDays(plan.startsOn, day);
        if (since < 0 || since % plan.everyDays !== 0) continue;
      }
      const id = taskIdOf(plan.step.id, "habit");
      due.push({
        id,
        stepId: plan.step.id,
        areaId: plan.area.id,
        area: plan.area.title,
        kind: "habit",
        text: plan.step.text,
        source: plan.step.text,
        due: plan.step.due,
        done: !!state(id)?.doneAt,
        status: !state(id)?.doneAt ? (state(id)?.startedAt ? "doing" : "todo") : "done",
        doneAt: state(id)?.doneAt,
        startedAt: state(id)?.startedAt,
      });
      continue;
    }
    plan.sessions.forEach((session, index) => {
      if (session !== day) return;
      const id = taskIdOf(plan.step.id, `s${index + 1}`);
      habits.push({
        id,
        stepId: plan.step.id,
        areaId: plan.area.id,
        area: plan.area.title,
        kind: "session",
        text: sessionText(plan.step, index, plan.sessions.length),
        source: plan.step.text,
        due: plan.step.due,
        done: !!state(id)?.doneAt,
        status: !state(id)?.doneAt ? (state(id)?.startedAt ? "doing" : "todo") : "done",
        doneAt: state(id)?.doneAt,
        startedAt: state(id)?.startedAt,
      });
    });
  }

  // الجلسات المستحقة الأول (الأقرب تاريخًا)، وبعدها العادات بترتيب ثابت — بحد أقصى ٣.
  const sortedHabits = habits.sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || a.id.localeCompare(b.id));
  const sortedDue = due.sort((a, b) => stableIndex(a.id + day, 97) - stableIndex(b.id + day, 97));
  return [...sortedHabits, ...sortedDue].slice(0, MAX_PER_DAY);
}

export function dayProgress(slots: TaskSlot[]) {
  const done = slots.filter(slot => slot.done).length;
  const doing = slots.filter(slot => slot.status === "doing").length;
  return { done, doing, total: slots.length, pct: slots.length ? Math.round((done / slots.length) * 100) : 0 };
}

export function hasOpenTasks(slots: TaskSlot[]) {
  return slots.some(slot => !slot.done);
}
