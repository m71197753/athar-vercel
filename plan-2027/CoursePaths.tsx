import { Link } from "wouter";
import { Check, CircleDot, ExternalLink, GraduationCap } from "lucide-react";
import { COURSES, courseProgress, type CourseStates } from "./courses";
import { arDigits } from "./plan-model";

/*
 * كارت مسار الكورسات في /plan: حلقات مرقّمة برابط كل حلقة، وتعليم لكل حلقة.
 * نسبة المسار بتتحدّث فورًا، وبتدخل في نسبة الخطة الكلية.
 */

type Props = {
  states: CourseStates | undefined;
  onCycle: (episodeId: string) => void;
};

export function CoursePaths({ states, onCycle }: Props) {
  return (
    <section className="ap-courses" aria-label="مسارات الكورسات" data-testid="plan-courses">
      {COURSES.map(course => {
        const progress = courseProgress(states, course);
        return (
          <article key={course.id} className="ap-course">
            <header className="ap-course-head">
              <span className="ap-course-mark"><GraduationCap size={18}/></span>
              <div className="ap-course-titles">
                <b>{course.title}</b>
                <small>{course.areaTitle} · {course.note}</small>
              </div>
              <div className="ap-course-pct">
                <b>{arDigits(progress.done)} من {arDigits(progress.total)}</b>
                <small>{arDigits(progress.pct)}٪{progress.doing ? ` · ${arDigits(progress.doing)} بدأت` : ""}</small>
              </div>
            </header>
            <div className="ap-course-bar"><i style={{ width: `${progress.pct}%` }}/></div>
            <ul className="ap-course-list">
              {course.episodes.map(episode => {
                const state = states?.[episode.id];
                const done = !!state?.doneAt;
                const doing = !done && !!state?.startedAt;
                return (
                  <li key={episode.id} className={`ap-ep ${done ? "is-done" : ""} ${doing ? "is-doing" : ""}`}>
                    <div className="ap-ep-top">
                      <span className="ap-ep-num">{arDigits(episode.n)}</span>
                      <button
                        type="button"
                        className="ap-course-check"
                        onClick={() => onCycle(episode.id)}
                        data-status={done ? "done" : doing ? "doing" : "todo"}
                        aria-label={`حالة الحلقة ${episode.n}`}
                        title={done ? "خلصت" : doing ? "بدأت" : "لسه ما بدأتش"}
                        data-testid={`button-course-${episode.id}`}
                      >
                        {done ? <Check size={13}/> : doing ? <CircleDot size={13}/> : null}
                      </button>
                    </div>
                    <Link href={`/task/episode/${encodeURIComponent(episode.id)}`} className="ap-ep-title" data-testid={`link-course-${episode.id}`}>{episode.title}</Link>
                    <a href={episode.url} target="_blank" rel="noreferrer" className="ap-course-link">
                      افتح الحلقة <ExternalLink size={12}/>
                    </a>
                  </li>
                );
              })}
            </ul>
          </article>
        );
      })}
    </section>
  );
}
