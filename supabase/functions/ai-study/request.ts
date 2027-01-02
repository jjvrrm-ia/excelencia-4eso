export type LimitedJsonResult =
  | { body: Record<string, unknown>; error?: never; status?: never }
  | { error: string; status: number; body?: never };

export async function readJsonBodyLimited(
  req: Request,
  maxBytes: number,
): Promise<LimitedJsonResult> {
  const declaredHeader = req.headers.get("content-length");
  if (declaredHeader !== null) {
    const declared = Number(declaredHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { error: "La petición supera el tamaño máximo permitido.", status: 413 };
    }
  }
  if (!req.body) return { error: "La petición no contiene datos JSON.", status: 400 };

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { error: "La petición supera el tamaño máximo permitido.", status: 413 };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: "La petición JSON debe ser un objeto.", status: 400 };
    }
    return { body: parsed as Record<string, unknown> };
  } catch {
    return { error: "La petición JSON no tiene un formato válido.", status: 400 };
  }
}
