export const OFFICIAL_SOURCE_HOSTS = new Set([
  "site.educa.madrid.org",
  "mediateca.educa.madrid.org",
  "www.bocm.es",
  "www.comunidad.madrid",
]);
export const MAX_OFFICIAL_SOURCE_BYTES = 1_000_000;

export type OfficialHtmlResult =
  | { ok: true; text: string }
  | { ok: false; status: string; detail: string };

type FetchLike = typeof fetch;

export async function fetchOfficialHtml(
  rawUrl: string,
  fetchImpl: FetchLike = fetch,
): Promise<OfficialHtmlResult> {
  let current: URL;
  try {
    current = new URL(rawUrl);
  } catch {
    return { ok: false, status: "invalid_url", detail: "La dirección de la fuente no es válida." };
  }

  for (let redirects = 0; redirects <= 3; redirects++) {
    if (
      current.protocol !== "https:" ||
      current.username ||
      current.password ||
      current.port ||
      !OFFICIAL_SOURCE_HOSTS.has(current.hostname.toLowerCase())
    ) {
      return {
        ok: false,
        status: "blocked_destination",
        detail: "Destino HTTPS no incluido en la lista de dominios oficiales permitidos.",
      };
    }

    let response: Response;
    try {
      response = await fetchImpl(current.toString(), {
        redirect: "manual",
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "EXCELENCIA-4ESO educational source reader",
        },
        signal: AbortSignal.timeout(9000),
      });
    } catch (error) {
      return {
        ok: false,
        status: "fetch_error",
        detail: String(error instanceof Error ? error.message : error).slice(0, 180),
      };
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      try { await response.body?.cancel(); } catch { /* ignore cancellation errors */ }
      if (!location) {
        return { ok: false, status: "redirect_without_location", detail: "La redirección no incluye destino." };
      }
      if (redirects === 3) {
        return { ok: false, status: "too_many_redirects", detail: "La fuente supera el máximo de tres redirecciones." };
      }
      try {
        current = new URL(location, current);
      } catch {
        return { ok: false, status: "invalid_redirect", detail: "La redirección contiene una dirección no válida." };
      }
      continue;
    }

    if (!response.ok) {
      try { await response.body?.cancel(); } catch { /* ignore cancellation errors */ }
      return { ok: false, status: "http_error", detail: "HTTP " + response.status };
    }

    const contentType = response.headers.get("content-type") || "";
    if (!/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(contentType)) {
      try { await response.body?.cancel(); } catch { /* ignore cancellation errors */ }
      return {
        ok: false,
        status: "unsupported_content_type",
        detail: "Tipo de contenido no compatible: " + contentType.slice(0, 100),
      };
    }

    const declared = Number(response.headers.get("content-length") || "0");
    if (Number.isFinite(declared) && declared > MAX_OFFICIAL_SOURCE_BYTES) {
      try { await response.body?.cancel(); } catch { /* ignore cancellation errors */ }
      return { ok: false, status: "source_too_large", detail: "La fuente supera el límite de lectura de 1 MB." };
    }
    if (!response.body) {
      return { ok: false, status: "empty_body", detail: "La fuente no contiene cuerpo de respuesta." };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_OFFICIAL_SOURCE_BYTES) {
          await reader.cancel();
          return { ok: false, status: "source_too_large", detail: "La fuente supera el límite de lectura de 1 MB." };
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
    return { ok: true, text: new TextDecoder().decode(bytes) };
  }

  return { ok: false, status: "too_many_redirects", detail: "La fuente supera el máximo de redirecciones." };
}
