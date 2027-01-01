export type StudyDifficulty = "Básica" | "Media" | "Alta" | "Reto";

export type StudyQuestion = {
  pregunta: string;
  dificultad: StudyDifficulty;
  rubrica: string;
};

export type NormalizedStudyResult = {
  resumen: string;
  preguntas: StudyQuestion[];
  provider: string;
};

export function normalizeGeminiResult(
  parsed: unknown,
  provider: string,
): { body: NormalizedStudyResult; error?: never } | { error: string; body?: never } {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "Gemini no ha devuelto un objeto JSON válido." };
  }

  const result = parsed as Record<string, unknown>;
  const expected: StudyDifficulty[] = ["Básica", "Media", "Alta", "Reto"];
  if (
    typeof result.resumen !== "string" ||
    !result.resumen.trim() ||
    !Array.isArray(result.preguntas) ||
    result.preguntas.length !== expected.length
  ) {
    return { error: "La IA no ha devuelto un resumen y cuatro preguntas válidas." };
  }

  const preguntas: StudyQuestion[] = [];
  for (let i = 0; i < expected.length; i++) {
    const question = result.preguntas[i];
    if (!question || typeof question !== "object" || Array.isArray(question)) {
      return { error: "La IA ha devuelto una pregunta incompleta o con dificultad incorrecta. Inténtalo de nuevo." };
    }
    const q = question as Record<string, unknown>;
    if (
      typeof q.pregunta !== "string" || !q.pregunta.trim() ||
      q.dificultad !== expected[i] ||
      typeof q.rubrica !== "string" || !q.rubrica.trim()
    ) {
      return { error: "La IA ha devuelto una pregunta incompleta o con dificultad incorrecta. Inténtalo de nuevo." };
    }
    preguntas.push({
      pregunta: q.pregunta.trim(),
      dificultad: q.dificultad as StudyDifficulty,
      rubrica: q.rubrica.trim(),
    });
  }

  return {
    body: {
      resumen: result.resumen.trim(),
      preguntas,
      provider,
    },
  };
}
