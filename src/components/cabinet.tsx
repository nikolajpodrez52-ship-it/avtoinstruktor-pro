import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Car,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  Sun,
  Users,
  Wallet,
} from "lucide-react";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  THEORY,
  FILL_LABEL,
  FILL_ORDER,
  addDays,
  earn,
  completedWeight,
  emptyBook,
  headerDayLabel,
  HEADER_DAY_PLACEHOLDER,
  hm,
  longDay,
  planMonth,
  routeMinutes,
  rub,
  sanitizeBook,
  shortDate,
  studentInfo,
  suggestLessons,
  today,
  toMins,
  weekStart,
  weekday,
  type Book,
  type FillPriority,
  type Lesson,
  type Theory,
} from "@/lib/book";
import { commitDraftNumber, parseDraftNumber } from "@/lib/draft-number";
import { isShareAbort } from "@/lib/share-error";
import { parseStudentEdit } from "@/lib/student-edit";
import { hydrateLocalBook, reconcile, saveLocalBook } from "@/lib/sync-store";
import { askReminders, initMonitoring, initPush, pushAppEnabled, remind, sentryEnabled } from "@/lib/monitor";

type Tab = "home" | "day" | "people" | "money" | "more";
type Filter = "all" | "away" | "mute" | "low";
type Sheet =
  | { mode: "lesson"; id: string; sid: string; date: string; time: string; dur: number; route: boolean }
  | null;

const SLOTS = Array.from({ length: 27 }, (_, i) => 7 * 60 + i * 30);

function tel(phone: string) {
  return "tel:" + phone.replace(/[^\d+]/g, "");
}
function sms(phone: string, body: string) {
  const n = phone.replace(/[^\d+]/g, "");
  const sep = /iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?";
  return `sms:${n}${sep}body=${encodeURIComponent(body)}`;
}

export function Cabinet() {
  const { user, isPending } = useCurrentUserState();
  const [book, setBook] = useState<Book>(() => emptyBook());
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<Tab>("home");
  const [day, setDay] = useState(today());
  const [clientToday, setClientToday] = useState(today());
  useEffect(() => {
    const update = () => setClientToday(today());
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, []);
  const [filter, setFilter] = useState<Filter>("all");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [editing, setEditing] = useState<string>("");
  const [status, setStatus] = useState("На этом телефоне");
  const [dark, setDark] = useState(false);
  const [error, setError] = useState("");
  const [backup, setBackup] = useState("");
  const [armed, setArmed] = useState(false);
  const [heading, setHeading] = useState(HEADER_DAY_PLACEHOLDER);
  const [draft, setDraft] = useState({ name: "", phone: "", pkg: "21", dur: "60", done: "0", vip: false, note: "" });
  const studentFormRef = useRef<HTMLElement>(null);
  const [fillFrom, setFillFrom] = useState("07:00");
  const [fillUntil, setFillUntil] = useState("20:00");
  const [fillWeekends, setFillWeekends] = useState(false);
  const [fillOrder, setFillOrder] = useState<FillPriority[]>([...FILL_ORDER]);
  const [fillNote, setFillNote] = useState("");

  useEffect(() => {
    setHeading(headerDayLabel(longDay(today())));
    const stored = localStorage.getItem("aipro-theme");
    const next = stored === "dark";
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    void hydrateLocalBook().then((local) => {
      setBook(local.book);
      setRevision(local.revision);
      setFillFrom(local.book.fill.from);
      setFillUntil(local.book.fill.until);
      setFillWeekends(local.book.fill.weekends);
      setFillOrder(local.book.fill.order);
    });
    initMonitoring();
    initPush();
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    reconcile()
      .then((nextBook) => {
        setBook(nextBook.book);
        setRevision(nextBook.revision);
        setStatus(nextBook.revision ? "Синхронизировано" : "На телефоне");
      })
      .catch(() => setStatus("Только телефон"));
  }, [user]);

  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      for (const lesson of book.lessons) {
        if (lesson.s === "cancel" || lesson.s === "done" || !lesson.dt.startsWith(today())) continue;
        const start = new Date(lesson.dt).getTime();
        const delta = start - now;
        if (delta < 0 || delta > 60 * 60 * 1000) continue;
        const mark = `aipro-notified-${lesson.id}`;
        if (sessionStorage.getItem(mark)) continue;
        sessionStorage.setItem(mark, "1");
        const student = book.students.find((item) => item.id === lesson.sid);
        remind("Скоро занятие", `${lesson.dt.slice(11, 16)} ${student?.name ?? "ученик"}`);
      }
      const left = book.odo.lastService + book.odo.interval - book.odo.current;
      if (book.odo.current > 0 && left >= 0 && left < 500 && !sessionStorage.getItem("aipro-service")) {
        sessionStorage.setItem("aipro-service", "1");
        remind("Скоро ТО", `До обслуживания осталось ${left} км`);
      }
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, [book]);

  function commit(next: Book) {
    const saved = saveLocalBook(next, revision);
    setBook(saved.book);
    if (!user) {
      setStatus("На этом телефоне");
      return;
    }
    setStatus("Синхронизация");
    reconcile()
      .then((remote) => {
        setBook(remote.book);
        setRevision(remote.revision);
        setStatus("Синхронизировано");
      })
      .catch(() => setStatus("Только телефон"));
  }

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    localStorage.setItem("aipro-theme", next ? "dark" : "light");
  }

  const active = book.students.filter((s) => !s.arch);
  const ranked = active
    .map((s) => ({ s, i: studentInfo(book, s) }))
    .sort((a, b) => (a.i.card ? -100 : a.s.pkg > 0 ? a.i.left : 999) - (b.i.card ? -100 : b.s.pkg > 0 ? b.i.left : 999));
  const week = earn(book, weekStart(today()), addDays(weekStart(today()), 7));
  const away = ranked.filter((x) => x.i.away).length;
  const mute = ranked.filter((x) => x.i.mute).length;
  const todayLessons = book.lessons
    .filter((l) => l.dt.startsWith(today()) && l.s !== "cancel")
    .sort((a, b) => a.dt.localeCompare(b.dt));

  function openNew(time: string, sid?: string) {
    const list = ranked.map((x) => x.s);
    if (!list.length) {
      setTab("people");
      return;
    }
    const student = list.find((s) => s.id === sid) ?? list[0];
    setError("");
    setSheet({
      mode: "lesson",
      id: "",
      sid: student.id,
      date: day,
      time,
      dur: student.dur,
      route: false,
    });
  }

  function openLesson(lesson: Lesson) {
    setError("");
    setSheet({
      mode: "lesson",
      id: lesson.id,
      sid: lesson.sid,
      date: lesson.dt.slice(0, 10),
      time: lesson.dt.slice(11, 16),
      dur: lesson.dur,
      route: lesson.route,
    });
  }

  function movePriority(index: number, dir: -1 | 1) {
    const next = [...fillOrder];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    const current = next[index];
    const other = next[target];
    if (!current || !other) return;
    next[index] = other;
    next[target] = current;
    setFillOrder(next);
    commit({ ...book, fill: { from: fillFrom, until: fillUntil, weekends: fillWeekends, order: next } });
  }

  function runFill(scope: "day" | "week") {
    const dates =
      scope === "day"
        ? [day]
        : Array.from({ length: 7 }, (_, index) => addDays(weekStart(day), index)).filter(
            (date) => fillWeekends || (weekday(date) !== 0 && weekday(date) !== 6),
          );
    const added = suggestLessons(book, dates, { from: fillFrom, until: fillUntil, perDay: 1, order: fillOrder });
    const fill = { from: fillFrom, until: fillUntil, weekends: fillWeekends, order: fillOrder };
    if (!added.length) {
      setFillNote("Некуда ставить: нет свободного времени или у учеников не осталось занятий.");
      commit({ ...book, fill });
      return;
    }
    setFillNote(added.length === 1 ? "Добавлено 1 занятие." : `Добавлено ${added.length}.`);
    commit({ ...book, lessons: [...book.lessons, ...added], fill });
  }

  function saveLesson() {
    if (!sheet) return;
    const start = toMins(sheet.time);
    const end = start + sheet.dur;
    const clash = book.lessons.find((l) => {
      if (l.id === sheet.id || l.s === "cancel" || !l.dt.startsWith(sheet.date)) return false;
      const a = toMins(l.dt.slice(11, 16));
      return a < end && a + l.dur > start;
    });
    if (clash) {
      const who = book.students.find((s) => s.id === clash.sid)?.name ?? "";
      setError(`Время занято: ${clash.dt.slice(11, 16)}–${hm(toMins(clash.dt.slice(11, 16)) + clash.dur)} ${who}`);
      return;
    }
    const dt = `${sheet.date}T${sheet.time}`;
    const lessons = sheet.id
      ? book.lessons.map((l) => (l.id === sheet.id ? { ...l, sid: sheet.sid, dt, dur: sheet.dur, route: sheet.route } : l))
      : [...book.lessons, { id: crypto.randomUUID(), sid: sheet.sid, dt, dur: sheet.dur, route: sheet.route, s: "plan" as const }];
    setDay(sheet.date);
    setSheet(null);
    commit({ ...book, lessons });
  }

  function setLessonStatus(status: Lesson["s"]) {
    if (!sheet?.id) return;
    commit({ ...book, lessons: book.lessons.map((l) => (l.id === sheet.id ? { ...l, s: status } : l)) });
    setSheet(null);
  }

  function blankDraft() {
    return { name: "", phone: "", pkg: "21", dur: "60", done: "0", vip: false, note: "" };
  }

  function saveStudent() {
    const weighed = editing ? completedWeight(book, editing) : 0;
    const parsed = parseStudentEdit({
      name: draft.name,
      pkg: draft.pkg,
      done: editing ? draft.done : "0",
      dur: draft.dur,
      weighed,
    });
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    const patch = {
      name: parsed.name,
      phone: draft.phone.trim(),
      pkg: parsed.pkg,
      dur: parsed.dur,
      vip: draft.vip,
      note: draft.note.trim(),
      credit: parsed.credit,
    };
    const students = editing
      ? book.students.map((s) => (s.id === editing ? { ...s, ...patch } : s))
      : [
          ...book.students,
          {
            id: crypto.randomUUID(),
            ...patch,
            added: new Date().toISOString(),
            arch: false,
            miss: 0,
            try: "",
            card: "",
            th: "" as Theory,
            thd: "",
          },
        ];
    setEditing("");
    setDraft(blankDraft());
    setError("");
    commit({ ...book, students });
  }

  const dayLessons = book.lessons.filter((l) => l.dt.startsWith(day) && l.s !== "cancel");
  const plan = useMemo(() => planMonth(book), [book]);
  const monthStart = today().slice(0, 8) + "01";
  const monthEndDate = new Date();
  monthEndDate.setMonth(monthEndDate.getMonth() + 1, 1);
  const monthEnd = `${monthEndDate.getFullYear()}-${String(monthEndDate.getMonth() + 1).padStart(2, "0")}-01`;
  const monthEarn = earn(book, monthStart, monthEnd);
  const serviceLeft = book.odo.lastService + book.odo.interval - book.odo.current;

  return (
    <div className="shell">
      <header className="top">
        <div>
          <p className="mark">Автоинструктор PRO</p>
          <h2>{heading}</h2>
          <p className="muted">{status}</p>
        </div>
        <div className="top-side">
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={dark ? "Включить светлую тему" : "Включить тёмную тему"}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <UserButton />
          {!isPending && !user && <Link to="/login" className="btn">Войти</Link>}
        </div>
      </header>

      <section className="stats" aria-label="Показатели">
        <button type="button" onClick={() => setTab("money")}><b>{rub(week.inc)}</b><span>за неделю</span></button>
        <button type="button" onClick={() => { setDay(today()); setTab("day"); }}><b>{todayLessons.length}</b><span>сегодня</span></button>
        <button type="button" onClick={() => setTab("more")}><b>{book.odo.current.toLocaleString("ru-RU")}</b><span>км пробега</span></button>
      </section>

      {tab === "home" && (
        <section className="stack">
          {(away > 0 || mute > 0) && (
            <p className="note">
              {away > 0 ? `Не ходят: ${away}. ` : ""}
              {mute > 0 ? `Не отвечают: ${mute}.` : ""}
            </p>
          )}
          <article className="panel">
            <h3>Сегодня</h3>
            {todayLessons.length === 0 && <p className="muted">Занятий нет. Откройте график и нажмите свободный час.</p>}
            {todayLessons.map((lesson) => {
              const student = book.students.find((s) => s.id === lesson.sid);
              return (
                <button key={lesson.id} type="button" className="row-btn" onClick={() => openLesson(lesson)}>
                  <b>{lesson.dt.slice(11, 16)}</b>
                  <span>{student?.name ?? "Ученик"} · {lesson.route ? "ГИБДД" : lesson.dur === 90 ? "1,5 ч" : "1 ч"}</span>
                </button>
              );
            })}
          </article>
          <article className="panel">
            <h3>Нужно внимание</h3>
            {ranked.filter((x) => x.i.away || x.i.mute || x.i.card || x.i.low).slice(0, 5).map(({ s, i }) => (
              <p key={s.id} className="line"><b>{s.name}</b> {i.card ? "сдать карту" : i.away ? `не записан ${i.days} дн.` : i.mute ? "не отвечает" : `осталось ${i.left}`}</p>
            ))}
            {ranked.every((x) => !x.i.away && !x.i.mute && !x.i.card && !x.i.low) && <p className="muted">Срочного ничего нет.</p>}
          </article>
        </section>
      )}

      {tab === "day" && (
        <section className="stack">
          <div className="row">
            <button type="button" className="btn" onClick={() => setDay(addDays(day, -1))}>Назад</button>
            <div className="day">
              <b>{longDay(day)}</b>
              <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
            </div>
            <button type="button" className="btn" onClick={() => setDay(addDays(day, 1))}>Вперёд</button>
          </div>
          <div className="strip">
            {[-2, -1, 0, 1, 2].map((shift) => {
              const date = addDays(day, shift);
              const count = book.lessons.some((l) => l.dt.startsWith(date) && l.s !== "cancel");
              return (
                <button key={date} type="button" className={`${shift === 0 ? "on" : ""} ${weekday(date) % 6 === 0 ? "we" : ""}`} onClick={() => setDay(date)}>
                  <small>{new Date(date + "T12:00:00").toLocaleDateString("ru-RU", { weekday: "short" })}</small>
                  <b>{Number(date.slice(8))}</b>
                  {count && <i />}
                </button>
              );
            })}
          </div>
          <article className="panel">
            <h3>Автозаполнение</h3>
            <p className="muted">Верхнее правило сильнее. Уже стоящие записи не двигаются.</p>
            <ol className="priorities">
              {fillOrder.map((key, index) => (
                <li key={key}>
                  <span>{index + 1}. {FILL_LABEL[key]}</span>
                  <button type="button" className="btn" disabled={index === 0} onClick={() => movePriority(index, -1)}>Выше</button>
                  <button type="button" className="btn" disabled={index === fillOrder.length - 1} onClick={() => movePriority(index, 1)}>Ниже</button>
                </li>
              ))}
            </ol>
            <div className="row">
              <label>С
                <input type="time" value={fillFrom} onChange={(e) => setFillFrom(e.target.value)} />
              </label>
              <label>До
                <input type="time" value={fillUntil} onChange={(e) => setFillUntil(e.target.value)} />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={fillWeekends} onChange={(e) => setFillWeekends(e.target.checked)} />
              Ставить и в выходные
            </label>
            <div className="row wrap">
              <button type="button" className="btn primary" onClick={() => runFill("day")}>Заполнить этот день</button>
              <button type="button" className="btn" onClick={() => runFill("week")}>Заполнить неделю</button>
            </div>
            {fillNote && <p className="muted">{fillNote}</p>}
          </article>
          <div className="timeline">
            {SLOTS.filter((_, i) => i % 2 === 0).map((mins) => (
              <button key={mins} type="button" className="slot" style={{ top: ((mins - 420) / 30) * 28 }} onClick={() => openNew(hm(mins))}>
                <span>{hm(mins)}</span>
              </button>
            ))}
            {dayLessons.map((lesson) => {
              const start = toMins(lesson.dt.slice(11, 16));
              const student = book.students.find((s) => s.id === lesson.sid);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  className={`block ${lesson.route ? "route" : ""} ${lesson.s}`}
                  style={{ top: ((start - 420) / 30) * 28, height: Math.max(28, (lesson.dur / 30) * 28 - 4) }}
                  onClick={() => openLesson(lesson)}
                >
                  <b>{lesson.dt.slice(11, 16)}–{hm(start + lesson.dur)}</b>
                  <span>{student?.name ?? "—"}{lesson.route ? " · ГИБДД" : ""}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {tab === "people" && (
        <section className="stack">
          <article className="panel" ref={studentFormRef}>
            <h3>{editing ? "Изменить ученика" : "Новый ученик"}</h3>
            <input value={draft.name} placeholder="Имя" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <input value={draft.phone} placeholder="Телефон" inputMode="tel" onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
            <textarea value={draft.note} placeholder="Примечание" rows={3} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
            <div className="row">
              <label>Пакет<input type="text" inputMode="numeric" autoComplete="off" value={draft.pkg} onChange={(e) => setDraft({ ...draft, pkg: e.target.value })} /></label>
              <label>Длина
                <select value={draft.dur} onChange={(e) => setDraft({ ...draft, dur: e.target.value })}>
                  <option value="60">1 час</option>
                  <option value="90">1,5 часа</option>
                </select>
              </label>
            </div>
            {editing && (
              <label>Проведено<input type="text" inputMode="numeric" autoComplete="off" value={draft.done} onChange={(e) => setDraft({ ...draft, done: e.target.value })} /></label>
            )}
            <label className="check"><input type="checkbox" checked={draft.vip} onChange={(e) => setDraft({ ...draft, vip: e.target.checked })} /> VIP</label>
            {error && tab === "people" && <p className="bad">{error}</p>}
            <button type="button" className="btn primary" onClick={saveStudent}>Сохранить</button>
          </article>
          <div className="chips">
            {([["all", "Все"], ["away", "Не ходят"], ["mute", "Не отвечают"], ["low", "Мало занятий"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
          {ranked.filter(({ i }) => filter === "all" || (filter === "away" && i.away) || (filter === "mute" && i.mute) || (filter === "low" && (i.low || i.fin))).map(({ s, i }) => (
            <article key={s.id} className="panel">
              <h3>{s.name}{s.vip ? " · VIP" : ""}</h3>
              <p className="muted">{s.phone || "без телефона"} · {s.dur === 90 ? "1,5 ч" : "1 ч"} · проведено {i.n} из {s.pkg}</p>
              <p className="tags">
                {i.away && <span>не записан {i.days} дн.</span>}
                {i.mute && <span>не отвечает</span>}
                {i.card && <span>сдать карту</span>}
                {i.th && <span>спросить теорию</span>}
                {i.low && <span>осталось {i.left}</span>}
              </p>
              {s.note && <p>{s.note}</p>}
              <div className="row wrap">
                {s.phone && <a className="btn" href={tel(s.phone)}><Phone size={16} /> Звонок</a>}
                {s.phone && <a className="btn" href={sms(s.phone, "Здравствуйте! Когда вам удобно продолжить занятия?")}>SMS</a>}
                <button type="button" className="btn" onClick={() => commit({ ...book, students: book.students.map((x) => x.id === s.id ? { ...x, miss: x.miss + 1, try: new Date().toISOString() } : x) })}>Не дозвонился</button>
                {i.mute && <button type="button" className="btn" onClick={() => commit({ ...book, students: book.students.map((x) => x.id === s.id ? { ...x, miss: 0 } : x) })}>Ответил</button>}
                {i.card && <button type="button" className="btn primary" onClick={() => commit({ ...book, students: book.students.map((x) => x.id === s.id ? { ...x, card: today() } : x) })}>Карта сдана</button>}
                <button type="button" className="btn" onClick={() => { setEditing(s.id); setDraft({ name: s.name, phone: s.phone, pkg: String(s.pkg), dur: String(s.dur), done: String(i.n), vip: s.vip, note: s.note }); setError(""); studentFormRef.current?.scrollIntoView({ block: "start" }); }}>Изменить</button>
              </div>
              {i.fin && (
                <div className="chips">
                  {(Object.keys(THEORY) as Theory[]).filter(Boolean).map((key) => (
                    <button key={key} type="button" className={s.th === key ? "on" : ""} onClick={() => commit({ ...book, students: book.students.map((x) => x.id === s.id ? { ...x, th: key, thd: new Date().toISOString() } : x) })}>{THEORY[key]}</button>
                  ))}
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      {tab === "money" && (
        <section className="stack">
          <article className="panel">
            <h3>Неделя {shortDate(weekStart(today()))}</h3>
            <p className="kv"><span>Занятия {week.nl} × {rub(book.rate)}</span><b>{rub(week.les)}</b></p>
            <p className="kv"><span>Допзанятия</span><b>{rub(week.exs)}</b></p>
            <p className="kv"><span>Топливо</span><b>−{rub(week.fus)}</b></p>
            <p className="kv"><span>Мойка</span><b>−{rub(week.wa)}</b></p>
            <p className="kv total"><span>Чистыми</span><b>{rub(week.net)}</b></p>
          </article>
          <article className="panel">
            <h3>Месяц</h3>
            <p className="kv total"><span>Доход</span><b>{rub(monthEarn.inc)}</b></p>
            <p className="muted">До цели осталось {rub(plan.remain)} · {Math.round(plan.pct)}%</p>
            <div className="bar"><i style={{ width: `${plan.pct}%` }} /></div>
          </article>
          <article className="panel">
            <h3>Калькулятор</h3>
            <NumericField label="Желаемый доход, ₽" value={book.planner.target} onCommit={(target) => commit({ ...book, planner: { ...book.planner, target } })} />
            <NumericField label="Налог, %" value={book.planner.tax} onCommit={(tax) => commit({ ...book, planner: { ...book.planner, tax } })} />
            <NumericField label="Топливо в месяц, ₽" value={book.planner.fuel} onCommit={(fuel) => commit({ ...book, planner: { ...book.planner, fuel } })} />
            <NumericField label="Доп. доход, ₽" value={book.planner.extra} onCommit={(extra) => commit({ ...book, planner: { ...book.planner, extra } })} />
            <p>Нужно {plan.lessons} занятий, {plan.hours.toLocaleString("ru-RU")} ч, около {plan.students} учеников. В рабочий день примерно {plan.daily.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} занятия.</p>
          </article>
          <MoneyForm title="Допзанятие" presets={[1500, 2000]} rows={book.extra} onAdd={(sum, date) => commit({ ...book, extra: [...book.extra, { id: crypto.randomUUID(), d: date, sum }] })} />
          <MoneyForm title="Заправка" fuel rows={book.fuel} onAdd={(sum, date, kind) => commit({ ...book, fuel: [...book.fuel, { id: crypto.randomUUID(), d: date, sum, t: kind }] })} />
          <MoneyForm title="Мойка" rows={book.wash} onAdd={(sum, date) => commit({ ...book, wash: [...book.wash, { id: crypto.randomUUID(), d: date, sum }] })} />
          <article className="panel">
            <h3><Car size={16} /> Пробег и ТО</h3>
            <p className={serviceLeft <= 0 ? "bad" : "muted"}>{serviceLeft <= 0 ? "Пора на ТО" : `До ТО около ${serviceLeft.toLocaleString("ru-RU")} км`}</p>
            <NumericField label="Текущий пробег" value={book.odo.current} onCommit={(current) => commit({ ...book, odo: { ...book.odo, current } })} />
            <NumericField label="Пробег последнего ТО" value={book.odo.lastService} onCommit={(lastService) => commit({ ...book, odo: { ...book.odo, lastService } })} />
            <button type="button" className="btn" onClick={() => commit({ ...book, odo: { ...book.odo, lastService: book.odo.current, logs: [...book.odo.logs, { date: today(), km: book.odo.current, delta: 0 }] } })}>Отметить ТО сейчас</button>
          </article>
        </section>
      )}

      {tab === "more" && (
        <section className="stack">
          <article className="panel">
            <h3>Ставка</h3>
            <NumericField label="Занятие, ₽" value={book.rate} onCommit={(rate) => commit({ ...book, rate })} />
            <NumericField label="Маршрут в будни, мин" value={book.rw} onCommit={(rw) => commit({ ...book, rw })} />
            <NumericField label="Маршрут в выходные, мин" value={book.rh} onCommit={(rh) => commit({ ...book, rh })} />
          </article>
          <article className="panel">
            <h3>Напоминания</h3>
            <p className="muted">За час до занятия и когда до ТО меньше 500 км. Работает, пока кабинет открыт. Push через OneSignal включается ключом.</p>
            <button type="button" className="btn primary" onClick={() => void askReminders()}>Включить напоминания</button>
            <p className="muted">{pushAppEnabled() ? "OneSignal подключён." : "OneSignal: добавьте VITE_ONESIGNAL_APP_ID."}</p>
            <p className="muted">{sentryEnabled() ? "Ошибки уходят в Sentry." : "Sentry: добавьте VITE_SENTRY_DSN."}</p>
          </article>
          <article className="panel">
            <h3>Поделиться и почта</h3>
            <button type="button" className="btn primary" onClick={() => {
              const url = location.href;
              if (typeof navigator.share !== "function") {
                void navigator.clipboard.writeText(url);
                return;
              }
              void navigator.share({ title: "Автоинструктор PRO", url }).catch((error: unknown) => {
                if (isShareAbort(error)) return;
                throw error;
              });
            }}>Отправить ссылку</button>
            <a className="btn" href="mailto:angelnik8888@gmail.com?subject=Автоинструктор%20PRO">Написать пожелание</a>
          </article>
          <article className="panel">
            <h3>Копия данных</h3>
            <textarea value={backup} rows={4} onChange={(e) => setBackup(e.target.value)} placeholder="Сюда вставляется копия" />
            <div className="row">
              <button type="button" className="btn" onClick={() => setBackup(JSON.stringify(book))}>Показать</button>
              <button type="button" className="btn" onClick={() => { try { commit({ ...sanitizeImport(backup), updatedAt: new Date().toISOString() }); setError(""); } catch { setError("Это не копия данных."); } }}>Загрузить</button>
            </div>
            {error && <p className="bad">{error}</p>}
            <button type="button" className="btn danger" onClick={() => { if (!armed) { setArmed(true); return; } commit(emptyBook()); setArmed(false); }}>
              {armed ? "Нажмите ещё раз — всё сотрётся" : "Стереть всё"}
            </button>
          </article>
        </section>
      )}

      <nav className="tabs">
        <button type="button" className={tab === "home" ? "on" : ""} onClick={() => setTab("home")}><CalendarDays size={18} />Сегодня</button>
        <button type="button" className={tab === "day" ? "on" : ""} onClick={() => setTab("day")}><Plus size={18} />График</button>
        <button type="button" className={tab === "people" ? "on" : ""} onClick={() => setTab("people")}><Users size={18} />Ученики</button>
        <button type="button" className={tab === "money" ? "on" : ""} onClick={() => setTab("money")}><Wallet size={18} />Деньги</button>
        <button type="button" className={tab === "more" ? "on" : ""} onClick={() => setTab("more")}><RefreshCw size={18} />Ещё</button>
      </nav>

      {sheet && (
        <div className="sheet">
          <button type="button" className="backdrop" aria-label="Закрыть" onClick={() => setSheet(null)} />
          <div className="sheet-body">
            <h3>{sheet.id ? "Занятие" : "Новая запись"}</h3>
            <label>Ученик
              <select value={sheet.sid} onChange={(e) => {
                const student = book.students.find((s) => s.id === e.target.value);
                setSheet({ ...sheet, sid: e.target.value, dur: sheet.route ? sheet.dur : student?.dur ?? 60 });
              }}>
                {ranked.map(({ s, i }) => <option key={s.id} value={s.id}>{s.name}{s.vip ? " · VIP" : ""}{s.pkg ? ` · осталось ${Math.max(0, i.left)}` : ""}</option>)}
              </select>
            </label>
            <div className="row">
              <label>Дата<input type="date" value={sheet.date} onChange={(e) => setSheet({ ...sheet, date: e.target.value, dur: sheet.route ? routeMinutes(book, e.target.value) : sheet.dur })} /></label>
              <label>Начало
                <select value={sheet.time} onChange={(e) => setSheet({ ...sheet, time: e.target.value })}>
                  {SLOTS.map((m) => <option key={m}>{hm(m)}</option>)}
                </select>
              </label>
            </div>
            <div className="chips">
              <button type="button" className={!sheet.route && sheet.dur === 60 ? "on" : ""} onClick={() => setSheet({ ...sheet, route: false, dur: 60 })}>1 час</button>
              <button type="button" className={!sheet.route && sheet.dur === 90 ? "on" : ""} onClick={() => setSheet({ ...sheet, route: false, dur: 90 })}>1,5 часа</button>
              <button type="button" className={!sheet.route && sheet.dur === 120 ? "on" : ""} onClick={() => setSheet({ ...sheet, route: false, dur: 120 })}>2 часа</button>
              <button type="button" className={sheet.route ? "on" : ""} onClick={() => setSheet({ ...sheet, route: !sheet.route, dur: sheet.route ? 60 : routeMinutes(book, sheet.date), time: sheet.route ? sheet.time : "17:00" })}>Маршрут ГИБДД</button>
            </div>
            <p className="muted">{sheet.time}–{hm(toMins(sheet.time) + sheet.dur)}{sheet.route ? " · маршрут" : ""}</p>
            {error && <p className="bad">{error}</p>}
            <div className="row wrap">
              <button type="button" className="btn primary" onClick={saveLesson}>Сохранить</button>
              {sheet.id && <button type="button" className="btn" onClick={() => setLessonStatus("done")}>Проведено</button>}
              {sheet.id && <button type="button" className="btn danger" onClick={() => setLessonStatus("noshow")}>Не пришёл</button>}
              {sheet.id && <button type="button" className="btn" onClick={() => setLessonStatus("cancel")}>Отменить</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NumericField({ label, value, onCommit }: { label: string; value: number; onCommit: (next: number) => void }) {
  const [text, setText] = useState(() => String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);
  return (
    <label>
      {label}
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          focused.current = false;
          const next = commitDraftNumber(text, value);
          setText(String(next));
          if (next !== value) onCommit(next);
        }}
      />
    </label>
  );
}

function MoneyForm({
  title,
  presets,
  fuel,
  rows,
  onAdd,
}: {
  title: string;
  presets?: number[];
  fuel?: boolean;
  rows: { id: string; d: string; sum: number }[];
  onAdd: (sum: number, date: string, kind?: "gas" | "pet") => void;
}) {
  const [sum, setSum] = useState(presets?.[1] ? String(presets[1]) : "");
  const [kind, setKind] = useState<"gas" | "pet">("gas");
  const [date, setDate] = useState("");
  useEffect(() => {
    setDate((current) => current || today());
  }, []);
  const history = [...rows].sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id)).slice(0, 8);
  return (
    <article className="panel">
      <h3>{title}</h3>
      {fuel && (
        <select value={kind} onChange={(e) => setKind(e.target.value === "pet" ? "pet" : "gas")}>
          <option value="gas">Газ</option>
          <option value="pet">Бензин</option>
        </select>
      )}
      <label>
        Дата
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <div className="row">
        <input type="text" inputMode="numeric" autoComplete="off" value={sum} placeholder="Сумма" onChange={(e) => setSum(e.target.value)} />
        <button type="button" className="btn primary" onClick={() => {
          const n = parseDraftNumber(sum);
          const chosen = date || today();
          if (n !== null && n > 0) onAdd(n, chosen, kind);
        }}>Добавить</button>
      </div>
      {presets && <div className="chips">{presets.map((n) => <button key={n} type="button" onClick={() => setSum(String(n))}>{n}</button>)}</div>}
      {history.map((row) => (
        <p key={row.id} className="kv">
          <span>{/^\d{4}-\d{2}-\d{2}$/.test(row.d) ? shortDate(row.d) : row.d || "без даты"}</span>
          <b>{rub(row.sum)}</b>
        </p>
      ))}
    </article>
  );
}

function sanitizeImport(raw: string): Book {
  const parsed = JSON.parse(raw) as Book;
  if (!Array.isArray(parsed.students) || !Array.isArray(parsed.lessons)) throw new Error("bad");
  return sanitizeBook(parsed);
}
