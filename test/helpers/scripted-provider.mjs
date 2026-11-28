// A scripted model for end-to-end tests: a local OpenAI-compatible server (node:http, 127.0.0.1, random port) that answers
// POST /v1/chat/completions with server-sent events, one deterministic reply per request. No network, no key.
// `respond(request, seen)` picks the reply; `request` is `{ n, body }` and `seen` the requests so far. Every request is kept.
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const text = (content) => ({ content });
export const toolCall = (name, args, id = `call_${name}`) => ({ tool: { id, name, arguments: JSON.stringify(args) } });

function chunks(reply, model) {
  const base = { id: "chatcmpl-scripted", object: "chat.completion.chunk", created: 1, model };
  const out = [];
  if (reply.tool) {
    const { id, name, arguments: args } = reply.tool;
    out.push({ ...base, choices: [{ index: 0, delta: { role: "assistant", content: null, tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: args } }] }, finish_reason: null }] });
    out.push({ ...base, choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] });
  } else {
    out.push({ ...base, choices: [{ index: 0, delta: { role: "assistant", content: reply.content }, finish_reason: null }] });
    out.push({ ...base, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
  }
  out.push({ ...base, choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });
  return out;
}

/** Starts the server. Returns `{ port, baseUrl, requests, close }`. */
export async function startScriptedProvider(respond, { model = "scripted-1" } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    const parts = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      if (req.method !== "POST" || !req.url.endsWith("/chat/completions")) {
        res.writeHead(404).end();
        return;
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(parts).toString("utf8"));
      } catch {
        res.writeHead(400).end();
        return;
      }
      const request = { n: requests.length + 1, body };
      requests.push(request);
      let reply;
      try {
        reply = respond(request, requests);
      } catch (error) {
        res.writeHead(500).end(String(error));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      for (const c of chunks(reply, model)) res.write(`data: ${JSON.stringify(c)}\n\n`);
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise((ok, bad) => server.once("error", bad).listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  return {
    port,
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () => new Promise((ok) => (server.closeAllConnections?.(), server.close(ok))),
  };
}

/** Declares the scripted provider in `<home>/models.json`; returns the `--model` value. */
export function declareProvider(home, baseUrl, model = "scripted-1") {
  mkdirSync(home, { recursive: true });
  const models = { providers: { scripted: { baseUrl, api: "openai-completions", apiKey: "not-a-real-key", models: [{ id: model, name: "Scripted", reasoning: false, input: ["text"], contextWindow: 32000, maxTokens: 4000, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }] } } };
  writeFileSync(join(home, "models.json"), JSON.stringify(models, null, 2));
  return `scripted/${model}`;
}

/** Every text a request carries, flattened: system, user and tool messages. */
export const messageTexts = (body, role) =>
  (body.messages ?? [])
    .filter((m) => !role || m.role === role)
    .map((m) => (typeof m.content === "string" ? m.content : Array.isArray(m.content) ? m.content.map((p) => p.text ?? "").join("\n") : ""));
