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
