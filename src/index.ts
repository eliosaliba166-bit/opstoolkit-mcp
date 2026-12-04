#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { TOOLS } from "./tools.js";

const VERSION = "0.1.0";
const ACTOR_OWNER = "opstoolkit";

// Settings come from the environment so the user stays in control of cost and output size.
const API_BASE = (process.env.OPSTOOLKIT_API_BASE || "https://api.apify.com").replace(/\/+$/, "");
const MAX_ITEMS = positiveInt(process.env.OPSTOOLKIT_MAX_ITEMS, 100);
const MAX_CHARS = positiveInt(process.env.OPSTOOLKIT_MAX_CHARS, 40000);
const TIMEOUT_MS = positiveInt(process.env.OPSTOOLKIT_TIMEOUT_SECS, 290) * 1000;
// Per-call spending cap, sent to Apify as maxTotalChargeUsd. 0 disables the cap.
const MAX_COST_USD = Number.isFinite(Number(process.env.OPSTOOLKIT_MAX_COST_USD))
  ? Number(process.env.OPSTOOLKIT_MAX_COST_USD)
  : 1;

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const fail = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

function redact(text: string, token: string): string {
  return token ? text.split(token).join("[token]") : text;
}

/** Truncate the item list so the reply fits MAX_CHARS, and say what was left out. */
function formatItems(items: unknown[]): string {
  const total = items.length;
  const kept: unknown[] = [];
  let used = 2;
  for (const item of items) {
    const piece = JSON.stringify(item);
    if (kept.length > 0 && used + piece.length + 1 > MAX_CHARS) break;
    kept.push(item);
    used += piece.length + 1;
  }
  let text = JSON.stringify(kept, null, 1);
  if (text.length > MAX_CHARS * 1.5) text = JSON.stringify(kept); // fall back to compact JSON
  if (total === 0) return "The Actor finished but returned no items. Check the input, or the run may have been filtered or empty (empty results are usually not charged).";
  if (kept.length < total) {
    text += `\n\nNote: showing ${kept.length} of ${total} items (output limited to about ${MAX_CHARS} characters). The remaining items were produced and billed by Apify but not shown. Narrow the request, or raise OPSTOOLKIT_MAX_CHARS.`;
  } else if (total >= MAX_ITEMS) {
    text += `\n\nNote: output is capped at ${MAX_ITEMS} items per call (OPSTOOLKIT_MAX_ITEMS). The Actor may have produced more. Use a smaller request or run it in batches.`;
  }
  return text;
}

async function runActor(actor: string, input: Record<string, unknown>): Promise<ToolResult> {
  const token = process.env.APIFY_TOKEN?.trim() ?? "";
  if (!token) {
    return fail(
      "APIFY_TOKEN is not set. Create a token in Apify Console (Settings, API and integrations) and set it in this MCP server's environment. Runs are billed to your own Apify account.",
    );
  }

  const params = new URLSearchParams({ format: "json", clean: "true", limit: String(MAX_ITEMS) });
  if (MAX_COST_USD > 0) params.set("maxTotalChargeUsd", String(MAX_COST_USD));
  const url = `${API_BASE}/v2/acts/${ACTOR_OWNER}~${actor}/run-sync-get-dataset-items?${params}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    const body = await res.text();
    if (!res.ok) {
      let detail = body.slice(0, 600);
      try {
        const parsed = JSON.parse(body) as { error?: { message?: string; type?: string } };
        if (parsed.error?.message) detail = `${parsed.error.type ?? "error"}: ${parsed.error.message}`;
      } catch {
        /* keep raw text */
      }
      const hints: Record<number, string> = {
        400: "The Actor rejected the input. Check the fields.",
        401: "Apify rejected the token. Check APIFY_TOKEN.",
        402: "Apify reports a payment or spending limit problem. Check your Apify plan, credit and limits.",
        404: "Actor not found. Check that the opstoolkit Actor is still published.",
        408: "The run did not finish within Apify's 5 minute synchronous limit. Retry with a smaller request.",
        429: "Apify rate limit reached. Wait and retry.",
      };
      return fail(redact(`Apify returned HTTP ${res.status}. ${hints[res.status] ?? ""}\n${detail}`.trim(), token));
    }
    let items: unknown;
    try {
      items = JSON.parse(body);
    } catch {
      return fail("Apify returned a response that is not JSON.");
    }
    return { content: [{ type: "text", text: formatItems(Array.isArray(items) ? items : [items]) }] };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    const msg = aborted
      ? `The request timed out after ${TIMEOUT_MS / 1000} seconds. Retry with a smaller request.`
      : `Request to Apify failed: ${err instanceof Error ? err.message : String(err)}`;
    return fail(redact(msg, token));
  } finally {
    clearTimeout(timer);
  }
}

const server = new Server(
  { name: "opstoolkit-mcp", version: VERSION },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { title: t.title, readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request): Promise<ToolResult> => {
  const tool = TOOLS.find((t) => t.name === request.params.name);
  if (!tool) return fail(`Unknown tool: ${request.params.name}`);
  const args = (request.params.arguments ?? {}) as Record<string, unknown>;
  const missing = (tool.inputSchema.required ?? []).filter((k) => {
    const v = args[k];
    return v === undefined || v === null || (Array.isArray(v) && v.length === 0);
  });
  if (missing.length > 0) return fail(`Missing required input: ${missing.join(", ")}`);
  const input = { ...(tool.defaults ?? {}), ...args };
  return runActor(tool.actor, input);
});

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`opstoolkit-mcp ${VERSION} ready on stdio (${TOOLS.length} tools)`);
