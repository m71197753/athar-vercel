import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/react";
import { Link, useParams } from "wouter";
import { ArrowRight, Check, CircleDot, Clock3, ExternalLink, LoaderCircle, Target } from "lucide-react";
import {
  PLAN_META_KEY, arDigits, buildAreas, formatDue, localToday, nextStatus, readPlan, statusOf,
  type StoredPlan, type TaskStatus,
} from "./plan-model";
import { EXCEL_COURSE } from "./courses";
import { tasksOfDay } from "./daily-tasks";
import "./annual-plan.css";

/*
 * صفحة المهمة: أي كارت (خطوة في الخطة، مهمة يومية، أو حلقة كورس) بيفتح هنا.
 * بتعرض المهمة ومجالها وموعدها، و«المطلوب» بشكل عملي قصير، والحالة تتغير من هنا
 * وتتحفظ في حساب المستخدم، وزرار رجوع للخطة.
 */

type Resolved = {
  id: string;
  kind: "step" | "day" | "episode";
  title: string;
  area: string;
  due?: string;
  note?: string;
  link?: string;
  status: TaskStatus;
};

/** «المطلوب» من نص الخطوة: خطوات تنفيذ قصيرة عملية، من غير اختراع أرقام. */
export function requiredFor(text: string): string[] {
  const items: string[] = [];
  const t = text.trim();
  if (/(أذاكر|مذاكرة|مراجعة|أدرس)/.test(t)) {
    items.push("حدد المادة أو الجزء اللي هتذاكره في الجلسة دي.");
    items.push("اقفل المشتتات (الموبايل صامت) وابدأ بجلسة ٥٠ دقيقة.");
    items.push("بعد كل جلسة اكتب سطر: إيه اللي فهمته، وإيه اللي محتاج ترجع له.");
  } else if (/(أسلّم|تسليم|أقدم|مناقشة|عرض)/.test(t)) {
    items.push("اكتب قايمة بالمطلوب تسليمه بالظبط (ملف، عرض، كود).");
    items.push("جهّز نسخة أولية كاملة قبل الموعد بيوم على الأقل.");
    items.push("راجعها مع حد تاني وخد ملاحظاته، وبعدين سلّم.");
  } else if (/(أحل|حل|مسائل|استعلام|تمارين)/.test(t)) {
    items.push("اختار مجموعة مسائل واحدة النهاردة بس.");
    items.push("حل الأولى بمساعدة، والباقي لوحدك.");
    items.push("سجّل أي مسألة غلطت فيها وارجع لها بكرة.");
  } else if (/(أعمل|اعمل|أبني|أصمم|مشروع|داشبورد|بورتفوليو)/.test(t)) {
    items.push("قسّم الشغل لجزء صغير يخلص في جلسة واحدة.");
    items.push("ابدأ بالجزء اللي بيوقف الباقي (البيانات أو الهيكل).");
    items.push("خلّص جزء واحد كامل واختبره قبل ما تبدأ اللي بعده.");
  } else if (/(أقرأ|قراءة|كتاب)/.test(t)) {
    items.push("حدد الصفحات أو الفصل اللي هتقرأه النهاردة.");
    items.push("اقرأ من غير ما تفتح أي حاجة تانية.");
    items.push("اكتب ٣ سطور عن أهم فكرة.");
  } else if (/(أتواصل|مكالمة|تحديث|رسالة|أكلم)/.test(t)) {
    items.push("اكتب في سطرين إيه اللي عايز توصله.");
    items.push("ابعت الرسالة أو اعمل المكالمة في نفس اليوم.");
    items.push("سجّل رد الطرف التاني والخطوة اللي بعدها.");
  } else if (/(أصلي|صلاة|الفجر|الظهر|العصر|المغرب|العشاء|الضحى)/.test(t)) {
    items.push("علّم الصلاة في ويدجت الصلوات أول ما تصليها.");
    items.push("لو فاتتك في وقتها، صلّيها وعلّمها برضه.");
  } else if (/(أوفر|أدخر|فلوس|مبلغ|محفظة)/.test(t)) {
    items.push("حدد المبلغ اللي هتحوّله النهاردة.");
    items.push("حوّله للمحفظة المنفصلة فورًا قبل أي مصروف.");
    items.push("سجّل المبلغ في مكان واحد تعرف ترجع له.");
  } else {
    items.push("اقرأ الخطوة وحدد أصغر جزء تقدر تعمله النهاردة.");
    items.push("خصص له وقت في يومك وابدأ فيه فعلًا.");
    items.push("سجّل ملاحظة باللي اتعمل، وعلّمها خلصت لما تخلص.");
  }
  if (!/^(أصلي|صلاة)/.test(t)) items.push("المعيار: الخطوة تخلص لما الناتج يكون جاهز ومكتوب، مش لما تحس إنك قرّبت.");
  return items;
}

export function TaskPage() {
  const params = useParams<{ kind: string; id: string }>();
  const { isLoaded, user } = useUser();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<null | "ok" | "error">(null);
  const kind = (params.kind === "episode" ? "episode" : params.kind === "day" ? "day" : "step") as Resolved["kind"];
  const rawId = decodeURIComponent(params.id ?? "");

  const plan = useMemo<StoredPlan | null>(() => (isLoaded ? readPlan(user?.unsafeMetadata) : null), [isLoaded, user?.unsafeMetadata]);
  const today = useMemo(localToday, []);

  const resolved = useMemo<Resolved | null>(() => {
    if (!plan) return null;
    if (kind === "episode") {
      const episode = EXCEL_COURSE.episodes.find(item => item.id === rawId);
      if (!episode) return null;
      return {
        id: episode.id,
        kind,
        title: `الحلقة ${episode.n}: ${episode.title}`,
        area: EXCEL_COURSE.areaTitle,
        note: EXCEL_COURSE.note,
        link: episode.url,
        status: statusOf(plan.courses?.[episode.id]),
      };
    }
    if (kind === "day") {
      const stepId = rawId.split("~")[0];
      const slot = tasksOfDay(plan.templateId, plan.year, today, plan.taskStates).find(task => task.id === rawId);
      const area = buildAreas(plan).find(item => item.steps.some(step => step.id === stepId));
      return {
        id: rawId,
        kind,
        title: slot?.text ?? area?.steps.find(step => step.id === stepId)?.text ?? "مهمة اليوم",
        area: area?.title ?? "خطتي السنوية",
        due: slot?.due ?? area?.steps.find(step => step.id === stepId)?.due,
        status: statusOf(plan.taskStates?.[rawId]),
      };
    }
    const area = buildAreas(plan).find(item => item.steps.some(step => step.id === rawId));
    const step = area?.steps.find(item => item.id === rawId);
    if (!step) return null;
    return {
      id: step.id,
      kind,
      title: step.text,
      area: area?.title ?? "",
      due: step.due,
      note: step.note,
      status: step.status,
    };
  }, [plan, kind, rawId, today]);

  const setStatus = useCallback(async (target: TaskStatus) => {
    if (!user || !resolved) return;
    const current = user.unsafeMetadata ?? {};
    const stored = readPlan(current);
    const next: StoredPlan = { ...stored };
    const stamp = new Date().toISOString();
    if (resolved.kind === "episode") {
      const courses = { ...(stored.courses ?? {}) };
      if (target === "todo") delete courses[resolved.id];
      else courses[resolved.id] = { doneAt: target === "done" ? stamp : undefined, startedAt: target === "doing" ? stamp : courses[resolved.id]?.startedAt };
      next.courses = courses;
    } else if (resolved.kind === "day") {
      const states = { ...(stored.taskStates ?? {}) };
      if (target === "todo") delete states[resolved.id];
      else states[resolved.id] = { doneAt: target === "done" ? stamp : undefined, startedAt: target === "doing" ? stamp : states[resolved.id]?.startedAt };
      next.taskStates = states;
    } else {
      const states = { ...(stored.steps ?? {}) };
      const previous = states[resolved.id] ?? {};
      states[resolved.id] = {
        ...previous,
        done: target === "done",
        doneAt: target === "done" ? localToday() : undefined,
        startedAt: target === "todo" ? undefined : previous.startedAt ?? stamp,
      };
      next.steps = states;
    }
    next.updatedAt = stamp;
    setSaving(true);
    setSaved(null);
    try {
      await user.update({ unsafeMetadata: { ...current, [PLAN_META_KEY]: next } });
      setSaved("ok");
    } catch {
      setSaved("error");
    } finally {
      setSaving(false);
    }
  }, [user, resolved]);

  if (!isLoaded || !plan) {
    return <main className="annual-plan" dir="rtl"><div className="ap-state"><LoaderCircle size={22} className="ap-spin"/><b>بنجهّز المهمة…</b></div></main>;
  }

  if (!resolved) {
    return (
      <main className="annual-plan" dir="rtl">
        <div className="ap-state"><b>المهمة دي مش موجودة في خطتك.</b><Link href="/plan" className="ap-primary">ارجع للخطة</Link></div>
      </main>
    );
  }

  const steps = resolved.kind === "episode"
    ? [
        "اتفرج على الحلقة للآخر من غير ما تفتح حاجة تانية جنبها.",
        "طبّق اللي فيها على ملف إكسل فاضي قبل ما تقفل الحلقة.",
        "اكتب سطرين: أهم حاجة اتعلمتها، وحاجة واحدة هتستخدمها في شغلك.",
        "علّم الحلقة «خلصت» عشان نسبة المسار تتحرك.",
      ]
    : requiredFor(resolved.title);

  return (
    <main className="annual-plan" dir="rtl">
      <header className="ap-hero ap-task-hero">
        <div className="ap-hero-mark"><Target size={26}/></div>
        <div className="ap-hero-copy">
          <span className="ap-eyebrow">{resolved.area} · {resolved.kind === "episode" ? "حلقة كورس" : resolved.kind === "day" ? "مهمة اليوم" : "خطوة في خطتك"}</span>
          <h1>{resolved.title}</h1>
          <p>
            {resolved.due ? `الموعد المستهدف: ${formatDue(resolved.due)}` : "مفيش تاريخ مستهدف — خليها في يومك القريب."}
            {resolved.note ? ` · ${resolved.note}` : ""}
          </p>
        </div>
      </header>

      <section className="ap-task-block">
        <h2>المطلوب</h2>
        <ul className="ap-task-required">
          {steps.map((line, index) => (
            <li key={index}><span>{arDigits(index + 1)}</span><p>{line}</p></li>
          ))}
        </ul>
        {resolved.link && (
          <a href={resolved.link} target="_blank" rel="noreferrer" className="ap-primary ap-task-link">
            <ExternalLink size={15}/> افتح الحلقة
          </a>
        )}
      </section>

      <section className="ap-task-block">
        <h2>حالتها</h2>
        <div className="ap-task-status" role="group" aria-label="حالة المهمة">
          <button type="button" className={resolved.status === "todo" ? "is-active" : ""} onClick={() => void setStatus("todo")} disabled={saving} data-testid="button-task-todo">لسه ما بدأتش</button>
          <button type="button" className={resolved.status === "doing" ? "is-active is-doing" : ""} onClick={() => void setStatus("doing")} disabled={saving} data-testid="button-task-doing"><CircleDot size={14}/> بدأت</button>
          <button type="button" className={resolved.status === "done" ? "is-active is-done" : ""} onClick={() => void setStatus("done")} disabled={saving} data-testid="button-task-done"><Check size={14}/> خلصت</button>
        </div>
        {saving && <p className="ap-task-saved"><LoaderCircle size={13} className="ap-spin"/> بنحفظ…</p>}
        {saved === "ok" && <p className="ap-task-saved"><Check size={13}/> الحالة اتحفظت في حسابك.</p>}
        {saved === "error" && <p className="ap-task-saved ap-task-error">الحفظ ما نجحش. جرّب تاني.</p>}
      </section>

      <div className="ap-task-foot">
        <Link href="/plan" className="ap-secondary"><ArrowRight size={15}/> ارجع للخطة</Link>
        <span className="ap-task-hint"><Clock3 size={13}/> كل حاجة محفوظة في حسابك، مفيش خدمة مدفوعة.</span>
      </div>
    </main>
  );
}
