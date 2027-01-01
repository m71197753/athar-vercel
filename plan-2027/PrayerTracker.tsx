import { useEffect, useMemo, useState } from "react";
import { Check, LoaderCircle, Moon, Sun } from "lucide-react";
import { PRAYER_CITIES } from "../notify/notifications";
import {
  PRAYER_SLOTS, arDigitsSafe, doneCountOfDay, loadDayPrayers, marksOfDay, monthGrid, prayerRate,
  type PrayerKey, type PrayerLog, type PrayerSettings,
} from "./prayer-model";

/*
 * ويدجت الصلوات في /plan: مواعيد النهاردة بمدينة المستخدم، وتعليم لكل صلاة،
 * وتقويم الشهر. نفس البيانات اللي بتغذّي مجال «العبادات» جوّه الخطة.
 */

type Props = {
  log: PrayerLog | undefined;
  settings: PrayerSettings;
  today: string;
  onMark: (key: PrayerKey, done: boolean) => void;
  onCity: (cityId: string) => void;
  onToggleOn: (on: boolean) => void;
};

const WEEKDAYS = ["أحد", "اثن", "ثلا", "أرب", "خمي", "جمع", "سبت"];

export function PrayerTracker({ log, settings, today, onMark, onCity, onToggleOn }: Props) {
  const [times, setTimes] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!settings.on) return;
    let alive = true;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    loadDayPrayers(settings, log, today, controller.signal)
      .then(result => {
        if (!alive) return;
        if (!result.times) { setError(result.error ?? "مش قادر أجيب المواعيد"); setTimes(null); return; }
        const table: Record<string, string> = {};
        for (const item of result.times) table[item.key] = item.time;
        setTimes(table);
      })
      .catch(() => { if (alive) setError("مش قادر أجيب المواعيد دلوقتي"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; controller.abort(); };
    // المواعيد بتتغير مع اليوم والمدينة بس — مش مع كل تعليم
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.on, settings.cityId, today]);

  const doneToday = doneCountOfDay(log, today);
  const rate = useMemo(() => prayerRate(log, today, 30), [log, today]);
  const weeks = useMemo(() => monthGrid(log, today), [log, today]);
  const cityName = PRAYER_CITIES.find(city => city.id === settings.cityId)?.name ?? PRAYER_CITIES[0].name;
  const monthName = new Date(`${today}T00:00:00`).toLocaleDateString("ar-EG", { month: "long", year: "numeric" });

  return (
    <section className="ap-prayer" aria-label="متابعة الصلوات" data-testid="plan-prayer-tracker">
      <header className="ap-prayer-head">
        <div className="ap-prayer-title">
          <span className="ap-prayer-mark"><Moon size={18}/></span>
          <div>
            <b>صلوات النهاردة</b>
            <small>{cityName} · {arDigitsSafe(doneToday)} من {arDigitsSafe(PRAYER_SLOTS.length)} · آخر ٣٠ يوم {arDigitsSafe(rate)}٪</small>
          </div>
        </div>
        <div className="ap-prayer-tools">
          <select
            className="ap-prayer-city"
            value={settings.cityId}
            onChange={event => onCity(event.target.value)}
            aria-label="مدينتك"
          >
            {PRAYER_CITIES.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
          </select>
          <button
            type="button"
            className={`ap-prayer-switch ${settings.on ? "is-on" : ""}`}
            onClick={() => onToggleOn(!settings.on)}
            aria-pressed={settings.on}
          >
            {settings.on ? "متابعة الصلوات شغالة" : "متابعة الصلوات مقفولة"}
          </button>
        </div>
      </header>

      {settings.on && (
        <>
          <div className="ap-prayer-slots">
            {PRAYER_SLOTS.map((slot, index) => {
              const done = marksOfDay(log, today).find(mark => mark.key === slot.key)?.done ?? false;
              const time = times?.[slot.key] ?? "";
              return (
                <button
                  key={slot.key}
                  type="button"
                  className={`ap-prayer-slot ${done ? "is-done" : ""}`}
                  onClick={() => onMark(slot.key, !done)}
                  data-testid={`prayer-slot-${slot.key}`}
                  aria-pressed={done}
                >
                  <span className="ap-prayer-check">{done ? <Check size={14}/> : <Sun size={14}/>}</span>
                  <b>{slot.label}</b>
                  <small>{time ? time : loading ? "…" : "—"}</small>
                  <em>{arDigitsSafe(index + 1)}</em>
                </button>
              );
            })}
          </div>
          {error && <p className="ap-prayer-error">{error} — تقدر تعلّم برضه، والمواعيد هتيجي لوحدها بعدين.</p>}
          {loading && !times && <p className="ap-prayer-loading"><LoaderCircle size={14} className="ap-spin"/> بجيب مواعيد {cityName}…</p>}

          <div className="ap-prayer-calendar">
            <div className="ap-prayer-cal-head">
              <b>{monthName}</b>
              <small>كل يوم بيوضّح عدد الصلوات المعلّمة</small>
            </div>
            <div className="ap-prayer-grid">
              {WEEKDAYS.map(day => <span key={day} className="ap-prayer-weekday">{day}</span>)}
              {weeks.flat().map((cell, index) => (
                cell ? (
                  <span
                    key={cell.day}
                    className={`ap-prayer-day ${cell.isToday ? "is-today" : ""} ${cell.future ? "is-future" : ""} lvl-${cell.done}`}
                    title={`${cell.day} — ${cell.done} من ${PRAYER_SLOTS.length}`}
                  >
                    {arDigitsSafe(cell.date)}
                  </span>
                ) : <span key={`blank-${index}`} className="ap-prayer-day is-blank"/>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

