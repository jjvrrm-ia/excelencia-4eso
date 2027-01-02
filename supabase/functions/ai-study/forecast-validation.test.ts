import { normalizeForecastResult, validateForecastRequest } from "./forecast-validation.ts";

const profiles = new Set(["GEMA RECIO", "SOFÍA RECIO", "JAVIER RECIO"]);
const subjects = new Set(["Matemáticas B", "Física y Química"]);

Deno.test("accepts a bounded weekly forecast request", () => {
  const result = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
    period: "semana", previous: ["Radicales"], upcomingExams: [{ date: "2027-01-10" }],
  }, profiles, subjects);
  if (!result.ok) throw new Error(result.error);
});

Deno.test("rejects unknown profiles, subjects and actions", () => {
  for (const body of [
    { action: "forecast", profile: "OUTSIDER", subject: "Matemáticas B" },
    { action: "forecast", profile: "GEMA RECIO", subject: "Inventada" },
    { action: "admin", profile: "GEMA RECIO", subject: "Matemáticas B" },
  ]) {
    const result = validateForecastRequest(body, profiles, subjects);
    if (result.ok) throw new Error("Invalid request was accepted");
  }
});

Deno.test("rejects oversized collections and malformed previous notes", () => {
  const tooMany = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
    previous: ["1", "2", "3", "4", "5", "6"],
  }, profiles, subjects);
  const malformed = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B", previous: [42],
  }, profiles, subjects);
  if (tooMany.ok || malformed.ok) throw new Error("Malformed collection was accepted");
});

Deno.test("rejects malformed or oversized exam collections", () => {
  const result = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
    upcomingExams: Array.from({ length: 7 }, () => ({})),
  }, profiles, subjects);
  if (result.ok) throw new Error("Oversized exam list was accepted");
});

Deno.test("normalizes a complete forecast response", () => {
  const result = normalizeForecastResult({
    forecast: "Consolidar radicales", prerequisites: ["Potencias"],
    essential: ["Simplificar"], plus: ["Racionalización"], plan: ["Practicar"],
  });
  if (!result.ok || result.value.essential[0] !== "Simplificar") throw new Error("Valid forecast rejected");
});

Deno.test("rejects incomplete or oversized forecast responses", () => {
  const incomplete = normalizeForecastResult({ forecast: "Previsión", prerequisites: [], essential: [], plus: [] });
  const oversized = normalizeForecastResult({
    forecast: "Previsión", prerequisites: [], essential: Array.from({ length: 13 }, () => "x"),
    plus: [], plan: [],
  });
  if (incomplete.ok || oversized.ok) throw new Error("Invalid model response accepted");
});

Deno.test("rejects nested, oversized and invalid exam metadata", () => {
  const cases = [
    { upcomingExams: [{ date: { nested: "not allowed" } }] },
    { upcomingExams: [{ description: "x".repeat(301) }] },
    { upcomingExams: [{ "bad/key": "value" }] },
    { upcomingExams: [{ a: "1", b: "2", c: "3", d: "4", e: "5", f: "6", g: "7", h: "8", i: "9", j: "10", k: "11", l: "12", m: "13" }] },
  ];
  for (const extra of cases) {
    const result = validateForecastRequest({
      action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B", ...extra,
    }, profiles, subjects);
    if (result.ok) throw new Error("Unsafe exam metadata was accepted");
  }
});

Deno.test("rejects impossible calendar dates while accepting leap days", () => {
  const valid = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
    upcomingExams: [{ date: "2028-02-29" }],
  }, profiles, subjects);
  const invalidDates = ["2027-02-29", "2027-04-31", "2027-13-01", "2027-00-10"];
  if (!valid.ok) throw new Error("A real leap day was rejected");
  for (const date of invalidDates) {
    const result = validateForecastRequest({
      action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
      upcomingExams: [{ date }],
    }, profiles, subjects);
    if (result.ok) throw new Error("Impossible date was accepted: " + date);
  }
});

Deno.test("enforces the documented 2500-character limit on previous note strings", () => {
  const result = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
    previous: ["x".repeat(2501)],
  }, profiles, subjects);
  if (result.ok || result.status !== 413) throw new Error("Oversized previous note was accepted");
});

Deno.test("omits an empty exam topic after trimming", () => {
  const result = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
    upcomingExams: [{ date: "2027-01-10", topic: "   " }],
  }, profiles, subjects);
  if (!result.ok) throw new Error("Valid exam date with blank topic was rejected");
  if ("topic" in result.value.upcomingExams[0]) throw new Error("Blank topic should be omitted");
});

Deno.test("keeps the bounded topic/date exam metadata used by the app", () => {
  const result = validateForecastRequest({
    action: "forecast", profile: "GEMA RECIO", subject: "Matemáticas B",
    upcomingExams: [{ date: "2027-01-10", topic: "Radicales" }],
  }, profiles, subjects);
  if (!result.ok) throw new Error("Valid exam metadata was rejected: " + result.error);
  if (result.value.upcomingExams[0].topic !== "Radicales") throw new Error("Exam topic was not preserved");
});
