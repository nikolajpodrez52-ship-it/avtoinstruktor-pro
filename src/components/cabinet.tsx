import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  FILL_LABEL,
  THEORY,
  addDays,
  earn,
  emptyBook,
  hm,
  localWins,
  longDay,
  planMonth,
  rub,
  shortDate,
  studentInfo,
  suggestLessons,
  today,
  toMins,
  weekday,
  weekStart,
  type Book,
  type FillPriority,
  type Lesson,
  type LessonStatus,
  type MoneyRow,
  type Student,
  type SyncedBook,
  type Theory,
} from "@/lib/book";
import { authEnabled, signOut } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { shouldSyncBook } from "@/lib/sync-policy";
import {
  allowLocalWrites,
  clearLocalBook,
  loadLocalBook,
  pushLocalBook,
  reconcile,
  saveLocalBook,
} from "@/lib/sync-store";

const DAY_START = 7 * 60;
const HOUR_PX = 56;
const HOURS = Array.from({ length: 13 }, (_, i) => 7 + i);
const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const STATUS_LABEL: Record<LessonStatus, string> = {
  plan: "План",
  done: "Проведено",
  noshow: "Неявка",
  cancel: "Отмена",
};

type Tab = "day" | "students" | "money" | "odo" | "more";
type MoneyBucket = "extra" | "fuel" | "wash";

type Sheet =
  | null
  | { kind: "lesson"; id?: string; date: string; time: string; sid: string; dur: string; route: boolean; s: LessonStatus }
  | { kind: "student"; id?: string; name: string; phone: string; pkg: string; dur: "60" | "90"; vip: boolean; note: string; th: Theory; thd: string; card: string; miss: string; try: string }
  | { kind: "money"; bucket: MoneyBucket; d: string; sum: string; note: string; t: "" | "gas" | "pet"; l: string }
  | { kind: "fill" };

type Reconciled = Awaited<ReturnType<typeof reconcile>>;

const reconcileInflight = new Map<string, Promise<Reconciled>>();

function reconcileUser(userId: string) {
  const existing = reconcileInflight.get(userId);
  if (existing) return existing;
  const pending = reconcile().catch((error: unknown) => {
    reconcileInflight.delete(userId);
    throw error;
  });
  reconcileInflight.set(userId, pending);
  return pending;
}

function resetReconcile(userId?: string) {
  if (userId) reconcileInflight.delete(userId);
  else reconcileInflight.clear();
}

function blankStudent(): Extract<Sheet, { kind: "student" }> {
  return {
    kind: "student",
    name: "",
    phone: "",
    pkg: "10",
    dur: "60",
    vip: false,
    note: "",
    th: "",
    thd: "",
    card: "",
    miss: "0",
    try: "",
  };
}

function studentSheet(student: Student): Extract<Sheet, { kind: "student" }> {
  return {
    kind: "student",
    id: student.id,
    name: student.name,
    phone: student.phone,
    pkg: String(student.pkg),
    dur: student.dur === 90 ? "90" : "60",
    vip: student.vip,
    note: student.note,
    th: student.th,
    thd: student.thd,
    card: student.card,
    miss: String(student.miss),
    try: student.try,
  };
}

function moveOrder(order: FillPriority[], index: number, dir: -1 | 1): FillPriority[] {
  const next = order.slice();
  const target = index + dir;
  if (target < 0 || target >= next.length) return order;
  const current = next[index];
  const swap = next[target];
  if (!current || !swap) return order;
  next[index] = swap;
  next[target] = current;
  return next;
}

function fillDates(book: Book, start: string) {
  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const iso = addDays(start, i);
    const day = weekday(iso);
    if (!book.fill.weekends && (day === 0 || day === 6)) continue;
    dates.push(iso);
  }
  return dates;
}

function nameOf(book: Book, sid: string) {
  return book.students.find((student) => student.id === sid)?.name ?? "Ученик";
}

function ruLessons(n: number) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return `${n} занятие`;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return `${n} занятия`;
  return `${n} занятий`;
}

export function Cabinet() {
  const { user, isPending } = useCurrentUserState();
  const sync = shouldSyncBook({
    authEnabled,
    isPending,
    userId: user?.id ?? null,
    isDevFallback: user?.isDevFallback ?? false,
  });
  const [tab, setTab] = useState<Tab>("day");
  const [day, setDay] = useState(today);
  const [bookState, setBookState] = useState<SyncedBook | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const bookRef = useRef<SyncedBook | null>(null);
  const syncRef = useRef(false);
  const syncingRef = useRef(false);
  const epoch = useRef(0);
  const pushChain = useRef<Promise<void>>(Promise.resolve());
  syncRef.current = sync;
  syncingRef.current = syncing;

  useEffect(() => {
    const local = loadLocalBook();
    bookRef.current = local;
    setBookState(local);
  }, []);

  useEffect(() => {
    if (!sync || !user?.id) return;
    allowLocalWrites();
    const token = epoch.current;
    const userId = user.id;
    let cancel = false;
    setSyncing(true);
    reconcileUser(userId)
      .then((result) => {
        if (cancel || epoch.current !== token) return;
        const current = bookRef.current;
        const next = current && localWins(current.book, result.book) ? current : result;
        bookRef.current = next;
        setBookState(next);
      })
      .catch(() => {
        if (!cancel) setNotice("Не удалось синхронизировать. Книга остаётся на этом телефоне.");
      })
      .finally(() => {
        if (!cancel && epoch.current === token) setSyncing(false);
      });
    return () => {
      cancel = true;
    };
  }, [sync, user?.id]);

  function enqueuePush() {
    const token = epoch.current;
    pushChain.current = pushChain.current
      .catch(() => undefined)
      .then(async () => {
        if (!syncRef.current) return;
        if (epoch.current !== token) return;
        const result = await pushLocalBook();
        if (!syncRef.current || epoch.current !== token) return;
        if (result.stale) {
          enqueuePush();
          return;
        }
        bookRef.current = result.state;
        setBookState(result.state);
      });
  }

  function commit(update: (book: Book) => Book) {
    if (syncingRef.current) return;
    const current = bookRef.current;
    if (!current) return;
    const saved = saveLocalBook(update(current.book), current.revision);
    bookRef.current = saved;
    setBookState(saved);
    if (!syncRef.current) return;
    enqueuePush();
  }

  async function logout() {
    epoch.current += 1;
    setSyncing(false);
    resetReconcile(user?.id);
    clearLocalBook();
    const empty = { revision: 0, book: emptyBook(new Date(0).toISOString()) };
    bookRef.current = empty;
    setBookState(empty);
    setSheet(null);
    try {
      await signOut("/");
    } catch {
      allowLocalWrites();
      setNotice("Не удалось выйти. Повторите ещё раз.");
      try {
        const restored = await reconcile();
        bookRef.current = restored;
        setBookState(restored);
      } catch {
        /* the phone copy stays empty until the next successful sync */
      }
    }
  }

  if (!bookState) {
    return (
      <main className="shell">
        <p className="mark">Автоинструктор PRO</p>
        <p className="muted">Загрузка…</p>
      </main>
    );
  }

  const book = bookState.book;
  const active = book.students.filter((student) => !student.arch);
  const visibleStudents = (showArchived ? book.students : active).slice().sort((a, b) => a.name.localeCompare(b.name, "ru"));

  function openLesson(lesson?: Lesson, time = "09:00") {
    const student = active[0];
    setSheet({
      kind: "lesson",
      id: lesson?.id,
      date: lesson?.dt.slice(0, 10) ?? day,
      time: lesson?.dt.slice(11, 16) || time,
      sid: lesson?.sid || student?.id || "",
      dur: String(lesson?.dur ?? student?.dur ?? 60),
      route: lesson?.route ?? false,
      s: lesson?.s ?? "plan",
    });
  }

  function saveLesson(draft: Extract<Sheet, { kind: "lesson" }>) {
    if (!draft.sid) {
      setNotice("Сначала добавьте ученика.");
      setTab("students");
      setSheet(blankStudent());
      return;
    }
    const dur = Math.max(30, Number(draft.dur) || 60);
    const dt = `${draft.date}T${draft.time}`;
    commit((current) => {
      const lesson: Lesson = {
        id: draft.id || crypto.randomUUID(),
        sid: draft.sid,
        dt,
        dur,
        route: draft.route,
        s: draft.s,
      };
      const lessons = draft.id
        ? current.lessons.map((item) => (item.id === draft.id ? lesson : item))
        : [...current.lessons, lesson];
      return { ...current, lessons };
    });
    setSheet(null);
  }

  function saveStudent(draft: Extract<Sheet, { kind: "student" }>) {
    const name = draft.name.trim();
    if (!name) {
      setNotice("Введите имя ученика.");
      return;
    }
    commit((current) => {
      const student: Student = {
        id: draft.id || crypto.randomUUID(),
        name,
        phone: draft.phone.trim(),
        pkg: Math.max(0, Number(draft.pkg) || 0),
        dur: draft.dur === "90" ? 90 : 60,
        vip: draft.vip,
        note: draft.note.trim(),
        added: current.students.find((item) => item.id === draft.id)?.added || new Date().toISOString(),
        arch: current.students.find((item) => item.id === draft.id)?.arch ?? false,
        miss: Math.max(0, Number(draft.miss) || 0),
        try: draft.try,
        card: draft.card.trim(),
        th: draft.th,
        thd: draft.thd,
      };
      const students = draft.id
        ? current.students.map((item) => (item.id === draft.id ? student : item))
        : [...current.students, student];
      return { ...current, students };
    });
    setSheet(null);
  }

  function saveMoney(draft: Extract<Sheet, { kind: "money" }>) {
    const sum = Number(draft.sum);
    if (!Number.isFinite(sum)) {
      setNotice("Введите сумму.");
      return;
    }
    const row: MoneyRow = {
      id: crypto.randomUUID(),
      d: draft.d,
      sum,
      note: draft.note.trim(),
      t: draft.bucket === "fuel" && draft.t ? draft.t : undefined,
      l: draft.bucket === "fuel" ? Number(draft.l) || 0 : undefined,
    };
    commit((current) => ({ ...current, [draft.bucket]: [...current[draft.bucket], row] }));
    setSheet(null);
  }

  function applyFill() {
    const dates = fillDates(book, day);
    const suggested = suggestLessons(book, dates, {
      from: book.fill.from,
      until: book.fill.until,
      order: book.fill.order,
    });
    if (suggested.length === 0) {
      setNotice("Свободных окон для этих учеников нет.");
      return;
    }
    commit((current) => ({ ...current, lessons: [...current.lessons, ...suggested] }));
    setNotice(`Добавлено ${ruLessons(suggested.length)}.`);
    setSheet(null);
    setTab("day");
  }

  const account = isPending ? (
    <span className="muted">…</span>
  ) : sync && user ? (
    <button type="button" className="btn" onClick={() => void logout()}>
      Выйти
    </button>
  ) : authEnabled ? (
    <Link to="/login" className="btn primary">
      Войти
    </Link>
  ) : (
    <span className="muted">Только на телефоне</span>
  );

  return (
    <main className="shell">
      <header className="top">
        <div>
          <p className="mark">Автоинструктор PRO</p>
          <p className="muted">{syncing ? "Синхронизация…" : longDay(day)}</p>
        </div>
        <div className="top-side">{account}</div>
      </header>
      {notice ? (
        <p className="muted">
          {notice}{" "}
          <button type="button" className="btn" onClick={() => setNotice(null)}>
            Скрыть
          </button>
        </p>
      ) : null}

      {tab === "day" ? (
        <DayTab
          book={book}
          day={day}
          setDay={setDay}
          onOpenLesson={openLesson}
          onFill={() => setSheet({ kind: "fill" })}
        />
      ) : null}
      {tab === "students" ? (
        <section className="stack">
          <div className="top">
            <h2>Ученики</h2>
            <button type="button" className="btn primary" onClick={() => setSheet(blankStudent())}>
              Ученик
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
            Показать архив
          </label>
          <div className="panel">
            {visibleStudents.length === 0 ? <p className="muted">Пока нет учеников.</p> : null}
            {visibleStudents.map((student) => {
              const info = studentInfo(book, student);
              return (
                <div key={student.id}>
                  <button type="button" className="row-btn" onClick={() => setSheet(studentSheet(student))}>
                    {student.name}
                    <span style={{ marginLeft: "auto" }}>
                      {student.arch ? "архив" : info.fin ? "курс закрыт" : `осталось ${info.left}`}
                    </span>
                  </button>
                  <div className="tags">
                    {student.vip ? <span>VIP</span> : null}
                    {info.low ? <span>мало занятий</span> : null}
                    {info.away ? <span>давно не был</span> : null}
                    {info.card ? <span>нет карточки</span> : null}
                    {info.th ? <span>теория</span> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      {tab === "money" ? <MoneyTab book={book} commit={commit} onAdd={(bucket) => setSheet({ kind: "money", bucket, d: today(), sum: "", note: "", t: "pet", l: "" })} /> : null}
      {tab === "odo" ? <OdoTab book={book} commit={commit} /> : null}
      {tab === "more" ? (
        <MoreTab
          book={book}
          commit={commit}
          sync={sync}
          signedInLabel={user?.displayName ?? user?.primaryEmail ?? ""}
          authOn={authEnabled}
          pending={isPending}
          onLogout={() => void logout()}
          onFill={() => setSheet({ kind: "fill" })}
        />
      ) : null}

      <nav className="tabs">
        {(
          [
            ["day", "День"],
            ["students", "Ученики"],
            ["money", "Доход"],
            ["odo", "Пробег"],
            ["more", "Ещё"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {sheet?.kind === "lesson" ? (
        <Editor title={sheet.id ? "Занятие" : "Новое занятие"} onClose={() => setSheet(null)}>
          <label>
            Ученик
            <select value={sheet.sid} onChange={(event) => setSheet({ ...sheet, sid: event.target.value })}>
              <option value="">Выберите</option>
              {book.students.filter((student) => !student.arch || student.id === sheet.sid).map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Дата
            <input type="date" value={sheet.date} onChange={(event) => setSheet({ ...sheet, date: event.target.value })} />
          </label>
          <label>
            Начало
            <input type="time" value={sheet.time} min="07:00" max="19:30" onChange={(event) => setSheet({ ...sheet, time: event.target.value })} />
          </label>
          <label>
            Минуты
            <input inputMode="numeric" value={sheet.dur} onChange={(event) => setSheet({ ...sheet, dur: event.target.value })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={sheet.route} onChange={(event) => setSheet({ ...sheet, route: event.target.checked })} />
            Маршрут
          </label>
          <div className="chips">
            {(Object.keys(STATUS_LABEL) as LessonStatus[]).map((status) => (
              <button key={status} type="button" className={sheet.s === status ? "on" : ""} onClick={() => setSheet({ ...sheet, s: status })}>
                {STATUS_LABEL[status]}
              </button>
            ))}
          </div>
          <button type="button" className="btn primary" onClick={() => saveLesson(sheet)}>
            Сохранить
          </button>
          {sheet.id ? (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                const id = sheet.id;
                commit((current) => ({ ...current, lessons: current.lessons.filter((lesson) => lesson.id !== id) }));
                setSheet(null);
              }}
            >
              Удалить
            </button>
          ) : null}
        </Editor>
      ) : null}

      {sheet?.kind === "student" ? (
        <Editor title={sheet.id ? "Ученик" : "Новый ученик"} onClose={() => setSheet(null)}>
          <label>
            Имя
            <input value={sheet.name} onChange={(event) => setSheet({ ...sheet, name: event.target.value })} />
          </label>
          <label>
            Телефон
            <input type="tel" value={sheet.phone} onChange={(event) => setSheet({ ...sheet, phone: event.target.value })} />
          </label>
          <div className="row">
            <label>
              Занятий в пакете
              <input inputMode="numeric" value={sheet.pkg} onChange={(event) => setSheet({ ...sheet, pkg: event.target.value })} />
            </label>
            <label>
              Длительность
              <select value={sheet.dur} onChange={(event) => setSheet({ ...sheet, dur: event.target.value === "90" ? "90" : "60" })}>
                <option value="60">60 мин</option>
                <option value="90">90 мин</option>
              </select>
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={sheet.vip} onChange={(event) => setSheet({ ...sheet, vip: event.target.checked })} />
            VIP
          </label>
          <label>
            Теория
            <select value={sheet.th} onChange={(event) => setSheet({ ...sheet, th: event.target.value as Theory })}>
              {(Object.keys(THEORY) as Theory[]).map((key) => (
                <option key={key || "empty"} value={key}>
                  {THEORY[key]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Дата теории
            <input type="date" value={sheet.thd.slice(0, 10)} onChange={(event) => setSheet({ ...sheet, thd: event.target.value })} />
          </label>
          <label>
            Карточка
            <input value={sheet.card} onChange={(event) => setSheet({ ...sheet, card: event.target.value })} />
          </label>
          <label>
            Пропуски
            <input inputMode="numeric" value={sheet.miss} onChange={(event) => setSheet({ ...sheet, miss: event.target.value })} />
          </label>
          <label>
            Попытка
            <input value={sheet.try} onChange={(event) => setSheet({ ...sheet, try: event.target.value })} />
          </label>
          <label>
            Заметка
            <textarea value={sheet.note} onChange={(event) => setSheet({ ...sheet, note: event.target.value })} />
          </label>
          <button type="button" className="btn primary" onClick={() => saveStudent(sheet)}>
            Сохранить
          </button>
          {sheet.id ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                const id = sheet.id;
                commit((current) => ({
                  ...current,
                  students: current.students.map((student) => (student.id === id ? { ...student, arch: !student.arch } : student)),
                }));
                setSheet(null);
              }}
            >
              {book.students.find((student) => student.id === sheet.id)?.arch ? "Вернуть из архива" : "В архив"}
            </button>
          ) : null}
        </Editor>
      ) : null}

      {sheet?.kind === "money" ? (
        <Editor
          title={sheet.bucket === "fuel" ? "Бензин" : sheet.bucket === "wash" ? "Мойка" : "Дополнительно"}
          onClose={() => setSheet(null)}
        >
          <label>
            Дата
            <input type="date" value={sheet.d} onChange={(event) => setSheet({ ...sheet, d: event.target.value })} />
          </label>
          <label>
            Сумма, ₽
            <input inputMode="decimal" value={sheet.sum} onChange={(event) => setSheet({ ...sheet, sum: event.target.value })} />
          </label>
          {sheet.bucket === "fuel" ? (
            <>
              <label>
                Топливо
                <select value={sheet.t} onChange={(event) => setSheet({ ...sheet, t: event.target.value === "gas" ? "gas" : "pet" })}>
                  <option value="pet">Бензин</option>
                  <option value="gas">Газ</option>
                </select>
              </label>
              <label>
                Литры
                <input inputMode="decimal" value={sheet.l} onChange={(event) => setSheet({ ...sheet, l: event.target.value })} />
              </label>
            </>
          ) : null}
          <label>
            Заметка
            <input value={sheet.note} onChange={(event) => setSheet({ ...sheet, note: event.target.value })} />
          </label>
          <button type="button" className="btn primary" onClick={() => saveMoney(sheet)}>
            Добавить
          </button>
        </Editor>
      ) : null}

      {sheet?.kind === "fill" ? (
        <Editor title="Автозаполнение" onClose={() => setSheet(null)}>
          <p className="muted">Свободные окна с 7:00 до 20:00 на 7 дней, начиная с {shortDate(day)}. Одно занятие ученику в день.</p>
          <div className="row">
            <label>
              С
              <input
                type="time"
                value={book.fill.from}
                onChange={(event) => {
                  const from = event.target.value;
                  if (!/^\d{2}:\d{2}$/.test(from)) return;
                  commit((current) => ({ ...current, fill: { ...current.fill, from } }));
                }}
              />
            </label>
            <label>
              До
              <input
                type="time"
                value={book.fill.until}
                onChange={(event) => {
                  const until = event.target.value;
                  if (!/^\d{2}:\d{2}$/.test(until)) return;
                  commit((current) => ({ ...current, fill: { ...current.fill, until } }));
                }}
              />
            </label>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={book.fill.weekends}
              onChange={(event) => commit((current) => ({ ...current, fill: { ...current.fill, weekends: event.target.checked } }))}
            />
            Включая выходные
          </label>
          <ol className="priorities">
            {book.fill.order.map((key, index) => (
              <li key={key}>
                <button type="button" className="icon-btn" disabled={index === 0} onClick={() => commit((current) => ({ ...current, fill: { ...current.fill, order: moveOrder(current.fill.order, index, -1) } }))}>
                  ↑
                </button>
                <span>{FILL_LABEL[key]}</span>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={index === book.fill.order.length - 1}
                  onClick={() => commit((current) => ({ ...current, fill: { ...current.fill, order: moveOrder(current.fill.order, index, 1) } }))}
                >
                  ↓
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="btn primary" onClick={applyFill}>
            Заполнить
          </button>
        </Editor>
      ) : null}
    </main>
  );
}

function DayTab({
  book,
  day,
  setDay,
  onOpenLesson,
  onFill,
}: {
  book: Book;
  day: string;
  setDay: (day: string) => void;
  onOpenLesson: (lesson?: Lesson, time?: string) => void;
  onFill: () => void;
}) {
  const start = weekStart(day);
  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  const dayLessons = book.lessons.filter((lesson) => lesson.dt.startsWith(day) && lesson.s !== "cancel");
  const earned = earn(book, day, addDays(day, 1));
  const attention = book.students.filter((student) => {
    if (student.arch) return false;
    const info = studentInfo(book, student);
    return info.low || info.away || info.card || info.th;
  }).length;
  const outside = dayLessons.filter((lesson) => {
    const startMin = toMins(lesson.dt.slice(11, 16));
    return startMin < DAY_START || startMin >= 20 * 60;
  });

  return (
    <section className="stack">
      <div className="row">
        <button type="button" className="icon-btn" onClick={() => setDay(addDays(day, -7))} aria-label="Предыдущая неделя">
          ‹
        </button>
        <button type="button" className="btn" onClick={() => setDay(today())}>
          Сегодня
        </button>
        <button type="button" className="icon-btn" onClick={() => setDay(addDays(day, 7))} aria-label="Следующая неделя">
          ›
        </button>
      </div>
      <div className="strip">
        {days.map((iso) => {
          const count = book.lessons.filter((lesson) => lesson.s !== "cancel" && lesson.dt.startsWith(iso)).length;
          const weekend = weekday(iso) === 0 || weekday(iso) === 6;
          return (
            <button key={iso} type="button" className={`${weekend ? "we" : ""} ${iso === day ? "on" : ""}`} onClick={() => setDay(iso)}>
              <small>{shortDate(iso)}</small>
              <b>{WEEKDAYS[weekday(iso)]}</b>
              <i style={{ visibility: count > 0 ? "visible" : "hidden" }} />
            </button>
          );
        })}
      </div>
      <div className="stats">
        <button type="button">
          <b>{dayLessons.length}</b>
          <span>занятия</span>
        </button>
        <button type="button">
          <b>{earned.nl}</b>
          <span>проведено</span>
        </button>
        <button type="button">
          <b>{rub(earned.les)}</b>
          <span>доход</span>
        </button>
        <button type="button" className={attention > 0 ? "warn" : ""}>
          <b>{attention}</b>
          <span>внимание</span>
        </button>
      </div>
      <div className="row wrap">
        <button type="button" className="btn primary" onClick={() => onOpenLesson(undefined, "09:00")}>
          Занятие
        </button>
        <button type="button" className="btn" onClick={onFill}>
          Автозаполнение
        </button>
      </div>
      <div className="timeline">
        {HOURS.map((hour, index) => (
          <button key={hour} type="button" className="slot" style={{ top: index * HOUR_PX }} onClick={() => onOpenLesson(undefined, hm(hour * 60))}>
            <span>{hm(hour * 60)}</span>
          </button>
        ))}
        {dayLessons.map((lesson) => {
          const startMin = toMins(lesson.dt.slice(11, 16));
          if (startMin < DAY_START || startMin >= 20 * 60) return null;
          const statusClass = lesson.s === "done" ? " done" : lesson.s === "noshow" ? " noshow" : "";
          return (
            <button
              key={lesson.id}
              type="button"
              className={`block${lesson.route ? " route" : ""}${statusClass}`}
              style={{ top: ((startMin - DAY_START) / 60) * HOUR_PX, height: (lesson.dur / 60) * HOUR_PX }}
              onClick={() => onOpenLesson(lesson)}
            >
              <b>{nameOf(book, lesson.sid)}</b>
              <span>
                {lesson.dt.slice(11, 16)} · {lesson.dur} мин
              </span>
            </button>
          );
        })}
      </div>
      {outside.length > 0 ? (
        <div className="panel">
          <p className="muted">Вне графика 7:00–20:00</p>
          {outside.map((lesson) => (
            <button key={lesson.id} type="button" className="row-btn" onClick={() => onOpenLesson(lesson)}>
              {nameOf(book, lesson.sid)}
              <span>{lesson.dt.slice(11, 16)}</span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function MoneyTab({
  book,
  commit,
  onAdd,
}: {
  book: Book;
  commit: (update: (book: Book) => Book) => void;
  onAdd: (bucket: MoneyBucket) => void;
}) {
  const now = new Date();
  const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const nextMonth = now.getMonth() === 11 ? 0 : now.getMonth() + 1;
  const nextYear = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const end = `${nextYear}-${String(nextMonth + 1).padStart(2, "0")}-01`;
  const month = earn(book, start, end);
  const plan = planMonth(book);
  const rows = [
    ...book.extra.map((row) => ({ ...row, bucket: "extra" as const, label: "Дополнительно" })),
    ...book.fuel.map((row) => ({ ...row, bucket: "fuel" as const, label: row.t === "gas" ? "Газ" : "Бензин" })),
    ...book.wash.map((row) => ({ ...row, bucket: "wash" as const, label: "Мойка" })),
  ].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 12);

  return (
    <section className="stack">
      <article className="hero">
        <p className="eyebrow">{now.toLocaleDateString("ru-RU", { month: "long" })}</p>
        <h2>{rub(month.net)}</h2>
        <p>чистыми</p>
      </article>
      <div className="panel stack">
        <p className="kv"><span>Занятия</span><b>{rub(month.les)}</b></p>
        <p className="kv"><span>Дополнительно</span><b>{rub(month.exs)}</b></p>
        <p className="kv"><span>Бензин</span><b>{rub(month.fus)}</b></p>
        <p className="kv"><span>Мойка</span><b>{rub(month.wa)}</b></p>
        <p className="kv total"><span>Итого</span><b>{rub(month.inc)}</b></p>
        <div className="bar" aria-hidden="true"><i style={{ width: `${plan.pct}%` }} /></div>
        <p className="muted">
          План {rub(book.planner.target)} · осталось {rub(plan.remain)} · {plan.daily.toFixed(1)} занятия в день
        </p>
      </div>
      <label>
        Ставка за занятие, ₽
        <input
          inputMode="numeric"
          defaultValue={book.rate}
          key={book.rate}
          onBlur={(event) => {
            const rate = Number(event.target.value);
            if (!Number.isFinite(rate) || rate < 1) return;
            commit((current) => ({ ...current, rate }));
          }}
        />
      </label>
      <label>
        Цель на месяц, ₽
        <input
          inputMode="numeric"
          defaultValue={book.planner.target}
          key={book.planner.target}
          onBlur={(event) => {
            const target = Number(event.target.value);
            if (!Number.isFinite(target) || target < 0) return;
            commit((current) => ({ ...current, planner: { ...current.planner, target } }));
          }}
        />
      </label>
      <div className="row wrap">
        <button type="button" className="btn" onClick={() => onAdd("extra")}>Доход</button>
        <button type="button" className="btn" onClick={() => onAdd("fuel")}>Бензин</button>
        <button type="button" className="btn" onClick={() => onAdd("wash")}>Мойка</button>
      </div>
      <div className="panel">
        {rows.length === 0 ? <p className="muted">Пока нет записей.</p> : null}
        {rows.map((row) => (
          <div key={row.id} className="row-btn">
            <span>
              {row.label} · {row.d}
              {row.note ? ` · ${row.note}` : ""}
            </span>
            <b>{rub(row.sum)}</b>
            <button
              type="button"
              className="icon-btn"
              aria-label="Удалить"
              onClick={() => commit((current) => ({
                ...current,
                [row.bucket]: current[row.bucket].filter((item) => item.id !== row.id),
              }))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function OdoTab({ book, commit }: { book: Book; commit: (update: (book: Book) => Book) => void }) {
  const [reading, setReading] = useState("");
  const since = book.odo.current - book.odo.lastService;
  const left = book.odo.interval - since;
  return (
    <section className="stack">
      <article className="hero">
        <p className="eyebrow">Одометр</p>
        <h2>{book.odo.current.toLocaleString("ru-RU")} км</h2>
        <p>{left <= 0 ? "Пора на ТО" : `до ТО ${Math.max(0, left).toLocaleString("ru-RU")} км`}</p>
      </article>
      <label>
        Новый пробег, км
        <input inputMode="numeric" value={reading} onChange={(event) => setReading(event.target.value)} />
      </label>
      <div className="row wrap">
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            const km = Number(reading);
            if (!Number.isFinite(km) || km < 0) return;
            commit((current) => ({
              ...current,
              odo: {
                ...current.odo,
                current: km,
                logs: [{ date: today(), km, delta: km - current.odo.current }, ...current.odo.logs].slice(0, 80),
              },
            }));
            setReading("");
          }}
        >
          Записать
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => commit((current) => ({ ...current, odo: { ...current.odo, lastService: current.odo.current } }))}
        >
          ТО сделано
        </button>
      </div>
      <label>
        Интервал ТО, км
        <input
          inputMode="numeric"
          defaultValue={book.odo.interval}
          key={book.odo.interval}
          onBlur={(event) => {
            const interval = Number(event.target.value);
            if (!Number.isFinite(interval) || interval < 1000) return;
            commit((current) => ({ ...current, odo: { ...current.odo, interval } }));
          }}
        />
      </label>
      <div className="panel">
        {book.odo.logs.length === 0 ? <p className="muted">Журнал пробега пуст.</p> : null}
        {book.odo.logs.slice(0, 8).map((log, index) => (
          <p key={`${log.date}-${index}`} className="kv">
            <span>{log.date}</span>
            <b>
              {log.km.toLocaleString("ru-RU")} км ({log.delta >= 0 ? "+" : ""}
              {log.delta.toLocaleString("ru-RU")})
            </b>
          </p>
        ))}
      </div>
    </section>
  );
}

function MoreTab({
  book,
  commit,
  sync,
  signedInLabel,
  authOn,
  pending,
  onLogout,
  onFill,
}: {
  book: Book;
  commit: (update: (book: Book) => Book) => void;
  sync: boolean;
  signedInLabel: string;
  authOn: boolean;
  pending: boolean;
  onLogout: () => void;
  onFill: () => void;
}) {
  return (
    <section className="stack">
      <section className="panel stack">
        <h3>Аккаунт</h3>
        {pending ? <p className="muted">Проверяем вход…</p> : null}
        {sync ? (
          <>
            <p>{signedInLabel || "Вы вошли"}</p>
            <p className="muted">Книга хранится в базе и на этом телефоне. Выход стирает копию на этом телефоне.</p>
            <button type="button" className="btn danger" onClick={onLogout}>
              Выйти
            </button>
          </>
        ) : authOn ? (
          <>
            <p className="muted">Без входа книга остаётся только на этом телефоне.</p>
            <Link to="/login" className="btn primary">
              Войти
            </Link>
          </>
        ) : (
          <p className="muted">Вход выключен. Книга остаётся на этом телефоне.</p>
        )}
      </section>
      <section className="panel stack">
        <h3>Автозаполнение</h3>
        <p className="muted">
          {book.fill.from}–{book.fill.until}
          {book.fill.weekends ? ", с выходными" : ", без выходных"}
        </p>
        <button type="button" className="btn" onClick={onFill}>
          Настроить и заполнить
        </button>
      </section>
      <section className="panel stack">
        <h3>Маршрут</h3>
        <label>
          Будни, мин
          <input
            inputMode="numeric"
            defaultValue={book.rw}
            key={`rw-${book.rw}`}
            onBlur={(event) => {
              const rw = Number(event.target.value);
              if (!Number.isFinite(rw) || rw < 30) return;
              commit((current) => ({ ...current, rw }));
            }}
          />
        </label>
        <label>
          Выходные, мин
          <input
            inputMode="numeric"
            defaultValue={book.rh}
            key={`rh-${book.rh}`}
            onBlur={(event) => {
              const rh = Number(event.target.value);
              if (!Number.isFinite(rh) || rh < 30) return;
              commit((current) => ({ ...current, rh }));
            }}
          />
        </label>
        <label>
          Вес маршрута
          <input
            inputMode="decimal"
            defaultValue={book.rc}
            key={`rc-${book.rc}`}
            onBlur={(event) => {
              const rc = Number(event.target.value);
              if (!Number.isFinite(rc) || rc < 1) return;
              commit((current) => ({ ...current, rc }));
            }}
          />
        </label>
      </section>
    </section>
  );
}

function Editor({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet">
      <button type="button" className="backdrop" aria-label="Закрыть" onClick={onClose} />
      <div className="sheet-body">
        <div className="top">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
