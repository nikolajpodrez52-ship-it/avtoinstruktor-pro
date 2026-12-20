export type FillPriority = "left" | "away" | "vip";

export const FILL_ORDER: FillPriority[] = ["left", "away", "vip"];

export const FILL_LABEL: Record<FillPriority, string> = {
  left: "Мало занятий осталось",
  away: "Не записан больше недели",
  vip: "VIP",
};

export function normalizeOrder(input: unknown): FillPriority[] {
  const allowed = new Set<FillPriority>(FILL_ORDER);
  const picked = Array.isArray(input)
    ? input.filter((key): key is FillPriority => allowed.has(key as FillPriority))
    : [];
  const unique = [...new Set(picked)];
  for (const key of FILL_ORDER) if (!unique.includes(key)) unique.push(key);
  return unique;
}

export type LessonStatus = "plan" | "done" | "noshow" | "cancel";
export type Theory = "" | "self" | "help" | "fail" | "wait";

export type Student = {
  id: string;
  name: string;
  phone: string;
  pkg: number;
  dur: 60 | 90;
  vip: boolean;
  note: string;
  added: string;
  arch: boolean;
  miss: number;
  try: string;
  card: string;
  th: Theory;
  thd: string;
  /**
   * Completed lessons that are not rows in `lessons`.
   * Old books omit it; that means 0, so the count stays the sum of conducted lessons.
   */
  credit?: number;
};

export type Lesson = {
  id: string;
  sid: string;
  dt: string;
  dur: number;
  route: boolean;
  s: LessonStatus;
};

export type MoneyRow = {
  id: string;
  d: string;
  sum: number;
  sid?: string;
  note?: string;
  t?: "gas" | "pet";
  l?: number;
};

export type Book = {
  students: Student[];
  lessons: Lesson[];
  warn: number;
  rw: number;
  rh: number;
  rate: number;
  rc: number;
  fuel: MoneyRow[];
  wash: MoneyRow[];
  extra: MoneyRow[];
  odo: { current: number; lastService: number; interval: number; logs: { date: string; km: number; delta: number }[] };
  planner: {
    target: number;
    daysOff: number;
    duration: number;
    extra: number;
    fuel: number;
    lessonsPerStudent: number;
    tax: number;
  };
  fill: { from: string; until: string; weekends: boolean; order: FillPriority[] };
  updatedAt: string;
};

export type SyncedBook = { revision: number; book: Book };

const text = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown, fallback = 0) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export function emptyBook(now = new Date().toISOString()): Book {
  return {
    students: [],
    lessons: [],
    warn: 7,
    rw: 180,
    rh: 120,
    rate: 666,
    rc: 2,
    fuel: [],
    wash: [],
    extra: [],
    odo: { current: 0, lastService: 0, interval: 10000, logs: [] },
    planner: { target: 100000, daysOff: 8, duration: 60, extra: 0, fuel: 10000, lessonsPerStudent: 8, tax: 6 },
    fill: { from: "07:00", until: "20:00", weekends: false, order: [...FILL_ORDER] },
    updatedAt: now,
  };
}

function theory(v: unknown): Theory {
  return v === "self" || v === "help" || v === "fail" || v === "wait" ? v : "";
}

export function sanitizeBook(input: unknown): Book {
  const raw = input && typeof input === "object" ? (input as Partial<Book>) : {};
  const base = emptyBook(text(raw.updatedAt) || new Date(0).toISOString());
  const students = Array.isArray(raw.students) ? raw.students : [];
  const lessons = Array.isArray(raw.lessons) ? raw.lessons : [];
  const row = (item: MoneyRow): MoneyRow => ({
    id: text(item.id) || crypto.randomUUID(),
    d: text(item.d).slice(0, 10),
    sum: num(item.sum),
    sid: text(item.sid),
    note: text(item.note).slice(0, 200),
    t: item.t === "gas" ? "gas" : item.t === "pet" ? "pet" : undefined,
    l: num(item.l),
  });
  return {
    ...base,
    warn: 7,
    rw: Math.max(30, num(raw.rw, 180)),
    rh: Math.max(30, num(raw.rh, 120)),
    rate: Math.max(1, num(raw.rate, 666)),
    rc: Math.max(1, num(raw.rc, 2)),
    students: students.slice(0, 400).map((s) => ({
      id: text(s.id) || crypto.randomUUID(),
      name: text(s.name).slice(0, 80),
      phone: text(s.phone).slice(0, 24),
      pkg: Math.max(0, num(s.pkg, 21)),
      dur: s.dur === 90 ? 90 : 60,
      vip: Boolean(s.vip),
      note: text(s.note).slice(0, 500),
      added: text(s.added) || new Date().toISOString(),
      arch: Boolean(s.arch),
      miss: Math.max(0, num(s.miss)),
      try: text(s.try),
      card: text(s.card).slice(0, 10),
      th: theory(s.th),
      thd: text(s.thd),
      credit: num(s.credit, 0),
    })),
    lessons: lessons.slice(0, 4000).map((l) => ({
      id: text(l.id) || crypto.randomUUID(),
      sid: text(l.sid),
      dt: text(l.dt).slice(0, 16),
      dur: Math.max(30, num(l.dur, 60)),
      route: Boolean(l.route),
      s: l.s === "done" || l.s === "noshow" || l.s === "cancel" ? l.s : "plan",
    })),
    fuel: (Array.isArray(raw.fuel) ? raw.fuel : []).slice(0, 400).map(row),
    wash: (Array.isArray(raw.wash) ? raw.wash : []).slice(0, 400).map(row),
    extra: (Array.isArray(raw.extra) ? raw.extra : []).slice(0, 400).map(row),
    odo: {
      current: num(raw.odo?.current),
      lastService: num(raw.odo?.lastService),
      interval: Math.max(1000, num(raw.odo?.interval, 10000)),
      logs: (raw.odo?.logs ?? []).slice(0, 80).map((log) => ({
        date: text(log.date).slice(0, 10),
        km: num(log.km),
        delta: num(log.delta),
      })),
    },
    planner: {
      target: num(raw.planner?.target, 100000),
      daysOff: num(raw.planner?.daysOff, 8),
      duration: Math.max(15, num(raw.planner?.duration, 60)),
      extra: num(raw.planner?.extra),
      fuel: num(raw.planner?.fuel, 10000),
      lessonsPerStudent: Math.max(1, num(raw.planner?.lessonsPerStudent, 8)),
      tax: Math.min(100, num(raw.planner?.tax, 6)),
    },
    fill: {
      from: /^\d{2}:\d{2}$/.test(text(raw.fill?.from)) ? text(raw.fill?.from) : "07:00",
      until: /^\d{2}:\d{2}$/.test(text(raw.fill?.until)) ? text(raw.fill?.until) : "20:00",
      weekends: Boolean(raw.fill?.weekends),
      order: normalizeOrder(raw.fill?.order),
    },
    updatedAt: text(raw.updatedAt) || new Date(0).toISOString(),
  };
}

export function localWins(local: Book, remote: Book) {
  return Date.parse(local.updatedAt) > Date.parse(remote.updatedAt);
}

export const THEORY: Record<Theory, string> = {
  "": "не спрашивал",
  self: "сдал сам",
  help: "сдал с помощью",
  fail: "не сдал",
  wait: "ещё не сдавал",
};

export function pad(n: number) {
  return String(n).padStart(2, "0");
}
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function weekday(iso: string) {
  return new Date(iso + "T12:00:00").getDay();
}
export function weekStart(iso: string) {
  return addDays(iso, -((weekday(iso) + 6) % 7));
}
/** Same characters on the server and the first client render. The real date is filled in after mount. */
export const HEADER_DAY_PLACEHOLDER = "\u00a0";

export function headerDayLabel(localLongDay: string | null | undefined): string {
  return localLongDay ? localLongDay : HEADER_DAY_PLACEHOLDER;
}

export function longDay(iso: string) {
  const t = new Date(iso + "T12:00:00").toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
export function shortDate(iso: string) {
  return new Date(iso + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}
export function rub(n: number) {
  return Math.round(n).toLocaleString("ru-RU") + " ₽";
}
export function hm(mins: number) {
  return pad(Math.floor(mins / 60)) + ":" + pad(mins % 60);
}
export function toMins(hhmm: string) {
  return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
}
export function routeMinutes(book: Book, iso: string) {
  const day = weekday(iso);
  return day === 0 || day === 6 ? book.rh : book.rw;
}
export function weight(book: Book, lesson: Lesson) {
  return lesson.route ? book.rc : 1;
}

export function completedWeight(book: Book, studentId: string) {
  return book.lessons
    .filter((lesson) => lesson.sid === studentId && lesson.s === "done")
    .reduce((sum, lesson) => sum + weight(book, lesson), 0);
}

export type StudentInfo = {
  n: number;
  last: string;
  nxt: string;
  left: number;
  days: number;
  ns: number;
  fin: boolean;
  low: boolean;
  away: boolean;
  mute: boolean;
  card: boolean;
  th: boolean;
};

export function studentInfo(book: Book, student: Student, now = Date.now()): StudentInfo {
  const lessons = book.lessons.filter((l) => l.sid === student.id);
  const done = lessons.filter((l) => l.s === "done");
  const last = done.map((l) => l.dt).sort().at(-1) ?? "";
  const nxt = lessons
    .filter((l) => l.s === "plan" && l.dt >= new Date(now).toISOString().slice(0, 16))
    .map((l) => l.dt)
    .sort()[0] ?? "";
  const n = completedWeight(book, student.id) + (Number.isFinite(student.credit) ? student.credit ?? 0 : 0);
  const days = Math.floor((now - new Date(last || student.added).getTime()) / 86400000);
  const left = student.pkg - n;
  const fin = student.pkg > 0 && left <= 0;
  return {
    n,
    last,
    nxt,
    left,
    days,
    ns: lessons.filter((l) => l.s === "noshow").length,
    fin,
    low: student.pkg > 0 && left > 0 && left <= 3,
    away: !nxt && !fin && days >= book.warn,
    mute: student.miss > 0,
    card: fin && !student.card,
    th: fin && days >= 14 && (!student.th || (student.th === "wait" && days >= 14)),
  };
}

export function earn(book: Book, from: string, to: string) {
  const inside = (d: string) => d >= from && d < to;
  const counted = (status: LessonStatus) =>
    book.lessons
      .filter((l) => l.s === status && inside(l.dt.slice(0, 10)))
      .reduce((sum, l) => sum + weight(book, l), 0);
  const sumOf = (rows: MoneyRow[]) => rows.filter((e) => inside(e.d)).reduce((p, e) => p + e.sum, 0);
  const nl = counted("done");
  const np = counted("plan");
  const les = nl * book.rate;
  const exs = sumOf(book.extra);
  const fus = sumOf(book.fuel);
  const wa = sumOf(book.wash);
  return {
    nl,
    np,
    les,
    pot: np * book.rate,
    exn: book.extra.filter((e) => inside(e.d)).length,
    exs,
    fun: book.fuel.filter((e) => inside(e.d)).length,
    fus,
    wa,
    inc: les + exs,
    net: les + exs - fus - wa,
  };
}

export function planMonth(book: Book) {
  const p = book.planner;
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  let weekdays = 0;
  for (let d = 1; d <= end.getDate(); d++) {
    const wd = new Date(now.getFullYear(), now.getMonth(), d).getDay();
    if (wd !== 0 && wd !== 6) weekdays += 1;
  }
  const available = Math.max(1, weekdays - Math.max(0, p.daysOff));
  const tax = Math.min(100, Math.max(0, p.tax)) / 100;
  const need = Math.max(0, p.target / (1 - tax || 1) + p.fuel - p.extra);
  const lessons = Math.ceil(need / Math.max(1, book.rate));
  const start = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  const next = `${now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear()}-${pad(((now.getMonth() + 1) % 12) + 1)}-01`;
  const actual = earn(book, start, next);
  const net = Math.max(0, (actual.inc - actual.fus - actual.wa) * (1 - tax));
  return {
    available,
    lessons,
    hours: (lessons * p.duration) / 60,
    students: Math.ceil(lessons / Math.max(1, p.lessonsPerStudent)),
    daily: lessons / available,
    net,
    remain: Math.max(0, p.target - net),
    pct: p.target > 0 ? Math.min(100, (net / p.target) * 100) : 0,
  };
}

function priorityRank(
  item: { student: Student; info: StudentInfo },
  key: FillPriority,
) {
  if (key === "left") return item.student.pkg > 0 ? item.info.left : 999;
  if (key === "away") return item.info.away ? 0 : 1;
  return item.student.vip ? 0 : 1;
}

function busy(lessons: Lesson[], date: string) {
  return lessons
    .filter((lesson) => lesson.s !== "cancel" && lesson.dt.startsWith(date))
    .map((lesson) => {
      const start = toMins(lesson.dt.slice(11, 16));
      return [start, start + lesson.dur] as const;
    });
}

function fits(blocks: readonly (readonly [number, number])[], start: number, dur: number) {
  return blocks.every(([a, b]) => start >= b || start + dur <= a);
}

/** Fill free slots with students who still have lessons left. One lesson per student per day. */
export function suggestLessons(
  book: Book,
  dates: string[],
  opts: { from: string; until: string; perDay?: number; order?: FillPriority[] },
): Lesson[] {
  const fromRaw = toMins(opts.from);
  const untilRaw = toMins(opts.until);
  const from = Number.isFinite(fromRaw) ? Math.max(7 * 60, Math.ceil(fromRaw / 30) * 30) : 7 * 60;
  const until = Number.isFinite(untilRaw) ? Math.min(20 * 60, untilRaw) : 20 * 60;
  const perDay = opts.perDay ?? 1;
  const added: Lesson[] = [];
  const budget = new Map<string, number>();
  for (const student of book.students) {
    if (student.arch) continue;
    const info = studentInfo(book, student);
    if (student.pkg > 0 && info.left <= 0) continue;
    const planned = book.lessons
      .filter((lesson) => lesson.sid === student.id && lesson.s === "plan")
      .reduce((sum, lesson) => sum + weight(book, lesson), 0);
    budget.set(student.id, student.pkg > 0 ? Math.max(0, info.left - planned) : 40);
  }
  const order = normalizeOrder(opts.order);
  const queue = book.students
    .filter((student) => (budget.get(student.id) ?? 0) > 0)
    .map((student) => ({ student, info: studentInfo(book, student) }))
    .sort((a, b) => {
      for (const key of order) {
        const diff = priorityRank(a, key) - priorityRank(b, key);
        if (diff) return diff;
      }
      return a.student.name.localeCompare(b.student.name, "ru");
    });

  for (const date of dates) {
    const blocks = busy([...book.lessons, ...added], date);
    const used = new Map<string, number>();
    for (let start = from; start + 30 <= until; start += 30) {
      const next = queue.find(({ student }) => {
        const left = budget.get(student.id) ?? 0;
        const todayCount = (used.get(student.id) ?? 0);
        const dur = student.dur;
        return left > 0 && todayCount < perDay && start + dur <= until && fits(blocks, start, dur);
      });
      if (!next) continue;
      const dur = next.student.dur;
      if (!fits(blocks, start, dur)) continue;
      added.push({
        id: crypto.randomUUID(),
        sid: next.student.id,
        dt: `${date}T${hm(start)}`,
        dur,
        route: false,
        s: "plan",
      });
      blocks.push([start, start + dur]);
      used.set(next.student.id, (used.get(next.student.id) ?? 0) + 1);
      budget.set(next.student.id, (budget.get(next.student.id) ?? 1) - 1);
    }
  }
  return added;
}
