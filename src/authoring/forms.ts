import { z } from "zod";
import { application, appPath, artifact, jsonObject, query, segment, stringMap, text, type ToolSpec } from "./common.js";

const dimension = z.looseObject({
  name: text, hidden: z.boolean().optional(), displayName: z.boolean().optional(), displayAlias: z.boolean().optional(),
  displayMemberFormula: z.boolean().optional(), displayMemberFormulaDescription: z.boolean().optional(),
  drillOnSharedMembers: z.boolean().optional(), startExpanded: z.boolean().optional(), dimensionWidth: z.number().int().optional(),
  showCurrency: z.boolean().optional(), showQualifiedName: z.enum(["never", "asNeeded", "always"]).optional(),
  allowFlexibleDefinition: z.boolean().optional(), displayConsolidationOperators: z.boolean().optional(),
});
const dimensions = z.union([z.array(text).min(1), z.array(dimension).min(1)])
  .describe("Dimension names OR enriched dimension objects, homogeneous within an axis. Assign every required cube dimension exactly once across axes.");
const matrix = z.array(z.array(z.string()));
const enrichedSegment = z.looseObject({
  members: matrix.describe("One selection array per axis dimension, in dimension order."), exclude: matrix.optional(), excludeAll: matrix.optional(),
  properties: z.looseObject({ hidden: z.boolean().optional(), readOnly: z.boolean().optional(), suppressMissing: z.boolean().optional(),
    suppressInvalidScenarioTps: z.boolean().optional(), addSeparator: z.boolean().optional(), suppressHierarchy: z.boolean().optional(),
    showFormula: z.boolean().optional().describe("Display member formulas, not author a formula row."), size: z.number().int().optional() }).optional(),
  dimensionProperties: z.array(z.looseObject({ dimension: text, enableDropdown: z.boolean().optional() })).optional()
    .describe("Row-segment dimension properties only; not supported for column segments."),
});
const applyDimensions = z.looseObject({ toAllDimensions: z.boolean().optional(), sourceDimension: z.number().int().nonnegative().optional() });
const applySegments = z.looseObject({ toAllSegments: z.boolean().optional(), sourceSegment: z.number().int().nonnegative().optional() });
const segmentAxis = z.looseObject({ dimensions, segments: z.union([z.array(matrix), z.array(enrichedSegment)]),
  applyDimensionProperties: applyDimensions.optional(), applySegmentProperties: applySegments.optional() });
const gridDefinition = z.looseObject({
  povAxisDefinition: z.looseObject({ dimensions, members: z.union([z.array(z.string()), matrix]), applyDimensionProperties: applyDimensions.optional() }).optional(),
  pageAxisDefinition: z.looseObject({ dimensions, members: matrix, exclude: matrix.optional(), excludeAll: matrix.optional(), applyDimensionProperties: applyDimensions.optional() }).optional(),
  rowAxisDefinition: segmentAxis.optional(), columnAxisDefinition: segmentAxis.optional(),
  suppressMissingBlocks: z.boolean().optional(), suppressMissingRows: z.boolean().optional(), suppressMissingColumns: z.boolean().optional(),
  suppressMissingRowsNative: z.boolean().optional(), suppressMissingSuppressesZero: z.boolean().optional(), suppressInvalidScenarioTps: z.boolean().optional(),
  suppressInvalidColumns: z.boolean().optional(), suppressInvalidRows: z.boolean().optional(),
  predictionSupportForDynCalcMbrs: z.boolean().optional(), autoCorrectSegments: z.boolean().optional(),
}).describe("Complete form layout. POV uses one member per dimension; page uses selection arrays; row/column segments use member matrices or enriched objects. Formula segments and POV exclusions are unsupported. Supplying this field to PATCH rebuilds the layout, not a recursive merge. Additional documented properties are preserved.");

const formShape = {
  name: text, cubeName: text, parentId: z.string().optional(), parentPath: z.string().optional(),
  description: z.string().optional(), instructions: z.string().optional(), hidden: z.boolean().optional(), gridDefinition,
  businessRules: z.array(z.strictObject({ name: text, type: z.enum(["RULE", "RULESET"]), planTypeName: text.optional(),
    launchEvents: z.array(z.enum(["beforeLoad", "afterLoad", "beforeSave", "afterSave"])).optional(),
    hidePrompts: z.boolean().optional(), useMembersOnForm: z.boolean().optional() }).superRefine((v, ctx) => {
      if (v.type === "RULE" && !v.planTypeName) ctx.addIssue({ code: "custom", message: "RULE association requires planTypeName." });
      if (v.type === "RULESET" && v.planTypeName !== undefined) ctx.addIssue({ code: "custom", message: "RULESET association omits planTypeName." });
    })).optional().describe("Associates existing deployed rules/rulesets, not new definitions. Lists replace existing associations; [] clears them on PATCH."),
  smartPushOptions: z.strictObject({ runAfterSaveAsynchronously: z.boolean().optional(), suppressMissingRowsNative: z.boolean().optional() }).optional(),
  smartPushes: z.array(z.strictObject({ name: text, runAfterSave: z.boolean().optional(),
    dimensionOptions: z.array(z.strictObject({ dimension: text, useFormContext: z.boolean().optional(), selection: z.string().optional(), excludeSelection: z.string().optional() })).optional() })).optional(),
  customMenus: z.array(z.strictObject({ name: text })).optional().describe("Existing custom menu names in intended order."),
};
const fullDefinition = z.strictObject(formShape).refine(v => !!v.parentId?.trim() || !!v.parentPath?.trim(), "Provide parentId or parentPath for an existing accessible folder; parentId takes precedence.");
const patchShape = Object.fromEntries(Object.entries(formShape).map(([key, schema]) => [key, schema.nullish()]));
const patchDefinition = z.strictObject(patchShape).refine(v => Object.values(v).some(x => x !== null && x !== undefined), "Provide at least one nonnull supported property.");

const cellValue = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export const dataGrid = z.looseObject({ pov: z.array(z.string()), columns: matrix,
  rows: z.array(z.looseObject({ headers: z.array(z.string()), data: z.array(cellValue),
    cellNotes: z.array(z.array(z.looseObject({ contents: z.string() }))).optional(),
    supportingDetail: z.array(jsonObject.nullable()).optional(),
  })) }).describe("Use exported axis order and actual member names. Each row's cellNotes/supportingDetail entries align with its submitted data indexes. Null/empty values skip updates; #missing or #mi clears writable cells when aggregation is false.");
export const rulePrompts = z.looseObject({
  defaults: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  callbacks: jsonObject.optional().describe("beforeSave and afterSave arrays of {name or id, prompts}. Existing attached callbacks only. Qualified paths may be required for unmerged ruleset prompts."),
});
export const importOptions = {
  formPage: stringMap.optional().describe("Page dimension name -> member; not the grid's ordered POV coordinate array."),
  aggregateEssbaseData: z.boolean().optional().describe("Default false: replace accepted values. True adds numeric values to existing cells and rejects nonnumeric types."),
  dryRun: z.boolean().optional().describe("Skips saving submitted cells and save activities, BUT still loads the form and can execute load rules that change data."),
  cellNotesOption: z.enum(["Skip", "Append", "Overwrite"]).optional(),
  dateFormat: z.enum(["MM-DD-YYYY", "DD-MM-YYYY", "YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "YYYY/MM/DD"]).optional(),
  strictDateValidation: z.boolean().optional(),
  customParams: stringMap.optional().describe('String-valued flags: IncludeRejectedCells, IncludeRejectedCellsWithDetails, IncludeUpdatedCellsWithDetails. Use "true"/"false". Updated-cell details reload the form and may rerun load rules; detail lists are capped at 100.'),
  rulePrompts: rulePrompts.optional(),
};
const formExport = {
  page: z.array(z.string()).optional().describe("Selected page members in the saved form's page-dimension order."),
  displayMemberAs: z.enum(["User Preference", "Member Name", "Member Name Then Alias", "Alias Then Member Name", "Alias", "AI Friendly"]).optional(),
  fields: z.string().optional().describe("Comma-separated response fields, e.g. gridInfo,pov,rows,columns. Omit for full supported response."),
  memberAliasDelimiter: z.string().optional(), forceStartExpanded: z.boolean().optional(),
  filterMembers: z.array(z.string()).optional().describe("Restrict saved selections; do not target a dimension also in overrideMembers."),
  overrideMembers: z.array(z.string()).optional().describe("Temporarily replace selections for their dimensions, without editing the form definition."),
};
const target = { application, form: artifact };
const formPath = (i: Record<string, any>, suffix = "") => appPath(i.application, `/formdefinitions/${segment(i.form)}${suffix}`);
const limitation = "Formula row/column segments are unsupported for authoring. Do not reconstruct a formula-bearing layout from an incomplete GET response. Unreturned settings remain unknown unless Oracle documents an omission meaning. ";
export const formTools: ToolSpec[] = [
  { name: "get-epm-form-definition", title: "Get enriched form definition", readOnly: true,
    description: "Read the form's saved layout, settings and associations. Enriched dimension and segment properties are requested by default. includeAllProperties is not an all-fields switch; Oracle can omit defaults/unset fields. No Smart Push associations means no smartPushes or smartPushOptions. Requires Service Administrator or Power User and Form Read access. " + limitation,
    doc: "pbcs_get_form_definition.html", input: { ...target,
      includeAllProperties: z.boolean().default(true).describe("Include both saved display-property groups. Set false to select individual groups below."),
      includeDimensionProperties: z.boolean().optional(), includeSegmentProperties: z.boolean().optional() },
    request: i => ({ path: query(formPath(i), { includeAllProperties: i.includeAllProperties, includeDimensionProperties: i.includeDimensionProperties, includeSegmentProperties: i.includeSegmentProperties }) }) },
  { name: "create-epm-form", title: "Create Planning form definition", description: "Create a form in an existing folder with a complete grid layout. Rule, menu and Smart Push associations must reference existing artifacts. Requires Service Administrator or Power User with application/folder creation access. " + limitation,
    doc: "pbcs_create_form_definition.html", input: { application, definition: fullDefinition },
    request: i => ({ path: appPath(i.application, "/formdefinitions"), method: "POST", body: i.definition }) },
  { name: "update-epm-form", title: "Update selected form properties", description: "PATCH a form. Omitted/null top-level properties preserve saved values; a nonnull association list replaces that list and [] clears it. Empty-string description clears it. For metadata-only edits omit gridDefinition; supplying gridDefinition rebuilds the full grid. Requires Service Administrator or Power User and applicable write access. " + limitation,
    doc: "pbcs_update_form_definition.html", input: { ...target, changes: patchDefinition },
    request: i => ({ path: formPath(i), method: "PATCH", body: i.changes }) },
  { name: "replace-epm-form", title: "Replace complete form definition", description: "PUT the complete intended form definition. GET first and explicitly retain wanted settings and associations. Omitted description/instructions are cleared; omitted hidden becomes false; omitted authored rule/Smart Push/menu associations are removed. Requires Service Administrator or Power User and applicable write access. " + limitation,
    doc: "pbcs_replace_form_definition.html", input: { ...target, definition: fullDefinition },
    request: i => ({ path: formPath(i), method: "PUT", body: i.definition }) },
  { name: "delete-epm-form", title: "Delete Planning form", description: "Delete the identified form definition. Check dependencies and references before removal. Requires Service Administrator or Power User with applicable artifact permissions. An empty successful Oracle response is returned as {}.",
    doc: "pbcs_delete_form_definition.html", input: target, request: i => ({ path: formPath(i), method: "DELETE" }) },
  { name: "get-epm-form-data", title: "Read a form-defined data slice", readOnly: true, resultKind: "data",
    description: "Export the JSON grid defined by a form using GET. First request fields=gridInfo,pov to discover dimensions/page members, then retrieve bounded rows/columns. This is data, not a complete form-definition export; formula expressions are not guaranteed. Requires form/member visibility. Page selections are sent as repeated page query parameters per Oracle's example.",
    doc: "get_export_form_data.html", input: { ...target, page: formExport.page,
      displayMemberAs: z.enum(["MEMBER_NAME", "Member Name", "MEMBER_NAME_THEN_ALIAS", "Member Name Then Alias", "ALIAS_THEN_MEMBER_NAME", "Alias Then Member Name"]).optional(),
      memberAliasDelimiter: formExport.memberAliasDelimiter, forceStartExpanded: formExport.forceStartExpanded,
      filterMembers: formExport.filterMembers, fields: formExport.fields },
    request: ({ application: app, form, ...options }) => ({ path: query(appPath(app, `/forms/${segment(form)}/data`), options) }) },
  { name: "export-epm-form-data", title: "Export form data and run load rules", resultKind: "data",
    description: "POST form export loads the saved form and executes configured beforeLoad/afterLoad rules, which can modify cube data. This is not a read-only alternative to get-epm-form-data. Returns gridInfo,pov,rows,columns; this path does not return cell-note/supporting-detail arrays. Uses saved load-prompt defaults; no arbitrary load-prompt overrides. Requires Form Read plus applicable rule permissions. A callback failure does not roll back earlier effects.",
    doc: "pbcs_export_form_data_and_run_form_load_rules.html", input: { ...target, options: z.strictObject(formExport).optional() },
    request: i => ({ path: appPath(i.application, `/forms/${segment(i.form)}/exportdata`), method: "POST", body: i.options ?? {} }) },
  { name: "import-epm-form-data", title: "Import form data and run save activities", resultKind: "data",
    description: "Load a saved form, apply submitted cells, execute before/after-save rules and associated Smart Pushes. Requires writable cells and applicable activity permissions. Partial cell rejection can coexist with saved values and executed activities. Inspect counters, rejection details and callbackFailures. dryRun still runs load rules. Empty/null values skip updates rather than clear cells. Does not create forms or attach new callbacks.",
    doc: "pbcs_import_form_data_and_run_form_save_activities.html", input: { ...target, data: z.strictObject({ dataGrid, ...importOptions }) },
    request: i => ({ path: appPath(i.application, `/forms/${segment(i.form)}/importdata`), method: "POST", body: i.data }) },
  { name: "find-epm-forms-by-slices", title: "Find forms covering member intersections", readOnly: true,
    description: "Find caller-readable forms covering every required correlated member slice. Preferred slices rank confirmed matches; they do not relax requirements. Inspect diagnostics for indeterminate results; inaccessible forms are omitted. Requires Application Administrator. Optional bounded header previews do not prove that all intersections are writable.",
    doc: "pbcs_find_forms_by_member_slices.html", input: { application,
      requiredSlices: z.array(z.strictObject({ dimensions: z.record(z.string(), z.array(text)) })).min(1),
      preferredSlices: z.array(z.strictObject({ dimensions: z.record(z.string(), z.array(text)) })).optional(),
      candidateFormNames: z.array(text).optional(), includeDiagnostics: z.boolean().optional(),
      headerPreviewLimit: z.number().int().min(0).max(100).optional(), headerPreviewFormLimit: z.number().int().min(0).max(50).optional() },
    request: ({ application: app, ...body }) => ({ path: appPath(app, "/semanticfoundation/forms/action/findbyslices"), method: "POST", body }) },
];

export const discoveryTools: ToolSpec[] = ["Form", "Composite Form"].map(objectType => ({
  name: objectType === "Form" ? "list-epm-forms" : "list-epm-dashboards",
  title: objectType === "Form" ? "Discover Planning forms" : "Discover Planning dashboards", readOnly: true,
  description: `Query application objects with objectType fixed to ${objectType}. Returns IDs, names, paths and available metadata. Use returned identifiers with definition tools. Paginate using offset/limit and hasMore; totalResults is not necessarily a global count. Additional q filters support Oracle's object query language, including business concepts. Service Administrator required. Dashboard discovery uses the historical Composite Form type; definition tools support current dashboards only.`,
  doc: "pbcs_query_application_objects.html", input: { application,
    q: jsonObject.optional().describe("Additional Oracle JSON object filters. The tool enforces its own objectType."),
    offset: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(5000).optional(),
    fields: z.string().optional().describe("Comma-separated response projection, e.g. id,name,objectType,path. Omit to avoid narrowing."), orderBy: z.string().optional() },
  request: i => ({ path: query(appPath(i.application, "/objects"), { q: JSON.stringify({ ...i.q, objectType }), offset: i.offset, limit: i.limit, fields: i.fields, orderBy: i.orderBy }) }),
}));
