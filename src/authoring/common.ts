import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { epmRequest, EpmOperationError } from "../oracle-client.js";

export const text = z.string().min(1).refine(v => v.trim().length > 0 && !v.includes("\0"), "Use a nonblank string without NUL characters.");
export const identifier = text.refine(v => v !== "." && v !== "..", "Dot path segments are not artifact identifiers.");
export const application = identifier.optional().describe("Exact application name; omitted uses server EPM_APPLICATION. Credentials are always server-side.");
export const artifact = identifier.describe("Exact artifact name or REST UUID where supported. Supply raw text, not URL-encoded text; the server encodes it once.");
export const jsonObject = z.record(z.string(), z.json());
export const stringMap = z.record(z.string(), z.string());
export const docRoot = "https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/";
export type Args = Record<string, any>;
export type Request = { path: string; method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown };
export type ToolSpec = {
  name: string; title: string; description: string; doc: string;
  input: z.ZodRawShape; readOnly?: boolean; idempotent?: boolean;
  resultKind?: "validation" | "job" | "data";
  request: (args: Args) => Request;
};
export type Observe = (label: string, action: () => Promise<CallToolResult>) => Promise<CallToolResult>;

export function appPath(app: string | undefined, suffix: string): string {
  const name = app ?? process.env.EPM_APPLICATION?.trim();
  if (!name) throw new EpmOperationError("EPM_APPLICATION_REQUIRED", "Provide application or configure EPM_APPLICATION.");
  if (!identifier.safeParse(name).success) throw new EpmOperationError("EPM_APPLICATION_INVALID", "Invalid application identifier.");
  return `/HyperionPlanning/rest/v3/applications/${encodeURIComponent(name)}${suffix}`;
}
export const segment = (value: string): string => encodeURIComponent(value);
export function query(path: string, values: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, String(item));
  }
  return params.size ? `${path}?${params}` : path;
}

// Inspect only documented result envelopes, never arbitrary nested cell values or scripts.
function needsReview(data: unknown, kind?: ToolSpec["resultKind"]): boolean {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const result = data as Record<string, unknown>;
  const states = [result.status, result.state, result.importStatus];
  if (states.some(s => typeof s === "string" && ["error", "failed", "failure", "partial_success", "warning"].includes(s.toLowerCase()))) return true;
  if (typeof result.status === "number" && result.status !== 0 && result.status !== -1) return true;
  if (typeof result.numRejectedCells === "number" && result.numRejectedCells > 0) return true;
  for (const key of ["callbackFailures", "dashboardRuleFailures", "errors"]) {
    const value = result[key];
    if (Array.isArray(value) && value.length > 0) return true;
  }
  if (kind === "validation" && result.status !== "success") return true;
  const children = kind === "validation" ? result.rules : kind === "data" ? result.components : undefined;
  if (Array.isArray(children) && children.some(child => needsReview(child))) return true;
  if (children && typeof children === "object" && !Array.isArray(children)
      && Object.values(children).some(child => needsReview(child))) return true;
  return false;
}

export function registerSpecs(server: McpServer, specs: ToolSpec[], observe: Observe): void {
  for (const spec of specs) {
    server.registerTool(spec.name, {
      title: spec.title,
      description: `${spec.description}\n\nReturns structuredContent.data with Oracle's response preserved, including optional settings and diagnostics. Missing fields are not fabricated. Application defaults to EPM_APPLICATION. HTTP acceptance alone is not proof of business success. ${spec.readOnly ? "Read-only in intent." : "May change Oracle state; do not blindly retry after a timeout or partial result."}\nReference: ${docRoot}${spec.doc}`,
      inputSchema: spec.input,
      outputSchema: { data: z.json(), outcome: z.enum(["response_received", "submitted", "needs_review"]) },
      annotations: { readOnlyHint: spec.readOnly ?? false, destructiveHint: !spec.readOnly,
        idempotentHint: spec.idempotent ?? spec.readOnly ?? false, openWorldHint: true },
    }, async (raw) => {
      const result = await observe(spec.title, async () => {
        const args = z.strictObject(spec.input).parse(raw);
        const request = spec.request(args);
        const data = await epmRequest<z.infer<ReturnType<typeof z.json>>>(request.path, {
          method: request.method ?? "GET",
          ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        });
        const review = needsReview(data, spec.resultKind)
          || (spec.resultKind === "validation" && args.mode === "VALIDATE_AND_DEPLOY"
            && (!data || typeof data !== "object" || Array.isArray(data) || data.deployed !== true));
        const outcome = review ? "needs_review" : spec.resultKind === "job" ? "submitted" : "response_received";
        const message = review ? "Oracle reported an error, warning, rejection, partial result, or an unconfirmed validation/deployment outcome. Inspect data before proceeding."
          : spec.resultKind === "job" ? "Oracle returned the job submission result. Use get-epm-job-status with its jobId to verify completion; submission is not completion."
          : "Oracle returned the operation response. Inspect data for saved values, warnings, and operation-specific outcomes.";
        const payload = { data, outcome };
        // Also expose the payload to MCP clients that consume only text content.
        return { content: [{ type: "text", text: message }, { type: "text", text: JSON.stringify(payload) }], structuredContent: payload, isError: review };
      });
      if (!spec.readOnly && ["EPM_TIMEOUT", "EPM_ABORTED", "EPM_NETWORK_ERROR", "EPM_RESPONSE_FORMAT", "EPM_RESPONSE_TOO_LARGE"].includes(String(result._meta?.errorCode))) {
        result._meta = { ...result._meta, outcomeUncertain: true };
        result.content.push({ type: "text", text: "The Oracle outcome is uncertain. Inspect the artifact, job, or data before retrying; this request may already have taken effect." });
      }
      return result;
    });
  }
}
