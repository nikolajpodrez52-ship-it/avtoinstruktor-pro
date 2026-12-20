import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { completedWeight, emptyBook, headerDayLabel, sanitizeBook, studentInfo, type Student } from "./book.ts";
import { commitDraftNumber, parseDraftNumber } from "./draft-number.ts";
import { isShareAbort } from "./share-error.ts";
import { parseStudentEdit } from "./student-edit.ts";

function student(patch: Partial<Student> = {}): Student {
  return {
    id: "s1",
    name: "Петрова",
    phone: "+79180000000",
    pkg: 21,
    dur: 60,
    vip: false,
    note: "",
    added: "2020-01-01T00:00:00.000Z",
    arch: false,
    miss: 0,
    try: "",
    card: "",
    th: "",
    thd: "",
    ...patch,
  };
}

describe("draft numbers", () => {
  it("does not turn an empty mileage field into zero", () => {
    assert.equal(parseDraftNumber(""), null);
    assert.equal(parseDraftNumber("   "), null);
    assert.equal(commitDraftNumber("", 7500), 7500);
    assert.equal(commitDraftNumber("abc", 7500), 7500);
  });

  it("reads digits on blur, including a grouped or comma-typed value", () => {
    assert.equal(commitDraftNumber("7500", 0), 7500);
    assert.equal(commitDraftNumber("7 500", 0), 7500);
    assert.equal(commitDraftNumber("7,5", 0), 7.5);
    assert.equal(commitDraftNumber("0", 7500), 0);
  });
});

describe("student edit", () => {
  it("changes a mistaken package of 21 to 17 and keeps conducted lessons", () => {
    const parsed = parseStudentEdit({
      name: " Петрова ",
      pkg: "17",
      done: "0",
      dur: "90",
      weighed: 0,
    });
    assert.deepEqual(parsed, { ok: true, name: "Петрова", pkg: 17, dur: 90, credit: 0 });
  });

  it("stores the difference when the conducted count is edited", () => {
    const parsed = parseStudentEdit({ name: "Петрова", pkg: "21", done: "5", dur: "60", weighed: 2 });
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.equal(parsed.credit, 3);
  });

  it("rejects a package smaller than the conducted count and empty numbers", () => {
    assert.equal(
      parseStudentEdit({ name: "Петрова", pkg: "10", done: "12", dur: "60", weighed: 0 }).ok,
      false,
    );
    const empty = parseStudentEdit({ name: "Петрова", pkg: "", done: "0", dur: "60", weighed: 0 });
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.match(empty.error, /числа/);
    assert.equal(parseStudentEdit({ name: "  ", pkg: "17", done: "0", dur: "60", weighed: 0 }).ok, false);
  });

  it("keeps old books that have no credit field on the lesson count", () => {
    const book = emptyBook("2020-01-01T00:00:00.000Z");
    book.students = [student()];
    book.lessons = [{ id: "l1", sid: "s1", dt: "2026-01-02T10:00", dur: 60, route: false, s: "done" }];
    const saved = sanitizeBook(JSON.parse(JSON.stringify({ ...book, students: book.students.map(({ credit: _credit, ...rest }) => rest) })));
    assert.equal(saved.students[0]?.credit, 0);
    assert.equal(completedWeight(saved, "s1"), 1);
    assert.equal(studentInfo(saved, saved.students[0]!).n, 1);
    const corrected = { ...saved.students[0]!, credit: 4 };
    assert.equal(studentInfo(saved, corrected).n, 5);
    assert.equal(studentInfo(saved, corrected).left, 16);
  });
});

describe("header date", () => {
  it("uses one placeholder until the phone's local date is known", () => {
    assert.equal(headerDayLabel(null), "\u00a0");
    assert.equal(headerDayLabel(""), "\u00a0");
    assert.equal(headerDayLabel("Вторник, 15 декабря"), "Вторник, 15 декабря");
  });
});

describe("share cancel", () => {
  it("recognises a closed share sheet and ignores other errors", () => {
    assert.equal(isShareAbort(new DOMException("Share canceled", "AbortError")), true);
    assert.equal(isShareAbort({ name: "AbortError" }), true);
    assert.equal(isShareAbort(new Error("network")), false);
    assert.equal(isShareAbort(null), false);
  });
});
