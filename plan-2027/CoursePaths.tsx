import { Check, ExternalLink, GraduationCap } from "lucide-react";
import { COURSES, courseProgress, type CourseStates } from "./courses";
import { arDigits } from "./plan-model";

/*
 * كارت مسار الكورسات في /plan: حلقات مرقّمة برابط كل حلقة، وتعليم لكل حلقة.
 * نسبة المسار بتتحدّث فورًا، وبتدخل في نسبة الخطة الكلية.
 */

type Props = {
  states: CourseStates | undefined;
  onToggle: (episodeId: string, done: boolean) => void;
};

export function CoursePaths({ states, onToggle }: Props) {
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
                <small>{arDigits(progress.pct)}٪</small>
              </div>
            </header>
            <div className="ap-course-bar"><i style={{ width: `${progress.pct}%` }}/></div>
            <ul className="ap-course-list">
              {course.episodes.map(episode => {
                const done = !!states?.[episode.id]?.doneAt;
                return (
                  <li key={episode.id} className={`ap-ep ${done ? "is-done" : ""}`}>
                    <div className="ap-ep-top">
                      <span className="ap-ep-num">{arDigits(episode.n)}</span>
                      <button
                        type="button"
                        className="ap-course-check"
                        onClick={() => onToggle(episode.id, !done)}
                        aria-pressed={done}
                        aria-label={`تعليم الحلقة ${episode.n}`}
                        data-testid={`button-course-${episode.id}`}
                      >
                        {done ? <Check size={13}/> : null}
                      </button>
                    </div>
                    <b className="ap-ep-title">{episode.title}</b>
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
