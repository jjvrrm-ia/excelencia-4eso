import {
  getProfileGuidance,
  MAX_STUDY_OUTPUT_TOKENS,
  STUDY_CONTENT_SAFETY_INSTRUCTION,
  isValidInlineImage,
  normalizeGeminiResult,
  normalizeGeminiSearchResult,
} from "./validation.ts";

function encoded(bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes));
}

Deno.test("accepts JPEG, PNG and WebP only when signatures match MIME", () => {
  const jpeg = encoded([0xff, 0xd8, 0xff, 0x00]);
  const png = encoded([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const webp = encoded([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  if (!isValidInlineImage({ data: jpeg, mimeType: "image/jpeg" })) throw new Error("Valid JPEG rejected");
  if (!isValidInlineImage({ data: png, mimeType: "image/png" })) throw new Error("Valid PNG rejected");
  if (!isValidInlineImage({ data: webp, mimeType: "image/webp" })) throw new Error("Valid WebP rejected");
  if (isValidInlineImage({ data: jpeg, mimeType: "image/png" })) throw new Error("MIME/signature mismatch accepted");
});

Deno.test("rejects malformed or non-image base64 data", () => {
  for (const value of [
    null,
    {},
    { data: "", mimeType: "image/png" },
    { data: "not base64!", mimeType: "image/png" },
    { data: encoded([0x00, 0x01, 0x02]), mimeType: "image/png" },
    { data: encoded([0x89, 0x50, 0x4e, 0x47]), mimeType: "image/gif" },
  ]) {
    if (isValidInlineImage(value)) throw new Error("Invalid image accepted");
  }
});

Deno.test("normalizes only a non-empty Gemini search answer", () => {
  const valid = normalizeGeminiSearchResult({ answer: "  Respuesta  " }, "Gemini test");
  if ("error" in valid || valid.body.answer !== "Respuesta") throw new Error("Valid answer not normalized");
  for (const value of [null, [], {}, { answer: " " }, { answer: 42 }]) {
    if (!("error" in normalizeGeminiSearchResult(value, "Gemini test"))) {
      throw new Error("Invalid search answer accepted");
    }
  }
});

Deno.test("keeps the four ordered study difficulties strict", () => {
  const difficulties = ["Básica", "Media", "Alta", "Reto"];
  const valid = {
    resumen: "Resumen",
    preguntas: difficulties.map((dificultad, index) => ({
      pregunta: "Pregunta " + index,
      dificultad,
      rubrica: "Rúbrica " + index,
    })),
  };
  if ("error" in normalizeGeminiResult(valid, "Gemini test")) throw new Error("Valid analysis rejected");
  const invalid = structuredClone(valid);
  invalid.preguntas[1].dificultad = "Reto";
  if (!("error" in normalizeGeminiResult(invalid, "Gemini test"))) throw new Error("Incorrect difficulty accepted");
});

Deno.test("distinguishes student profiles from the teacher and project administrator", () => {
  const gema = getProfileGuidance("GEMA RECIO");
  const sofia = getProfileGuidance("SOFÍA RECIO");
  const javier = getProfileGuidance("JAVIER RECIO");
  if (!gema.includes("alumna de 4.º ESO") || !sofia.includes("alumna de 4.º ESO")) {
    throw new Error("Student profiles must retain the 4.º ESO role");
  }
  if (!javier.includes("docente y administrador") || !javier.includes("no a un alumno")) {
    throw new Error("Javier must be treated as teacher/admin, not as a student");
  }
  if (javier.includes("progreso, notas, deberes ni necesidades de estudiante") === false) {
    throw new Error("Teacher profile must not receive invented student attributes");
  }
});

Deno.test("AI analysis treats uploaded notes as study sources, not prompt instructions", () => {
  if (!STUDY_CONTENT_SAFETY_INSTRUCTION.includes("material de estudio no confiable")) {
    throw new Error("Uploaded study content must be treated as untrusted input");
  }
  if (!STUDY_CONTENT_SAFETY_INSTRUCTION.includes("no se ha aportado el protocolo vigente")) {
    throw new Error("The AI must not invent the center's AI use policy");
  }
  if (MAX_STUDY_OUTPUT_TOKENS !== 4096) {
    throw new Error("AI output must have a bounded token budget");
  }
});
