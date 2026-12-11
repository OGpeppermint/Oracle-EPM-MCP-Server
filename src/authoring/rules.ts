import { z } from "zod";
import { EpmOperationError } from "../oracle-client.js";
import { application, appPath, artifact, identifier, jsonObject, query, segment, stringMap, text, type ToolSpec } from "./common.js";

const planType = identifier.describe("Application plan type name, such as Plan1; not an arbitrary display label or different Essbase cube name.");
const variableReference = z.looseObject({
  sequence: z.number().int().positive().describe("Positive reference order, unique within this rule."),
  variableName: text.describe("Name of a variable defined in the package variables array."),
  hidden: z.boolean().optional(), useAsOverrideValue: z.boolean().optional(),
  value: z.string().optional().describe("Reference override, represented as a string."),
  validationValue: z.string().optional().describe("Validation substitution; nonempty value takes precedence over value."),
  allowMissing: z.boolean().optional(),
});
const variable = z.looseObject({
  name: text,
  scope: z.looseObject({ level: z.enum(["APPLICATION", "PLAN_TYPE", "RULE", "RULESET"]),
    planType: planType.optional(), ruleName: text.optional() }).describe("PLAN_TYPE and RULE scopes need planType; RULE also needs ruleName. Use Oracle's scope contract for other applicable properties."),
  dataType: z.enum(["STRING", "STRING_AS_NUMBER", "INTEGER", "NUMERIC", "REAL", "PERCENT", "DATE_AS_NUMBER", "DIMENSION", "MEMBER", "MEMBERS", "CELL_REFERENCE", "MEMBER_RANGE", "SMARTLIST"]),
  promptText: z.string().optional(), defaultValue: z.string().optional(), useLastValue: z.boolean().optional(), allowMissing: z.boolean().optional(),
  dimension: text.optional(), dimensionType: text.optional(), dimensionInputMode: z.enum(["NAME", "TYPE"]).optional(), dynamicMemberParent: text.optional(),
  limits: z.looseObject({ kind: z.enum(["LIST", "EXPRESSION", "SMARTLIST", "MINMAX"]), values: z.array(z.string()).optional(),
    expression: z.string().optional(), smartListName: z.string().optional(), min: z.string().optional(), max: z.string().optional() }).optional()
    .describe("LIST needs values; EXPRESSION needs expression; SMARTLIST needs smartListName; MINMAX needs min or max. Bounds and values are strings."),
  coordinates: z.array(z.looseObject({ dimension: text, promptText: z.string().optional(), defaultExpression: z.string().optional() })).optional(),
});
const rule = z.looseObject({
  name: text, planType,
  script: z.strictObject({ language: z.enum(["CALCSCRIPT", "GROOVY"]), source: text.describe("Complete script text. Special characters are preserved; do not XML-encode it.") }),
  displayLabel: z.string().optional(),
  executionOptions: z.looseObject({ enablePreProcessing: z.boolean().optional(), enablePostProcessing: z.boolean().optional(),
    enableNotifications: z.boolean().optional(), disabled: z.boolean().optional() }).optional(),
  variableReferences: z.array(variableReference).optional(),
});
const ruleset = z.looseObject({
  name: text, mergeVariables: z.boolean().describe("Whether to merge shared prompts across steps."),
  steps: z.array(z.looseObject({ sequence: z.number().int().positive(), type: z.enum(["RULE", "RULESET"]),
    targetName: text, targetPlanType: planType.optional() }).superRefine((v, ctx) => {
      if (v.type === "RULE" && !v.targetPlanType) ctx.addIssue({ code: "custom", message: "RULE steps require targetPlanType." });
      if (v.type === "RULESET" && v.targetPlanType !== undefined) ctx.addIssue({ code: "custom", message: "RULESET steps omit targetPlanType." });
    })).describe("Sequence determines order. Include every referenced nested RULESET definition; RULE steps may refer to existing accessible rules."),
  variableReferences: z.array(variableReference.extend({ stepPath: z.array(z.number().int().positive()).min(1), ruleName: text })).optional(),
});
function packageSchema(kind: "rule" | "ruleset") {
  return z.looseObject({
    primaryArtifact: z.looseObject({ type: z.literal(kind === "rule" ? "RULE" : "RULESET"), name: text, planType: planType.optional() }),
    variables: z.array(variable).optional(),
    rules: kind === "rule" ? z.array(rule).length(1) : z.array(rule).optional(),
    rulesets: kind === "rule" ? z.array(ruleset).max(0).optional() : z.array(ruleset).min(1),
  }).superRefine((p, ctx) => {
    const primary = kind === "rule" ? p.rules?.[0] : p.rulesets?.find(r => r.name === p.primaryArtifact.name);
    if (!primary || primary.name !== p.primaryArtifact.name) ctx.addIssue({ code: "custom", message: "primaryArtifact must identify an included definition." });
    if (kind === "rule" && p.primaryArtifact.planType && p.primaryArtifact.planType !== p.rules?.[0]?.planType)
      ctx.addIssue({ code: "custom", message: "Primary planType must match the rule definition." });
    const names = p.variables?.map(v => v.name) ?? [];
    if (new Set(names).size !== names.length) ctx.addIssue({ code: "custom", message: "Package variable names must be unique." });
  }).describe("Native Calculation Manager JSON package, not an LCM ZIP. Include referenced variable definitions and complete intended artifact settings. Additional documented Oracle properties are preserved.");
}
const mode = z.enum(["VALIDATE_ONLY", "VALIDATE_AND_DEPLOY"]).default("VALIDATE_ONLY")
  .describe("VALIDATE_ONLY has no import/deploy effect. VALIDATE_AND_DEPLOY can create/update definitions and deploy them only after overall success; warnings do not pass. Neither executes rules.");

export const ruleTools: ToolSpec[] = [];
for (const kind of ["rule", "ruleset"] as const) {
  const collection = `/calcmanager/${kind}s`;
  const base = { application };
  const located = { ...base, name: artifact.describe(`Exact Calculation Manager ${kind} name, not a Planning UUID.`), ...(kind === "rule" ? { planType } : {}) };
  const pkg = packageSchema(kind);
  const path = (i: Record<string, any>, suffix = "") => appPath(i.application, `${collection}/${segment(i.name)}${suffix}`);
  const locationQuery = (i: Record<string, any>) => kind === "rule" ? { planType: i.planType } : {};
  const lifecycle = "Service Administrator required. Create/replace only save in Calculation Manager; validation, deployment to Planning, and execution are separate. "
    + (kind === "ruleset" ? "Included rules and nested rulesets participate in import; do not assume cross-artifact atomicity. " : "A rule package contains exactly one rule and no rulesets. ");
  ruleTools.push(
    { name: `list-epm-${kind}-packages`, title: `List Calculation Manager ${kind} packages`, readOnly: true,
      description: `Discover saved ${kind} packages. Optional name selects an exact artifact, not a wildcard or substring; a missing exact name can return 404. No pagination parameters are documented. Service Administrator required.`,
      doc: `pbcs_list_calculation_manager_${kind}_packages.html`,
      input: { ...base, ...(kind === "rule" ? { planType } : {}), name: text.optional().describe("Optional exact-name selection; omit to list the scope.") },
      request: i => ({ path: query(appPath(i.application, collection), { ...locationQuery(i), name: i.name }) }) },
    { name: `get-epm-${kind}-package`, title: `Get Calculation Manager ${kind} package`, readOnly: true,
      description: `Retrieve the saved ${kind} package before editing. Returns script sources, variables, references and, for rulesets, ordered steps. Preserve intended settings when preparing a replacement. No includeAllProperties flag is documented. Service Administrator required.`,
      doc: `pbcs_get_calculation_manager_${kind}_package.html`, input: located,
      request: i => ({ path: query(path(i), locationQuery(i)) }) },
    { name: `create-epm-${kind}-package`, title: `Create Calculation Manager ${kind} package`,
      description: `Create a new primary ${kind} using native JSON. Fails if the primary artifact already exists. ${lifecycle}`,
      doc: `pbcs_create_calculation_manager_${kind}_package.html`, input: { ...base, package: pkg },
      request: i => ({ path: appPath(i.application, collection), method: "POST", body: i.package }) },
    { name: `replace-epm-${kind}-package`, title: `Replace Calculation Manager ${kind} package`,
      description: `Replace an existing primary ${kind} with complete intended package definitions. GET first; this is not PATCH, and omission is not an instruction to delete repository artifacts. Plan types belong in the package, not the query. ${lifecycle}`,
      doc: `pbcs_replace_calculation_manager_${kind}_package.html`, input: { ...base, name: artifact, package: pkg },
      request: i => {
        if (i.name !== i.package.primaryArtifact.name) throw new EpmOperationError("EPM_PACKAGE_IDENTITY", "Replacement name must match primaryArtifact.name.");
        return { path: path(i), method: "PUT", body: i.package };
      } },
    { name: `validate-epm-${kind}-package`, title: `Validate supplied ${kind} package`, resultKind: "validation",
      description: `Validate a submitted package before saving, or explicitly validate-and-deploy. Runtime validation substitutions go on variableReferences.validationValue/value, not an rtps wrapper. HTTP 200 can contain status:error; inspect status, deployed and per-rule diagnostics. ${lifecycle}`,
      doc: `pbcs_validate_${kind}_package_payload.html`, input: { ...base, mode, package: pkg },
      request: i => ({ path: query(appPath(i.application, `${collection}/validate`), { mode: i.mode }), method: "POST", body: i.package }) },
    { name: `validate-epm-saved-${kind}`, title: `Validate saved ${kind} package`, resultKind: "validation",
      description: `Validate the package already saved in Calculation Manager. Optional rtps supplies string prompt values for CALCSCRIPT validation; this map does not apply Groovy prompt values. Inspect JSON status and deployed, not HTTP success alone. ${lifecycle}`,
      doc: `pbcs_validate_existing_${kind}_package.html`, input: { ...located, mode, rtps: stringMap.optional().describe("Optional variable-name to validation-value map for saved CALCSCRIPT references.") },
      request: i => ({ path: query(path(i, "/validate"), { ...locationQuery(i), mode: i.mode }), method: "POST",
        ...(i.rtps === undefined ? {} : { body: { rtps: i.rtps } }) }) },
    { name: `deploy-epm-${kind}`, title: `Deploy saved ${kind} to Planning`,
      description: `Deploy the saved Calculation Manager package to Planning. Accepts no replacement package and does not execute it. Validate first if a validation gate is needed. Inspect returned artifact references; a ruleset deployment can include several artifacts. Service Administrator required.`,
      doc: `pbcs_deploy_${kind}_package.html`, input: located,
      request: i => ({ path: query(path(i, "/deploy"), locationQuery(i)), method: "POST" }) },
    { name: `delete-epm-${kind}`, title: `Delete Calculation Manager or deployed ${kind}`,
      description: `Delete from the explicitly selected repository. CALC_MANAGER removes the authoring definition but leaves Planning; PLANNING removes the deployed artifact but leaves authoring; BOTH performs both without a shared transaction. Dependencies can block deletion; it does not cascade. Service Administrator required. A successful empty response is represented as {}.`,
      doc: `pbcs_delete_calculation_manager_${kind}.html`, input: { ...located,
        deleteFrom: z.enum(["CALC_MANAGER", "PLANNING", "BOTH"]).describe("Required here to make the deletion scope explicit. Oracle itself defaults to CALC_MANAGER.") },
      request: i => ({ path: query(path(i), { ...locationQuery(i), deleteFrom: i.deleteFrom }), method: "DELETE" }) },
    { name: `run-epm-business-${kind}`, title: `Execute deployed business ${kind}`, resultKind: "job",
      description: `Submit execution of an existing deployed ${kind}. Can modify cube data. Supply exact jobName and applicable RTP parameters; defaults apply when omitted. For unmerged ruleset prompts, use qualified rule/nested-step paths; hidden prompts can ignore supplied overrides. Returns job status/ID; poll get-epm-job-status to establish completion. Requires Service Administrator or Power User with Rule Launch permission.`,
      doc: kind === "rule" ? "rules.html" : "ruleset.html", input: { ...base, name: artifact.describe("Exact deployed rule/ruleset job name."),
        parameters: jsonObject.optional().describe("Oracle job parameters keyed by actual runtime-prompt names, including qualified ruleset prompt paths where required.") },
      request: i => ({ path: appPath(i.application, "/jobs"), method: "POST", body: { jobType: kind === "rule" ? "RULES" : "RULESET", jobName: i.name, ...(i.parameters === undefined ? {} : { parameters: i.parameters }) } }) },
  );
}
