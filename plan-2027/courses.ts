/*
 * مسار «اتعلم إكسل من الصفر» — ١٨ حلقة من قناة Mohamed Al Assaal (اتعلم مع العسال).
 * كل رابط اتأكد منه (oembed رجّع ٢٠٠ وعنوان مطابق)، والسلسلة كاملة من ١ لـ١٨.
 * المسار بيتخزن في الخطة السنوية كخطوة كمان: تعليم الحلقة بيزوّد نسبة مجال «المهارات».
 */

export type CourseEpisode = { id: string; n: number; title: string; url: string };
export type Course = {
  id: string;
  title: string;
  areaId: string;
  areaTitle: string;
  note: string;
  episodes: CourseEpisode[];
};

const video = (n: number, code: string, title: string): CourseEpisode => ({
  id: `excel-2027-e${n}`,
  n,
  title,
  url: `https://youtu.be/${code}`,
});

export const EXCEL_COURSE: Course = {
  id: "course-excel-2027",
  title: "اتعلم إكسل من الصفر",
  areaId: "skills",
  areaTitle: "المهارات",
  note: "١٨ حلقة قصيرة، كل حلقة من ١٠ لـ٣٠ دقيقة. علّم الحلقة لما تخلصها، والنسبة بتتحرك لوحدها.",
  episodes: [
    video(1, "uRs8_EJqTFo", "أساسيات الخلايا والجداول وتنسيقها"),
    video(2, "XcuXLqLNJCY", "التعامل مع التاريخ ومعادلات أساسية"),
    video(3, "-fQ0dblhHUM", "معادلة SUMIFS"),
    video(4, "KoE-9Ux0AXw", "عمليات حسابية أساسية"),
    video(5, "tVa-KQhcSWA", "التنقية والفلاتر"),
    video(6, "8RQmilwZfWY", "نسخ البيانات بدون تكرار"),
    video(7, "DHcdXd-phx8", "الرسوم البيانية"),
    video(8, "4tMORHaUbZA", "معادلة VLOOKUP"),
    video(9, "cvleNKP29ww", "معادلة SUBTOTAL"),
    video(10, "LS02GT5fvro", "معادلة IF الشرطية"),
    video(11, "b5rD0-KSoR0", "التنسيق الشرطي"),
    video(12, "IM666zAXFtc", "Pivot Tables — الجزء ١"),
    video(13, "qQqv277aA5E", "Pivot Tables — الجزء ٢"),
    video(14, "PsGdCePVsPw", "لوحة تحكم (Dashboard)"),
    video(15, "-E7DxYwek_8", "جمع وطرح التواريخ"),
    video(16, "yurUrEuVmVs", "القوائم المنسدلة"),
    video(17, "esVS2Gz4B90", "الترتيب والفرز"),
    video(18, "hj84DqiuKTU", "تحدي رمضان مع الإكسل"),
  ],
};

export const COURSES: Course[] = [EXCEL_COURSE];

export type CourseStates = Record<string, { doneAt?: string; startedAt?: string }>;

export function courseProgress(states: CourseStates | undefined, course: Course = EXCEL_COURSE) {
  const done = course.episodes.filter(episode => !!states?.[episode.id]?.doneAt).length;
  const doing = course.episodes.filter(episode => !!states?.[episode.id]?.startedAt && !states?.[episode.id]?.doneAt).length;
  const total = course.episodes.length;
  return { done, doing, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
