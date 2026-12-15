export type StudentEditResult =
  | { ok: true; name: string; pkg: number; dur: 60 | 90; credit: number }
  | { ok: false; error: string };

/**
 * `weighed` is the conducted lessons already on the schedule.
 * `credit` is the difference so the saved "проведено" matches what was typed
 * and later conducted lessons still add on top.
 */
export function parseStudentEdit(input: {
  name: string;
  pkg: string;
  done: string;
  dur: string;
  weighed: number;
}): StudentEditResult {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Введите имя." };
  const pkg = parseCount(input.pkg);
  const done = parseCount(input.done);
  if (pkg === null || done === null) {
    return { ok: false, error: "Пакет и проведённые занятия — числа от нуля." };
  }
  if (pkg < done) {
    return { ok: false, error: "В пакете не может быть меньше, чем уже проведено." };
  }
  return {
    ok: true,
    name,
    pkg,
    dur: input.dur === "90" ? 90 : 60,
    credit: done - input.weighed,
  };
}

function parseCount(raw: string): number | null {
  const cleaned = raw.trim().replace(/[\s\u00a0]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}
