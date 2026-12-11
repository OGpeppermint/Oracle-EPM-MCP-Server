import { z } from "zod";
import { application, appPath, artifact, jsonObject, segment, text, type ToolSpec } from "./common.js";
import { dataGrid, importOptions } from "./forms.js";

const visualization = z.looseObject({
  type: z.enum(["area", "bar", "bubble", "column", "combination", "doughnut", "funnel", "gauge", "geomap", "grid", "line", "pie", "pyramid", "radar", "sankey", "scatter", "table", "tile", "waterfall"]).optional(),
  resourceProperties: jsonObject.optional(), options: jsonObject.optional(), advanced: jsonObject.optional(),
}).describe("Source-specific visualization properties. Waterfall directions belong in resourceProperties and differ for form versus ad hoc sources. Do not duplicate a named property in options or advanced.");
const component = z.looseObject({ key: text, title: z.string().optional(),
  form: jsonObject.optional().describe("Existing form source, e.g. {id: <form REST UUID>}. Other documented source-specific properties can be supplied on the component."),
  visualization: visualization.optional(),
}).describe("Component definition. Each key is unique within this request. Additional Oracle source/visualization settings are passed through, not silently dropped. Use documented fields for the source type.");
const layout = z.looseObject({
  type: z.enum(["scrollable", "autofit"]).optional(),
  items: z.array(z.looseObject({ component: text, x: z.number().int().nonnegative(), y: z.number().int().nonnegative(),
    w: z.number().int().positive(), h: z.number().int().positive() }).refine(v => v.x + v.w <= 12, "Scrollable item x+w must not exceed 12.")).optional(),
  preset: z.string().optional(),
}).describe("Scrollable uses a 12-column canvas and 1-16 components. Autofit supports 1-12 components with single/row/column/grid presets or documented binary split-tree properties; maximum depth 6. Row/column presets support at most two components; weights must total 100. Additional documented layout properties are preserved.");
const dashboardShape = {
  name: text, description: z.string().optional(), instructions: z.string().optional(), instructionsEnabled: z.boolean().optional(),
  parentId: text.optional(), folderPath: text.optional(),
  settings: jsonObject.optional().describe("Dashboard settings for POV, borders, backgrounds, styles and title behavior. Quick Analysis disables global POV; custom colors require the default style."),
  layout: layout.optional(), components: z.array(component).min(1).max(16),
  rules: z.array(jsonObject).optional().describe("Dashboard rule associations. To opt into source-form save callbacks in create/replace, use {id:<component client key>, cube:<plan type>, calcType:3}; embedding a form alone does not opt in."),
};
function validateDefinition(v: Record<string, any>, ctx: z.RefinementCtx): void {
  if (v.parentId && v.folderPath) ctx.addIssue({ code: "custom", message: "Use parentId OR folderPath, not both." });
  if (v.components) {
    const keys = v.components.map((c: { key: string }) => c.key);
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: "Component keys must be unique." });
    if (v.layout?.type === "autofit" && keys.length > 12) ctx.addIssue({ code: "custom", message: "Autofit supports at most 12 components." });
    for (const item of v.layout?.items ?? []) {
      if (!keys.includes(item.component)) ctx.addIssue({ code: "custom", message: "Layout references an unknown component key." });
    }
    for (const rule of v.rules ?? []) {
      if (rule.calcType === 3 && !keys.includes(rule.id)) ctx.addIssue({ code: "custom", message: "Source-form association id must be a component client key." });
    }
  }
}
const definition = z.looseObject(dashboardShape).superRefine((v, ctx) => {
  validateDefinition(v, ctx);
  if (!v.parentId && !v.folderPath) ctx.addIssue({ code: "custom", message: "Supply an existing destination folder using parentId or folderPath." });
});
const changes = z.looseObject(dashboardShape).partial().refine(v => Object.values(v).some(x => x !== undefined && x !== null), "Provide dashboard properties to update.").superRefine(validateDefinition);
const componentChanges = component.omit({ key: true }).partial().refine(v => !Object.hasOwn(v, "key"), "Do not put key in the component update body.")
  .refine(v => Object.values(v).some(x => x !== undefined && x !== null), "Provide component properties to update.");
const target = { application, dashboard: artifact };
const definitionPath = (i: Record<string, any>) => appPath(i.application, `/dashboarddefinitions/${segment(i.dashboard)}`);
const access = "Supports current Planning dashboards, not legacy dashboards, Infolets or composite forms. Requires Service Administrator or Interactive User granular role, plus dashboard edit access for existing definitions and access to referenced folders/sources. ";
const keys = "After create/replace/restructuring, GET the saved definition and use the returned persisted component keys; request client keys are mapped by Oracle and may change. ";
export const dashboardTools: ToolSpec[] = [
  { name: "get-epm-dashboard-definition", title: "Get dashboard authoring definition", readOnly: true,
    description: "Retrieve the supported authoring definition, including settings, layout, components, persisted keys and configured rules. No includeAllProperties flag is documented. " + access + keys,
    doc: "get_dash_def.html", input: target, request: i => ({ path: definitionPath(i) }) },
  { name: "create-epm-dashboard", title: "Create Planning dashboard",
    description: "Create a dashboard from native JSON. Reference existing forms or other supported sources; configure component layout and visualization settings. Source-form save callbacks require an explicit calcType:3 association. " + access + keys,
    doc: "create_dash_def.html", input: { application, definition }, request: i => ({ path: appPath(i.application, "/dashboarddefinitions"), method: "POST", body: i.definition }) },
  { name: "update-epm-dashboard", title: "Update selected dashboard properties",
    description: "PATCH selected dashboard properties. Omitted layout and components are preserved. Use this for metadata-only edits; use the component tool for a targeted component update. Inspect normalization warnings and retrieve effective saved values. " + access + keys,
    doc: "update_dash_def.html", input: { ...target, changes }, request: i => ({ path: definitionPath(i), method: "PATCH", body: i.changes }) },
  { name: "replace-epm-dashboard", title: "Replace dashboard definition",
    description: "PUT a complete intended dashboard definition. GET first to retain wanted settings, sources, layouts and rule associations; use PATCH for selective edits. Inspect normalization warnings. " + access + keys,
    doc: "replace_dash_def.html", input: { ...target, definition }, request: i => ({ path: definitionPath(i), method: "PUT", body: i.definition }) },
  { name: "update-epm-dashboard-component", title: "Update one dashboard component",
    description: "PATCH one component using a persisted component key from GET, without rebuilding the dashboard layout. Do not include key in changes. Supply only intended component properties and observe source-specific visualization requirements. " + access,
    doc: "update_dash_comp.html", input: { ...target, componentKey: artifact.describe("Persisted component key from get-epm-dashboard-definition, e.g. 2_0; not the original create-request key."), changes: componentChanges },
    request: i => ({ path: `${definitionPath(i)}/components/${segment(i.componentKey)}`, method: "PATCH", body: i.changes }) },
  { name: "delete-epm-dashboard", title: "Delete Planning dashboard", description: "Delete the identified dashboard. Check its use and references first. " + access,
    doc: "delete_dash.html", input: target, request: i => ({ path: definitionPath(i), method: "DELETE" }) },
  { name: "export-epm-dashboard-data", title: "Export dashboard data and run load callbacks", resultKind: "data",
    description: "Export all or selected dashboard components. Executes persisted load rules/callbacks and can change cube data. Requires Service Administrator and effective dashboard/source read access. Inspect aggregate SUCCESS/PARTIAL_SUCCESS/FAILED and component results; HTTP 200 does not prove all components succeeded. Uses persisted component keys, optional POV overrides and configured callback prompts.",
    doc: "export_dash_data.html", input: { ...target, options: z.looseObject({
      components: z.array(text).optional().describe("Persisted component keys to export; omit for all."),
      globalPov: jsonObject.optional(), componentPov: z.record(z.string(), jsonObject).optional(),
      componentRulePrompts: jsonObject.optional().describe("Prompt structure for the configured component callbacks, indexed as required by Oracle's contract."),
    }).optional() }, request: i => ({ path: appPath(i.application, `/dashboards/${segment(i.dashboard)}/exportdata`), method: "POST", body: i.options ?? {} }) },
  { name: "import-epm-dashboard-data", title: "Import dashboard data and run save callbacks", resultKind: "data",
    description: "Save data to selected writable form-backed components and process dashboard/form save callbacks. Non-form sources are unsupported. Requires Service Administrator, dashboard/source read access and underlying cell-write/activity permissions, not dashboard definition-edit permission. A processed HTTP 201 can contain FAILED or PARTIAL_SUCCESS. Inspect each component, callbackFailures and dashboardRuleFailures; successful components may remain saved after another fails. dryRun can still run form load rules. Dashboard-global Groovy rules have no form operation.grid context.",
    doc: "import_dash_data.html", input: { ...target, data: z.looseObject({
      components: z.array(z.looseObject({ key: text.describe("Persisted component key from GET."), dataGrid, ...importOptions })).min(1),
      ...importOptions, globalPov: jsonObject.optional(), dashboardRulePrompts: jsonObject.optional(),
    }) }, request: i => ({ path: appPath(i.application, `/dashboards/${segment(i.dashboard)}/importdata`), method: "POST", body: i.data }) },
];
