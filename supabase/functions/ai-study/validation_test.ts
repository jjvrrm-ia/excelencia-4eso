import { normalizeGeminiResult } from "./validation.ts";

const valid = {
  resumen: " Resumen correcto ",
  preguntas: [
    { pregunta: " Pregunta 1 ", dificultad: "Básica", rubrica: " Rúbrica 1 " },
    { pregunta: "Pregunta 2", dificultad: "Media", rubrica: "Rúbrica 2" },
    { pregunta: "Pregunta 3", dificultad: "Alta", rubrica: "Rúbrica 3" },
    { pregunta: "Pregunta 4", dificultad: "Reto", rubrica: "Rúbrica 4" },
  ],
};

Deno.test("acepta cuatro preguntas completas en orden y normaliza espacios", () => {
  const result = normalizeGeminiResult(valid, "Gemini test");
  if (result.error || result.body?.preguntas.length !== 4) {
    throw new Error("No se aceptó una respuesta completa válida.");
  }
  if (result.body.resumen !== "Resumen correcto" ||
      result.body.preguntas[0].pregunta !== "Pregunta 1" ||
      result.body.provider !== "Gemini test") {
    throw new Error("La respuesta válida no se normalizó correctamente.");
  }
});

Deno.test("rechaza objetos, resúmenes o listas de preguntas inválidos", () => {
  const invalid = [
    null,
    [],
    { ...valid, resumen: "   " },
    { ...valid, resumen: 42 },
    { ...valid, preguntas: valid.preguntas.slice(0, 3) },
    { ...valid, preguntas: [...valid.preguntas, valid.preguntas[3]] },
  ];
  for (const value of invalid) {
    if (!normalizeGeminiResult(value, "Gemini test").error) {
      throw new Error("Se aceptó una estructura inválida.");
    }
  }
});

Deno.test("rechaza preguntas incompletas o con dificultades fuera de orden", () => {
  const invalid = [
    { ...valid, preguntas: valid.preguntas.map((q, i) => i === 1 ? { ...q, dificultad: "Reto" } : q) },
    { ...valid, preguntas: valid.preguntas.map(({ dificultad, ...q }, i) => i === 2 ? q : { ...q, dificultad }) },
    { ...valid, preguntas: valid.preguntas.map((q, i) => i === 0 ? { ...q, pregunta: " " } : q) },
    { ...valid, preguntas: valid.preguntas.map((q, i) => i === 3 ? { ...q, rubrica: "" } : q) },
    { ...valid, preguntas: valid.preguntas.map((q, i) => i === 2 ? null : q) },
  ];
  for (const value of invalid) {
    if (!normalizeGeminiResult(value, "Gemini test").error) {
      throw new Error("Se aceptó una pregunta incompleta o mal ordenada.");
    }
  }
});
