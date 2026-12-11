// Independent request examples used to verify the public MCP surface and wire contract.
export const rulePackage = {
  primaryArtifact: { type: "RULE", name: "Allocate", planType: "Plan1" },
  rules: [{ name: "Allocate", planType: "Plan1", script: { language: "CALCSCRIPT", source: "SET UPDATECALC OFF;" } }],
};
export const rulesetPackage = {
  primaryArtifact: { type: "RULESET", name: "Allocate" },
  rulesets: [{ name: "Allocate", mergeVariables: true, steps: [{ sequence: 1, type: "RULE", targetName: "Existing Rule", targetPlanType: "Plan1" }] }],
};
export const formDefinition = {
  name: "Input", cubeName: "Plan1", parentPath: "/Library",
  gridDefinition: { rowAxisDefinition: { dimensions: ["Account"], segments: [[["Sales"]]] } },
};
export const dashboardDefinition = {
  name: "Review", folderPath: "/Library",
  layout: { type: "scrollable", items: [{ component: "revenue", x: 0, y: 0, w: 12, h: 4 }] },
  components: [{ key: "revenue", form: { id: "form-uuid" }, visualization: { type: "grid" } }],
};
export const grid = { pov: ["Working"], columns: [["Jan"]], rows: [{ headers: ["Sales"], data: [123] }] };
export const authoringCases = [];
const add = (name, input, method, path, body, query = {}, readOnly = false, reply) =>
  authoringCases.push({ name, input, method, path, body, query, readOnly, reply });
for (const kind of ["rule", "ruleset"]) {
  const pkg = kind === "rule" ? rulePackage : rulesetPackage;
  const scope = kind === "rule" ? { planType: "Plan1" } : {};
  const located = { name: "Allocate", ...scope };
  const collection = `/calcmanager/${kind}s`;
  add(`list-epm-${kind}-packages`, { ...scope, name: "Allocate" }, "GET", collection, undefined, { ...scope, name: "Allocate" }, true);
  add(`get-epm-${kind}-package`, located, "GET", `${collection}/Allocate`, undefined, scope, true);
  add(`create-epm-${kind}-package`, { package: pkg }, "POST", collection, pkg);
  add(`replace-epm-${kind}-package`, { name: "Allocate", package: pkg }, "PUT", `${collection}/Allocate`, pkg);
  add(`validate-epm-${kind}-package`, { package: pkg }, "POST", `${collection}/validate`, pkg, { mode: "VALIDATE_ONLY" }, false, { status: "success", deployed: false });
  add(`validate-epm-saved-${kind}`, { ...located, rtps: { Version: "Working" } }, "POST", `${collection}/Allocate/validate`, { rtps: { Version: "Working" } }, { ...scope, mode: "VALIDATE_ONLY" }, false, { status: "success", deployed: false });
  add(`deploy-epm-${kind}`, located, "POST", `${collection}/Allocate/deploy`, undefined, scope);
  add(`delete-epm-${kind}`, { ...located, deleteFrom: "BOTH" }, "DELETE", `${collection}/Allocate`, undefined, { ...scope, deleteFrom: "BOTH" });
  add(`run-epm-business-${kind}`, { name: "Allocate", parameters: { Version: "Working" } }, "POST", "/jobs", { jobType: kind === "rule" ? "RULES" : "RULESET", jobName: "Allocate", parameters: { Version: "Working" } }, {}, false, { status: -1, jobId: 42 });
}
add("list-epm-forms", { limit: 3 }, "GET", "/objects", undefined, { q: JSON.stringify({ objectType: "Form" }), limit: "3" }, true);
add("list-epm-dashboards", { offset: 5 }, "GET", "/objects", undefined, { q: JSON.stringify({ objectType: "Composite Form" }), offset: "5" }, true);
add("get-epm-form-definition", { form: "Input" }, "GET", "/formdefinitions/Input", undefined, { includeAllProperties: "true" }, true);
add("create-epm-form", { definition: formDefinition }, "POST", "/formdefinitions", formDefinition);
add("update-epm-form", { form: "Input", changes: { description: "", smartPushes: [] } }, "PATCH", "/formdefinitions/Input", { description: "", smartPushes: [] });
add("replace-epm-form", { form: "Input", definition: formDefinition }, "PUT", "/formdefinitions/Input", formDefinition);
add("delete-epm-form", { form: "Input" }, "DELETE", "/formdefinitions/Input");
add("get-epm-form-data", { form: "Input", page: ["Actual", "US"], fields: "gridInfo,pov" }, "GET", "/forms/Input/data", undefined, { page: ["Actual", "US"], fields: "gridInfo,pov" }, true);
add("export-epm-form-data", { form: "Input", options: { page: ["Actual"], overrideMembers: ["Sales"] } }, "POST", "/forms/Input/exportdata", { page: ["Actual"], overrideMembers: ["Sales"] });
add("import-epm-form-data", { form: "Input", data: { dataGrid: grid, dryRun: true } }, "POST", "/forms/Input/importdata", { dataGrid: grid, dryRun: true });
const slices = { requiredSlices: [{ dimensions: { Account: ["Sales"], Entity: ["US"] } }], includeDiagnostics: true };
add("find-epm-forms-by-slices", slices, "POST", "/semanticfoundation/forms/action/findbyslices", slices, {}, true);
add("get-epm-dashboard-definition", { dashboard: "Review" }, "GET", "/dashboarddefinitions/Review", undefined, {}, true);
add("create-epm-dashboard", { definition: dashboardDefinition }, "POST", "/dashboarddefinitions", dashboardDefinition);
add("update-epm-dashboard", { dashboard: "Review", changes: { instructions: "Review monthly." } }, "PATCH", "/dashboarddefinitions/Review", { instructions: "Review monthly." });
add("replace-epm-dashboard", { dashboard: "Review", definition: dashboardDefinition }, "PUT", "/dashboarddefinitions/Review", dashboardDefinition);
add("update-epm-dashboard-component", { dashboard: "Review", componentKey: "2_0", changes: { title: "Revenue" } }, "PATCH", "/dashboarddefinitions/Review/components/2_0", { title: "Revenue" });
add("delete-epm-dashboard", { dashboard: "Review" }, "DELETE", "/dashboarddefinitions/Review");
add("export-epm-dashboard-data", { dashboard: "Review", options: { components: ["2_0"], globalPov: { Scenario: "Plan" } } }, "POST", "/dashboards/Review/exportdata", { components: ["2_0"], globalPov: { Scenario: "Plan" } });
const importData = { components: [{ key: "2_0", dataGrid: grid }], dashboardRulePrompts: { Version: "Working" } };
add("import-epm-dashboard-data", { dashboard: "Review", data: importData }, "POST", "/dashboards/Review/importdata", importData);
