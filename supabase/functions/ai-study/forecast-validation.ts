export type ForecastRequest = {
  action: "forecast";
  profile: string;
  subject: string;
  period: "semana" | "quincena";
  previous: Array<string | { date: string; resumen: string }>;
  upcomingExams: Array<Record<string, unknown>>;
};

export type ForecastResult = {
  forecast: string;
  prerequisites: string[];
  essential: string[];
  plus: string[];
  plan: string[];
  sourceLevel?: string;
  sources?: unknown[];
};

const MAX_SUBJECT_LENGTH = 100;
const MAX_PREVIOUS_ITEMS = 5;
const MAX_PREVIOUS_TEXT = 2500;
const MAX_EXAMS = 6;
const MAX_LIST_ITEMS = 12;
const MAX_RESULT_TEXT = 700;

function isRealCalendarDate(value: string): boolean {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function validateForecastRequest(
  body: Record<string, unknown>,
  allowedProfiles: ReadonlySet<string>,
  allowedSubjects: ReadonlySet<string>,
): { ok: true; value: ForecastRequest } | { ok: false; error: string; status: number } {
  if (body.action !== "forecast") return { ok: false, error: "Acción no válida.", status: 400 };
  if (typeof body.profile !== "string" || !allowedProfiles.has(body.profile)) {
    return { ok: false, error: "Perfil no válido.", status: 400 };
  }
  if (typeof body.subject !== "string" || !body.subject.trim() ||
      body.subject.length > MAX_SUBJECT_LENGTH || !allowedSubjects.has(body.subject.trim())) {
    return { ok: false, error: "Selecciona una asignatura válida.", status: 400 };
  }
  if (body.period !== undefined && body.period !== "semana" && body.period !== "quincena") {
    return { ok: false, error: "Periodo de previsión no válido.", status: 400 };
  }
  const previousRaw = body.previous === undefined ? [] : body.previous;
  if (!Array.isArray(previousRaw) || previousRaw.length > MAX_PREVIOUS_ITEMS) {
    return { ok: false, error: "Los apuntes previos no tienen un formato válido.", status: 400 };
  }
  const previous: ForecastRequest["previous"] = [];
  for (const item of previousRaw) {
    if (typeof item === "string") {
      if (item.length > MAX_PREVIOUS_TEXT) return { ok: false, error: "Los apuntes previos superan el límite.", status: 413 };
      previous.push(item.trim());
    } else if (item && typeof item === "object" && !Array.isArray(item)) {
      const record = item as Record<string, unknown>;
      if (Object.keys(record).some(key => key !== "date" && key !== "resumen") ||
          typeof record.date !== "string" || typeof record.resumen !== "string") {
        return { ok: false, error: "Un apunte previo no tiene el formato válido.", status: 400 };
      }
      previous.push({ date: record.date.trim().slice(0, 40), resumen: record.resumen.trim().slice(0, MAX_PREVIOUS_TEXT) });
    } else return { ok: false, error: "Un apunte previo no tiene el formato válido.", status: 400 };
  }
  const examsRaw = body.upcomingExams === undefined ? [] : body.upcomingExams;
  if (!Array.isArray(examsRaw) || examsRaw.length > MAX_EXAMS ||
      examsRaw.some(item => !item || typeof item !== "object" || Array.isArray(item))) {
    return { ok: false, error: "Los próximos exámenes no tienen un formato válido.", status: 400 };
  }
  const upcomingExams: Array<Record<string, string | number | boolean>> = [];
  for (const item of examsRaw) {
    const record = item as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.some(key => key !== "date" && key !== "topic") ||
        typeof record.date !== "string" ||
        (record.topic !== undefined && typeof record.topic !== "string")) {
      return { ok: false, error: "Los exámenes registrados deben incluir fecha y solo pueden contener tema y fecha.", status: 400 };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date) ||
        (typeof record.topic === "string" && record.topic.length > 200)) {
      return { ok: false, error: "La fecha o el tema de un examen no tienen un formato válido.", status: 400 };
    }
    upcomingExams.push({
      date: record.date,
      ...(typeof record.topic === "string" && record.topic.trim() ? { topic: record.topic.trim() } : {}),
    });
  }
  return {
    ok: true,
    value: {
      action: "forecast",
      profile: body.profile,
      subject: body.subject.trim(),
      period: body.period === "quincena" ? "quincena" : "semana",
      previous,
      upcomingExams,
    },
  };
}

export function normalizeForecastResult(parsed: unknown): { ok: true; value: ForecastResult } | { ok: false; error: string } {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "La previsión no ha devuelto un objeto JSON válido." };
  }
  const result = parsed as Record<string, unknown>;
  const keys = ["prerequisites", "essential", "plus", "plan"] as const;
  if (typeof result.forecast !== "string" || !result.forecast.trim() ||
      keys.some(key => !Array.isArray(result[key]) || (result[key] as unknown[]).length > MAX_LIST_ITEMS ||
        (result[key] as unknown[]).some(item => typeof item !== "string" || item.length > MAX_RESULT_TEXT))) {
    return { ok: false, error: "La previsión no ha devuelto todas las listas estructuradas válidas." };
  }
  return {
    ok: true,
    value: {
      forecast: result.forecast.trim().slice(0, 2000),
      prerequisites: (result.prerequisites as string[]).map(x => x.trim()),
      essential: (result.essential as string[]).map(x => x.trim()),
      plus: (result.plus as string[]).map(x => x.trim()),
      plan: (result.plan as string[]).map(x => x.trim()),
    },
  };
}
