import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpecs, type Observe } from "./common.js";
import { ruleTools } from "./rules.js";
import { discoveryTools, formTools } from "./forms.js";
import { dashboardTools } from "./dashboards.js";

export const authoringTools = [...ruleTools, ...discoveryTools, ...formTools, ...dashboardTools];
export function registerAuthoringTools(server: McpServer, observe: Observe): void {
  registerSpecs(server, authoringTools, observe);
}
