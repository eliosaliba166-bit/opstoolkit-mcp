// Smoke test: starts the built server over stdio against a local mock of the Apify API.
// No real Apify calls are made and nothing is billed.
import { spawn } from "node:child_process";
import http from "node:http";
import assert from "node:assert/strict";

const seen = [];
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body || "{}") });
    res.setHeader("content-type", "application/json");
    if (req.url.includes("domain-rank-lookup")) {
      res.statusCode = 402;
      return res.end(JSON.stringify({ error: { type: "not-enough-usage-to-run-paid-actor", message: "limit" } }));
    }
    res.end(JSON.stringify(Array.from({ length: 5 }, (_, i) => ({ id: i, text: "x".repeat(20000) }))));
  });
});
await new Promise((r) => mock.listen(0, "127.0.0.1", r));
const port = mock.address().port;

const child = spawn(process.execPath, ["dist/index.js"], {
  env: { ...process.env, APIFY_TOKEN: "test-token-123", OPSTOOLKIT_API_BASE: `http://127.0.0.1:${port}` },
  stdio: ["pipe", "pipe", "inherit"],
});
let buf = "";
const waiters = new Map();
child.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    waiters.get(msg.id)?.(msg);
  }
});
const rpc = (id, method, params = {}) =>
  new Promise((resolve) => {
    waiters.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });

const init = await rpc(1, "initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "smoke", version: "0" },
});
assert.equal(init.result.serverInfo.name, "opstoolkit-mcp");
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

const list = await rpc(2, "tools/list");
const tools = list.result.tools;
assert.ok(tools.length >= 10 && tools.length <= 12, `tool count ${tools.length}`);
for (const t of tools) {
  assert.match(t.description, /\$\d/, `${t.name} description lacks a price`);
  assert.equal(t.inputSchema.type, "object");
}
console.log(`tools/list OK: ${tools.length} tools`);

const call = await rpc(3, "tools/call", { name: "local_business_leads", arguments: { categories: ["dentist"], location: "Austin, TX" } });
assert.ok(!call.result.isError);
assert.match(call.result.content[0].text, /showing \d+ of 5 items/);
const req = seen[0];
assert.ok(req.url.startsWith("/v2/acts/opstoolkit~local-business-leads/run-sync-get-dataset-items"));
assert.equal(req.auth, "Bearer test-token-123");
assert.equal(req.body.maxResults, 25);
assert.ok(req.url.includes("maxTotalChargeUsd=1"));
console.log("tools/call OK (mocked): truncation note, default maxResults, spend cap, auth header");

const missing = await rpc(4, "tools/call", { name: "company_contact_finder", arguments: {} });
assert.ok(missing.result.isError);
const err = await rpc(5, "tools/call", { name: "domain_rank_lookup", arguments: { domains: ["a.com"] } });
assert.ok(err.result.isError && /402/.test(err.result.content[0].text));
console.log("error handling OK");

child.kill();
mock.close();
