# Rules, forms, and dashboards

Last reviewed: 2026-12-11

The server exposes 37 native Oracle Planning tools in addition to its original 15 tools. Each tool publishes its input schema, field descriptions, side-effect annotations, access requirements, response guidance, and a link to the corresponding Oracle reference through MCP `tools/list`. These tools use native JSON REST endpoints; they do not build, upload, or import LCM snapshots.

## Common contract

- Every tool accepts optional `application`, falling back to server `EPM_APPLICATION`. Oracle credentials remain server-side. No additional environment variables are required.
- Pass raw names and identifiers, including spaces, Unicode, `%`, `:`, `/`, and `|`. The server URL-encodes path/query values once. Script and JSON payload strings are preserved; do not XML-encode them.
- The routes below are relative to `/HyperionPlanning/rest/v3/applications/{application}`. Rule endpoints identify Calculation Manager artifacts by exact name. Form/dashboard endpoints accept the identifier supported by Oracle; prefer returned REST UUIDs over potentially ambiguous names.
- Results contain `structuredContent: {data, outcome}`. The same object is serialized in a text content block for clients that consume only text. `data` preserves Oracle's successful response, including unknown fields and diagnostics; empty successful bodies become `{}`. Omitted properties are not fabricated.
- `response_received` means a response was received, not that every business operation succeeded. `submitted` means a rule job was submitted; poll its returned `jobId` with `get-epm-job-status`. `needs_review` flags recognized failures, warnings, rejected cells, partial results, or unconfirmed validation/deployment outcomes. These results set `isError: true` but retain `data`.
- HTTP errors return sanitized guidance and `_meta.requestId`/`errorCode`, rather than raw Oracle error bodies. Writes are never automatically retried. Timeout, cancellation, network, response-format, and response-size failures on mutating tools also set `_meta.outcomeUncertain: true`: inspect Oracle before resubmitting.
- Annotations describe side effects; they do not enforce permissions or ask for confirmation. Oracle enforces the configured identity's roles and artifact permissions. Incoming MCP client authentication remains separate planned work. Annotations are conservative: validation tools are marked mutating because they also support `VALIDATE_AND_DEPLOY`.
- Input validation catches structural mistakes, not semantic validity against a live application. Nested extensible objects preserve additional documented Oracle properties. Some bounded contracts reject unknown fields. Use the exposed schema and Oracle reference for the exact accepted shape.

`isError` alone does not distinguish a rejected request from a partially completed operation. Inspect `structuredContent` when present: a `needs_review` result can contain saved cells and callback failures together, and need not include `_meta.errorCode`. Caught HTTP/transport failures instead provide safe error guidance and usually no Oracle response payload. SDK validation failures may occur before handler metadata is assigned. Normalization warnings in a returned `warnings` array are preserved but do not, by themselves, set `needs_review`; inspect them even when `isError` is false.

For example, an import can return a payload like the following with `isError: true`:

```json
{
  "data": { "numAcceptedCells": 1, "numRejectedCells": 2 },
  "outcome": "needs_review"
}
```

Treat accepted and rejected cells separately; resubmitting the whole operation could repeat callbacks or additive writes. These counters are illustrative, not a complete response schema.

These contracts were checked against Oracle documentation and mocked requests. They have not been exercised against a live tenant. Endpoint availability, scripts, dimensions, members, folders, and permissions must be checked in your environment.

## Rules and rulesets: 18 tools

In the table, replace `{kind}` with `rule` or `ruleset` in tool names and `{collection}` with `rules` or `rulesets` in paths. This gives two tools per row. Rule list/get/saved-validation/deploy/delete operations require `planType`; rulesets do not take a plan-type query. Optional `name` on list is an exact match, not a search expression.

| Tool pattern | Method and relative route | Arguments and use |
| --- | --- | --- |
| `list-epm-{kind}-packages` | GET `/calcmanager/{collection}` | Optional exact `name`; rules require `planType`. No documented paging. |
| `get-epm-{kind}-package` | GET `/calcmanager/{collection}/{name}` | Required `name`; rules require `planType`. Retrieve complete supported authoring data before editing. |
| `create-epm-{kind}-package` | POST `/calcmanager/{collection}` | Required `package`. Creates a new primary artifact; existing primary names fail. Does not validate, deploy, or execute. |
| `replace-epm-{kind}-package` | PUT `/calcmanager/{collection}/{name}` | Required `name` and complete `package`; name must match `primaryArtifact.name`. Plan type belongs in the package. Omission does not delete other repository artifacts. |
| `validate-epm-{kind}-package` | POST `/calcmanager/{collection}/validate` | Required `package`; `mode` defaults to `VALIDATE_ONLY`. Validation substitutions belong in variable references. |
| `validate-epm-saved-{kind}` | POST `/calcmanager/{collection}/{name}/validate` | Required `name`, rule `planType`; optional `mode` and string-valued `rtps` map for saved CALCSCRIPT references. |
| `deploy-epm-{kind}` | POST `/calcmanager/{collection}/{name}/deploy` | Required `name`, rule `planType`. Deploys the saved definition to Planning without executing it. No package body. |
| `delete-epm-{kind}` | DELETE `/calcmanager/{collection}/{name}` | Required `name`, rule `planType`, and explicit `deleteFrom`: `CALC_MANAGER`, `PLANNING`, or `BOTH`. Does not cascade; dependencies may block removal. |
| `run-epm-business-{kind}` | POST `/jobs` | Required deployed `name`; optional `parameters` map with applicable RTPs. Submits only `RULES` or `RULESET` jobs. Poll for completion. |

Authoring, validation, and deployment require Service Administrator. Execution requires Service Administrator or Power User with Rule Launch permission. Ruleset operations may involve included rules and nested rulesets; do not assume a transaction spanning artifacts. `BOTH` deletion is sequential and can partially complete. See Oracle's [rule packages](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_create_calculation_manager_rule_package.html), [ruleset packages](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_create_calculation_manager_ruleset_package.html), and [rule execution](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/rules.html).

### Package inputs and lifecycle

A rule package contains `primaryArtifact` with `type: "RULE"`, an exact `name`, optional matching `planType`, exactly one entry in `rules`, and optionally `variables`. Each rule supplies `name`, `planType`, and `script: {language: "CALCSCRIPT" | "GROOVY", source}`. Optional fields include display labels, execution settings, and variable references. Rulesets are not allowed inside a rule package.

A ruleset package uses `primaryArtifact.type: "RULESET"` and includes the primary definition in `rulesets`. Each ruleset has `name`, `mergeVariables`, and ordered `steps` with positive `sequence`, `type`, and `targetName`. A `RULE` step requires `targetPlanType`; a `RULESET` step omits it. Include referenced nested ruleset definitions; referenced rules may already exist. Optional `rules` can carry rule definitions.

Variable definitions support data types, scopes, prompt text, defaults, dimensions, limits, coordinates, and dynamic-member settings. References support order, visibility, overrides, validation substitutions, and missing-value options. The published schema documents these fields. Variable names must be unique within a package. Scope-specific requirements and member expressions are also validated by Oracle.

Example arguments for `create-epm-rule-package` (replace names and script for your cube):

```json
{
  "application": "Vision",
  "package": {
    "primaryArtifact": { "type": "RULE", "name": "Refresh Calculations", "planType": "Plan1" },
    "rules": [{
      "name": "Refresh Calculations",
      "planType": "Plan1",
      "script": { "language": "CALCSCRIPT", "source": "SET UPDATECALC OFF;\nCALC ALL;" }
    }]
  }
}
```

Create saves the definition only. To validate a saved rule, call `validate-epm-saved-rule` with `name`, `planType`, and `mode: "VALIDATE_ONLY"`. Inspect overall and per-rule diagnostics before calling `deploy-epm-rule`. Use `run-epm-business-rule` only when execution is intended, then poll the returned job ID. The example script calculates data if executed; creating or deploying it alone does not run it.

Both validation tools also accept `VALIDATE_AND_DEPLOY`. That mode can import/update definitions and deploy only after overall validation success; warnings do not pass. The server requires `status: "success"` and, for this mode, `deployed: true` before treating the response as free of review flags. `rtps` on saved validation applies to CALCSCRIPT validation, not Groovy prompt values. See [payload validation](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_validate_rule_package_payload.html) and [saved-package validation](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_validate_existing_rule_package.html).

## Forms: 10 tools

| Tool | Method and relative route | Arguments and use |
| --- | --- | --- |
| `list-epm-forms` | GET `/objects` | Optional `q`, `offset`, `limit` (1–5000), `fields`, `orderBy`. Enforces object type `Form`. |
| `get-epm-form-definition` | GET `/formdefinitions/{form}` | Required `form`; `includeAllProperties` defaults to true. Optional dimension/segment inclusion flags. |
| `create-epm-form` | POST `/formdefinitions` | Required `definition` with `name`, `cubeName`, `gridDefinition`, and an existing `parentId` or `parentPath`. |
| `update-epm-form` | PATCH `/formdefinitions/{form}` | Required `form` and nonempty `changes`. Null/omitted top-level fields preserve values; supplied lists replace existing lists. |
| `replace-epm-form` | PUT `/formdefinitions/{form}` | Required `form` and complete `definition`. Explicitly retain wanted settings and associations. |
| `delete-epm-form` | DELETE `/formdefinitions/{form}` | Required `form`. Deletes the definition. |
| `get-epm-form-data` | GET `/forms/{form}/data` | Required `form`; optional `page`, `displayMemberAs`, `memberAliasDelimiter`, `forceStartExpanded`, `filterMembers`, `fields`. |
| `export-epm-form-data` | POST `/forms/{form}/exportdata` | Required `form`; optional `options` for page, display, projection, expansion, filtering and overrides. Executes load rules. |
| `import-epm-form-data` | POST `/forms/{form}/importdata` | Required `form` and `data` containing `dataGrid` and optional import settings. Can save cells and execute activities. |
| `find-epm-forms-by-slices` | POST `/semanticfoundation/forms/action/findbyslices` | Required `requiredSlices`; optional `preferredSlices`, `candidateFormNames`, `includeDiagnostics`, `headerPreviewLimit` (0–100), `headerPreviewFormLimit` (0–50). |

Discovery requires Service Administrator. Definition operations require the applicable Service Administrator/Power User role and artifact/folder permissions. Slice search requires Application Administrator. Data operations honor form/member access and activity permissions. See Oracle's [form definitions](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_get_form_definition.html), [object discovery](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_query_application_objects.html), and [slice matching](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_find_forms_by_member_slices.html).

### Layouts, missing properties, and selective edits

Definitions support descriptions, instructions, visibility, POV/page/row/column axes, dimension and segment display properties, suppression settings, business-rule associations, Smart Push settings, and custom menus. Axis dimensions may be a homogeneous list of names or enriched objects. Row/column segments may be member matrices or enriched segment objects. Assignment of real cube dimensions and member selection semantics remain Oracle validations.

`includeAllProperties` requests both documented display-property groups; it does not force every field to appear. Defaults, unset values, and unavailable values can still be omitted. Forms without Smart Push associations omit `smartPushes` and `smartPushOptions`. Missing properties remain unknown unless Oracle documents their meaning. See [enriched form properties](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/form_def_parents.html#emn_xjf_flc__enriched_axis_properties).

Formula row/column segments are unsupported for authoring through these definition APIs. `showFormula` and `displayMemberFormula` are member-formula display settings, not formula-row expressions. Do not reconstruct or replace a formula-bearing layout from an incomplete response. For a description-only change, use `update-epm-form`:

```json
{ "form": "Revenue Input", "changes": { "description": "Monthly revenue entry" } }
```

PATCH is not a recursive grid merge: supplying `gridDefinition` rebuilds the whole layout. Omitting it preserves layout. Supplied association arrays replace their lists; `[]` clears them. PUT has broader replacement effects: omitted descriptions/instructions clear, omitted `hidden` becomes false, and omitted authored rule/Smart Push/menu associations are removed. See [PATCH](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_update_form_definition.html) and [PUT](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_replace_form_definition.html).

### Data reads, exports, imports, and search

GET form data is a grid read, not a complete form-definition export. `page` is an ordered member array sent as repeated `page` query parameters following Oracle's example. Begin with `fields: "gridInfo,pov"` to establish coordinates and retrieve only the grid needed. POST export supports additional display modes and `overrideMembers`; do not target the same dimension in `filterMembers` and `overrideMembers`. It executes before/after-load rules using saved defaults and does not return cell-note/supporting-detail arrays. See [GET data](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/get_export_form_data.html) and [POST export](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_export_form_data_and_run_form_load_rules.html).

Import `dataGrid` uses ordered `pov`, `columns`, and `rows`, with each row supplying `headers` and aligned `data`. Optional `cellNotes` and `supportingDetail` align with submitted cells. Use coordinates and member names from an export rather than guessed axis order. Import settings include:

- `formPage`: page-dimension/member map, distinct from ordered grid POV coordinates.
- `aggregateEssbaseData`: false replaces accepted values; true adds numeric values and rejects nonnumeric types.
- `dryRun`: skips submitted cell saves and save activities, but loading the form can still execute load rules and change data.
- `cellNotesOption`: `Skip`, `Append`, or `Overwrite`; `dateFormat` and `strictDateValidation` control supported date parsing.
- `customParams`: string-valued diagnostic flags `IncludeRejectedCells`, `IncludeRejectedCellsWithDetails`, and `IncludeUpdatedCellsWithDetails`. Detail lists are capped at 100; updated-cell details can reload the form and rerun load rules.
- `rulePrompts`: default prompt values and callback-specific prompts for existing before/after-save associations; it does not attach new rules.

Null/empty cell values skip updates. `#missing` or `#mi` can clear writable cells when aggregation is false. Partial rejections can coexist with saved values and executed callbacks/Smart Pushes; inspect counters and failures before any retry. See [form import and save activities](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/pbcs_import_form_data_and_run_form_save_activities.html).

Slice search accepts objects such as `{"dimensions":{"Account":["Sales"],"Entity":["US"]}}` in `requiredSlices`. Required slices are correlated intersections; preferred slices affect ranking without relaxing requirements. Inspect diagnostics for indeterminate results. Header previews do not guarantee cell writability.

## Dashboards: 9 tools

| Tool | Method and relative route | Arguments and use |
| --- | --- | --- |
| `list-epm-dashboards` | GET `/objects` | Optional `q`, `offset`, `limit`, `fields`, `orderBy`. Enforces historical object type `Composite Form`. |
| `get-epm-dashboard-definition` | GET `/dashboarddefinitions/{dashboard}` | Required `dashboard`. Retrieve saved settings, layout, components, keys, and rules. |
| `create-epm-dashboard` | POST `/dashboarddefinitions` | Required `definition` with name, destination folder, and components. |
| `update-epm-dashboard` | PATCH `/dashboarddefinitions/{dashboard}` | Required `dashboard` and `changes`. Omitted layout/components are preserved. |
| `replace-epm-dashboard` | PUT `/dashboarddefinitions/{dashboard}` | Required `dashboard` and complete `definition`. GET first to retain wanted properties. |
| `update-epm-dashboard-component` | PATCH `/dashboarddefinitions/{dashboard}/components/{componentKey}` | Required `dashboard`, persisted `componentKey`, and `changes`; do not put `key` in changes. |
| `delete-epm-dashboard` | DELETE `/dashboarddefinitions/{dashboard}` | Required `dashboard`. Deletes the dashboard. |
| `export-epm-dashboard-data` | POST `/dashboards/{dashboard}/exportdata` | Required `dashboard`; optional `options` with component keys, POV overrides, and callback prompts. Can execute load callbacks. |
| `import-epm-dashboard-data` | POST `/dashboards/{dashboard}/importdata` | Required `dashboard` and `data.components` with persisted `key`, `dataGrid`, and import options. Saves form-backed components only. |

Definition APIs support current dashboards, not legacy dashboards, Infolets, or composite forms returned by broad object discovery. They require Service Administrator or Interactive User granular role and applicable artifact/folder/source permissions; existing-definition access requires dashboard edit access. Data export/import requires Service Administrator and effective dashboard/source access; writes also require cell/activity permissions, but do not require dashboard-definition edit permission. See [dashboard retrieval](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/get_dash_def.html), [export](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/export_dash_data.html), and [import](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/import_dash_data.html).

### Dashboard authoring

Supply `parentId` OR `folderPath` for an existing destination folder. Components have unique request keys, optional titles, source configuration, and visualization settings. The schema supports common chart/grid types and preserves additional documented source/layout properties. Scrollable layout uses a 12-column canvas with up to 16 components; each item's `x + w` must not exceed 12. Autofit supports up to 12 components; consult the schema/reference for presets, split trees, and weights.

Example `create-epm-dashboard` arguments referencing an existing form:

```json
{
  "definition": {
    "name": "Revenue Review",
    "folderPath": "/Library",
    "layout": {
      "type": "scrollable",
      "items": [{ "component": "revenue", "x": 0, "y": 0, "w": 12, "h": 4 }]
    },
    "components": [{
      "key": "revenue",
      "title": "Revenue",
      "form": { "id": "REPLACE_WITH_EXISTING_FORM_UUID" },
      "visualization": { "type": "grid" }
    }]
  }
}
```

Oracle maps client keys to persisted component keys. GET the saved definition after creation, replacement, or restructuring and use the returned keys for later component edits and data operations. To opt into source-form save callbacks during create/replace, include a dashboard rule association `{id: <component client key>, cube: <plan type>, calcType: 3}`. Embedding a form alone does not opt in. Inspect normalization warnings and effective saved values. See [dashboard creation](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/create_dash_def.html) and [component updates](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/update_dash_comp.html).

### Dashboard data operations

Export options support selected persisted `components`, `globalPov`, `componentPov`, and `componentRulePrompts`. Omitting components exports all supported components. Import accepts per-component grids/settings, shared form-import settings, `globalPov`, and `dashboardRulePrompts`. Non-form data sources cannot receive cell writes.

Both operations may execute configured callbacks. Inspect aggregate `SUCCESS`, `PARTIAL_SUCCESS`, or `FAILED`, every component result, `callbackFailures`, and `dashboardRuleFailures`. HTTP 200/201 alone does not establish success, and successful components may remain saved after another component fails. Import `dryRun` can still run form load rules. Dashboard-global Groovy rules have no form `operation.grid` context.

## Verification and deployment

`npm run verify:authoring` builds the server and checks every new tool through an in-memory MCP client against mocked Oracle responses. Tests cover wire contracts, published metadata, encoded names, payload preservation, omission semantics, validation/deployment outcomes, partial failures, structural rejection before network calls, and non-retried uncertain writes. `npm run release:check` adds existing configuration, logging, OAuth, shutdown, Oracle-client, HTTP, stdio, and dependency-notice checks.

Rebuild/restart the server, or rebuild its container image and recreate its container, to load these tools. This source change does not redeploy a running Docker stack. Refresh MCP tool discovery in the client after restarting and confirm 52 tools. See [updating an existing installation](../README.md#updating-an-existing-installation). Generic job submission and LCM/snapshot operations remain unavailable.
