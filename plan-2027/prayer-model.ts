import { fetchPrayerTimes, PRAYER_CITIES, type PrayerCity } from "../notify/notifications";

/*
 * متابعة الصلوات — نظام واحد بيغذّي حاجتين:
 *   ١) مجال «العبادات» جوّه خطة السنة (٦ بنود، واحد لكل صلاة).
 *   ٢) ويدجت النهاردة في /plan (٦ صلوات بمواعيد المدينة + تقويم شهري).
 * البيانات كلها بتتخزن في حساب المستخدم جوه الخطة، مضغوطة: حرف واحد لكل يوم
 * (base36 من ٠ لـ٣٥ يغطي ٦ بتات) فالسنة كلها ≈ ٣٧٠ بايت بس.
 */

export const PRAYER_SLOTS = [
  { key: "fajr", label: "الفجر", short: "فجر" },
  { key: "duha", label: "الضحى", short: "ضحى" },
  { key: "dhuhr", label: "الظهر", short: "ظهر" },
  { key: "asr", label: "العصر", short: "عصر" },
  { key: "maghrib", label: "المغرب", short: "مغرب" },
  { key: "isha", label: "العشاء", short: "عشاء" },
] as const;

export type PrayerKey = (typeof PRAYER_SLOTS)[number]["key"];
export const PRAYER_COUNT = PRAYER_SLOTS.length;
export const arDigitsSafe = (value: number | string) => String(value).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[Number(d)] ?? d);

export const PRAYER_AREA_ID = "area-worship";
export const PRAYER_AREA_TITLE = "العبادات";
export const PRAYER_AREA_GOAL = "أحافظ على الصلوات الستة كل يوم، والالتزام اليومي هو اللي بيحرّك نسبة المجال.";
export const prayerStepId = (key: PrayerKey) => `worship-${key}`;

export type PrayerSettings = { on: boolean; cityId: string };
export const defaultPrayerSettings = (): PrayerSettings => ({ on: true, cityId: "manzala" });

/** سجلّ الصلوات: سنة → نص فيه حرف لكل يوم من أيام السنة (١ يناير = أول حرف). */
export type PrayerLog = Record<string, string>;

const B36 = "0123456789abcdefghijklmnopqrstuvwxyz";

export function dayOfYear(day: string) {
  const parsed = new Date(`${day}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 1;
  const start = new Date(parsed.getFullYear(), 0, 1);
  return Math.floor((parsed.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function yearOf(day: string) {
  const parsed = new Date(`${day}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear();
}

export function maskOf(log: PrayerLog | undefined, day: string) {
  const raw = log?.[String(yearOf(day))];
  if (!raw) return 0;
  const ch = raw[dayOfYear(day) - 1];
  const value = ch ? B36.indexOf(ch) : 0;
  return value > 0 ? value : 0;
}

export function marksOfDay(log: PrayerLog | undefined, day: string) {
  const mask = maskOf(log, day);
  return PRAYER_SLOTS.map((slot, index) => ({ key: slot.key, done: (mask & (1 << index)) !== 0 }));
}

export function doneCountOfDay(log: PrayerLog | undefined, day: string) {
  const mask = maskOf(log, day);
  let count = 0;
  for (let index = 0; index < PRAYER_COUNT; index += 1) if (mask & (1 << index)) count += 1;
  return count;
}

export function setMark(log: PrayerLog | undefined, day: string, key: PrayerKey, done: boolean): PrayerLog {
  const year = String(yearOf(day));
  const index = PRAYER_SLOTS.findIndex(slot => slot.key === key);
  if (index < 0) return log ?? {};
  const current = log?.[year] ?? "";
  const size = Math.max(current.length, dayOfYear(day));
  const chars = current.padEnd(size, "0").split("");
  const existing = B36.indexOf(chars[dayOfYear(day) - 1] ?? "0");
  let mask = existing > 0 ? existing : 0;
  mask = done ? mask | (1 << index) : mask & ~(1 << index);
  chars[dayOfYear(day) - 1] = B36[mask] ?? "0";
  return { ...(log ?? {}), [year]: chars.join("") };
}

/** نسبة الالتزام في آخر N يوم (بتحسب الأيام اللي عدّت بس، مش أيام المستقبل). */
export function prayerRate(log: PrayerLog | undefined, today: string, days = 30) {
  let marks = 0;
  let considered = 0;
  const base = new Date(`${today}T00:00:00`);
  for (let back = 0; back < days; back += 1) {
    const day = new Date(base.getTime() - back * 86_400_000);
    const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    marks += doneCountOfDay(log, iso);
    considered += PRAYER_COUNT;
  }
  return considered ? Math.round((marks / considered) * 100) : 0;
}

/** تقويم الشهر: مصفوفة أسابيع، كل يوم فيه عدد الصلوات المعلّمة من ٦. */
export function monthGrid(log: PrayerLog | undefined, today: string) {
  const base = new Date(`${today}T00:00:00`);
  const year = base.getFullYear();
  const month = base.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay(); // 0 = الأحد
  const cells: Array<{ day: string; date: number; done: number; isToday: boolean; future: boolean } | null> = [];
  for (let blank = 0; blank < firstWeekday; blank += 1) cells.push(null);
  for (let date = 1; date <= daysInMonth; date += 1) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
    cells.push({
      day: iso,
      date,
      done: doneCountOfDay(log, iso),
      isToday: iso === today,
      future: iso > today,
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: typeof cells[] = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return weeks;
}

export type PrayerClock = { key: PrayerKey; time: string; done: boolean };
export type DayPrayers = { day: string; city: string; times: PrayerClock[] | null; error?: string };

const slotTimeKey: Record<PrayerKey, string> = {
  fajr: "fajr",
  duha: "sunrise",
  dhuhr: "dhuhr",
  asr: "asr",
  maghrib: "maghrib",
  isha: "isha",
};

export function cityOf(cityId: string): PrayerCity {
  return PRAYER_CITIES.find(city => city.id === cityId) ?? PRAYER_CITIES[0];
}

/** مواعيد النهاردة بمواعيد مدينة المستخدم، مع تعليم كل صلاة من السجل. */
export async function loadDayPrayers(settings: PrayerSettings, log: PrayerLog | undefined, day: string, signal?: AbortSignal): Promise<DayPrayers> {
  const city = cityOf(settings.cityId);
  const times = await fetchPrayerTimes(city, day, signal);
  if (!times) return { day, city: city.name, times: null, error: "مش قادر أجيب المواعيد دلوقتي" };
  const marks = marksOfDay(log, day);
  const table = times as unknown as Record<string, string>;
  return {
    day,
    city: city.name,
    times: PRAYER_SLOTS.map(slot => ({
      key: slot.key,
      time: table[slotTimeKey[slot.key]] ?? "",
      done: marks.find(mark => mark.key === slot.key)?.done ?? false,
    })),
  };
}
