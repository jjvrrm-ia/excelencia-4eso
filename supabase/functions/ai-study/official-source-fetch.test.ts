import { fetchOfficialHtml, MAX_OFFICIAL_SOURCE_BYTES } from "./official-source-fetch.ts";

const allowed = "https://www.bocm.es/source";
function assertEquals(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error("Expected " + JSON.stringify(expected) + ", received " + JSON.stringify(actual));
  }
}

Deno.test("accepts HTML from an allowed HTTPS host", async () => {
  const result = await fetchOfficialHtml(allowed, async () =>
    new Response("<h1>Currículo</h1>", { headers: { "content-type": "text/html; charset=utf-8" } })
  );
  assertEquals(result, { ok: true, text: "<h1>Currículo</h1>" });
});

Deno.test("blocks a redirect to a non-allowlisted host before fetching it", async () => {
  let calls = 0;
  const result = await fetchOfficialHtml(allowed, async () => {
    calls++;
    return new Response(null, { status: 302, headers: { location: "https://example.com/steal" } });
  });
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, "blocked_destination");
  assertEquals(calls, 1);
});

Deno.test("follows a redirect to another allowed host", async () => {
  const visited: string[] = [];
  const result = await fetchOfficialHtml(allowed, async (input) => {
    visited.push(String(input));
    if (visited.length === 1) {
      return new Response(null, { status: 302, headers: { location: "https://mediateca.educa.madrid.org/page" } });
    }
    return new Response("contenido", { headers: { "content-type": "text/html" } });
  });
  assertEquals(result, { ok: true, text: "contenido" });
  assertEquals(visited.length, 2);
});

Deno.test("stops after three redirects", async () => {
  let calls = 0;
  const result = await fetchOfficialHtml(allowed, async () => {
    calls++;
    return new Response(null, { status: 302, headers: { location: "/next" } });
  });
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, "too_many_redirects");
  assertEquals(calls, 4);
});

Deno.test("rejects declared bodies larger than one megabyte", async () => {
  const result = await fetchOfficialHtml(allowed, async () =>
    new Response("x", {
      headers: { "content-type": "text/html", "content-length": String(MAX_OFFICIAL_SOURCE_BYTES + 1) },
    })
  );
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, "source_too_large");
});

Deno.test("rejects streamed bodies larger than one megabyte without Content-Length", async () => {
  const oversized = new Uint8Array(MAX_OFFICIAL_SOURCE_BYTES + 1);
  const result = await fetchOfficialHtml(allowed, async () =>
    new Response(oversized, { headers: { "content-type": "text/html" } })
  );
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, "source_too_large");
});

Deno.test("rejects unsupported content types", async () => {
  const result = await fetchOfficialHtml(allowed, async () =>
    new Response("binary", { headers: { "content-type": "application/octet-stream" } })
  );
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, "unsupported_content_type");
});

Deno.test("reports non-success HTTP responses", async () => {
  const result = await fetchOfficialHtml(allowed, async () => new Response("no", { status: 503 }));
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, "http_error");
});

Deno.test("rejects invalid URLs and disallowed URL features", async () => {
  const invalid = await fetchOfficialHtml("not a URL", async () => new Response("unused"));
  const credentials = await fetchOfficialHtml("https://user:pass@www.bocm.es/path", async () => new Response("unused"));
  const customPort = await fetchOfficialHtml("https://www.bocm.es:8443/path", async () => new Response("unused"));
  assertEquals(invalid.ok, false);
  if (!invalid.ok) assertEquals(invalid.status, "invalid_url");
  assertEquals(credentials.ok, false);
  if (!credentials.ok) assertEquals(credentials.status, "blocked_destination");
  assertEquals(customPort.ok, false);
  if (!customPort.ok) assertEquals(customPort.status, "blocked_destination");
});

Deno.test("rejects plain text even when the response is text/*", async () => {
  const result = await fetchOfficialHtml(allowed, async () =>
    new Response("not HTML", { headers: { "content-type": "text/plain; charset=utf-8" } })
  );
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, "unsupported_content_type");
});
