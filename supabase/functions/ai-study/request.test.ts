import { readJsonBodyLimited } from "./request.ts";

Deno.test("accepts a bounded JSON object", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "search", profile: "JAVIER RECIO" }),
  });
  const result = await readJsonBodyLimited(request, 1024);
  if ("error" in result || result.body.action !== "search") throw new Error("Valid JSON object rejected");
});

Deno.test("rejects malformed JSON, arrays and missing bodies", async () => {
  const malformed = await readJsonBodyLimited(new Request("https://example.test", {
    method: "POST", body: "{",
  }), 1024);
  const array = await readJsonBodyLimited(new Request("https://example.test", {
    method: "POST", body: "[]",
  }), 1024);
  const empty = await readJsonBodyLimited(new Request("https://example.test", {
    method: "POST",
  }), 1024);
  if (!("error" in malformed) || malformed.status !== 400) throw new Error("Malformed JSON accepted");
  if (!("error" in array) || array.status !== 400) throw new Error("JSON array accepted");
  if (!("error" in empty) || empty.status !== 400) throw new Error("Missing body accepted");
});

Deno.test("rejects a streamed body that exceeds the byte limit", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"payload":"too large"}'));
        controller.close();
      },
    }),
    duplex: "half",
  });
  const result = await readJsonBodyLimited(request, 8);
  if (!("error" in result) || result.status !== 413) throw new Error("Oversized stream accepted");
});
