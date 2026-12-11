# Oracle EPM NSPB MCP tool reference

Last reviewed: 2026-12-11

The server exposes 52 active tools. This page indexes every tool and describes the original 15 discovery, inspection, and login tools in detail. The 37 native rule/ruleset, form, and dashboard tools are documented in [authoring tools and examples](authoring-tools.md), including schemas, lifecycle guidance, access requirements, side effects, and Oracle references.

## Common behavior

- Oracle authentication uses server-configured Basic credentials or server-managed tokens obtained through local Oracle browser sign-in. Credentials and tokens are never accepted as tool arguments or returned in results.
- HTTP and stdio startup require a valid HTTPS Oracle origin and either Basic credentials or local OAuth configuration. Invalid configuration exits before a transport opens; startup validation makes no Oracle request. `EPM_APPLICATION` remains optional.
- When an `application` argument is optional, omitting it uses `EPM_APPLICATION` from the server environment.
- The original 13 read-only Oracle API tools return a text status message plus `structuredContent.data`, which contains Oracle's response. Native authoring tools additionally serialize their data/outcome payload in text content for clients that do not consume structured results.
- `get-epm-connection-status` returns sanitized connection configuration and `checkedAt` directly in `structuredContent`.
- Oracle API, authentication, authorization, timeout, and network failures return an MCP error result with safe text and a request ID. Raw Oracle error bodies, URLs, headers, parser exceptions, and stack traces are excluded.
- Results from tool handlers include `_meta.requestId`; caught operation failures also include `_meta.errorCode`. Authoring `needs_review` results retain their Oracle data and need not include an error code. SDK input-validation failures may occur before handler metadata is assigned. HTTP handler results share the ID returned in the `X-Request-Id` response header; stdio calls receive independent IDs. Match IDs to the JSON application logs on stderr.
- `start-epm-login` begins a local browser sign-in. The other tools on this page are read-only in intent. `export-epm-data-slice` uses HTTP `POST` because Oracle's read API requires it, but it does not write Planning data. The authoring tools include mutations; consult their individual annotations and descriptions.
- Oracle operations share a configurable 30-second total deadline across attempts and retry waits. Eligible GET requests retry transient network failures and HTTP 429/502/503/504 up to twice, with exponential backoff, jitter, and respect for `Retry-After`. POST exports, authentication/permission errors, invalid responses, and size-limit failures are not retried.
- Oracle response bodies are limited to 5 MiB by default, counted as decoded bytes while downloading. An oversized response is cancelled and returned as `EPM_RESPONSE_TOO_LARGE`, without partial data. Use pagination, field selection, or a narrower data slice. See the [configuration reference](../README.md#oracle-request-limits-and-retries) for settings and bounds.

## Tool summary

| Tool | Functionality | Visibility |
| --- | --- | --- |
| `get-epm-api-versions` | Discover supported Planning REST API versions and verify basic connectivity. | Model |
| `list-epm-applications` | List applications accessible to the configured service account. | Model |
| `get-epm-application-summary` | Retrieve Oracle's AI-focused structural application summary. | Model |
| `list-epm-plan-types` | List cubes or plan types in an application. | Model |
| `list-epm-dimensions` | List and filter dimensions for a selected plan type. | Model |
| `get-epm-dimension` | Retrieve a dimension hierarchy with selectable fields and aliases. | Model |
| `get-epm-member` | Retrieve detailed properties for one exact dimension member. | Model |
| `list-epm-job-definitions` | Discover configured job types and exact job names without executing them. | Model |
| `get-epm-job-status` | Read the current status of an existing Oracle job ID. | Model |
| `get-epm-job-details` | Read paginated processing messages for an existing import or export job. | Model |
| `list-epm-substitution-variables` | List application- and plan-type-scoped substitution variables. | Model |
| `get-epm-substitution-variable` | Retrieve one exact substitution variable. | Model |
| `export-epm-data-slice` | Read a targeted multidimensional Planning grid. | Model |
| `get-epm-connection-status` | Check sanitized local connection configuration without calling Oracle. | Model |
| `start-epm-login` | Open local Oracle browser sign-in with PKCE; return the authorization URL as a fallback. | Model |

### Rule and ruleset tools (18)

All are visible to MCP clients. See [rule inputs and lifecycle](authoring-tools.md#rules-and-rulesets-18-tools) for detailed contracts.

| Tool | Functionality |
| --- | --- |
| `list-epm-rule-packages` | Discover Calculation Manager rules for a plan type. |
| `get-epm-rule-package` | Retrieve a saved rule package, script, and variables. |
| `create-epm-rule-package` | Save a new native JSON rule package. |
| `replace-epm-rule-package` | Replace an existing rule package. |
| `validate-epm-rule-package` | Validate supplied JSON; optionally import and deploy. |
| `validate-epm-saved-rule` | Validate a saved rule with optional CALCSCRIPT prompt substitutions; optionally deploy. |
| `deploy-epm-rule` | Deploy a saved rule to Planning without executing it. |
| `delete-epm-rule` | Delete from an explicit Calculation Manager/Planning scope. |
| `run-epm-business-rule` | Submit execution of a deployed rule; returns a job result to poll. |
| `list-epm-ruleset-packages` | Discover Calculation Manager rulesets. |
| `get-epm-ruleset-package` | Retrieve a ruleset package and ordered steps. |
| `create-epm-ruleset-package` | Save a new native JSON ruleset package. |
| `replace-epm-ruleset-package` | Replace an existing ruleset package. |
| `validate-epm-ruleset-package` | Validate supplied ruleset JSON; optionally import and deploy. |
| `validate-epm-saved-ruleset` | Validate a saved ruleset; optionally deploy. |
| `deploy-epm-ruleset` | Deploy a saved ruleset without executing it. |
| `delete-epm-ruleset` | Delete a ruleset from an explicit repository scope. |
| `run-epm-business-ruleset` | Submit deployed ruleset execution with applicable runtime prompts. |

### Form tools (10)

See [form layouts and data operations](authoring-tools.md#forms-10-tools) for exact inputs, omission semantics, and callback effects.

| Tool | Functionality |
| --- | --- |
| `list-epm-forms` | Discover and filter form objects with pagination. |
| `get-epm-form-definition` | Retrieve saved layout and associations with enriched properties by default. |
| `create-epm-form` | Create a form from a complete native definition. |
| `update-epm-form` | Update selected properties; a supplied grid rebuilds the layout. |
| `replace-epm-form` | Replace the complete supported form definition. |
| `delete-epm-form` | Delete a form definition. |
| `get-epm-form-data` | Read a form-defined grid through GET. |
| `export-epm-form-data` | Export data through POST and execute configured load rules. |
| `import-epm-form-data` | Submit cells and execute applicable save activities. |
| `find-epm-forms-by-slices` | Find forms covering required member intersections. |

### Dashboard tools (9)

See [dashboard definitions and data operations](authoring-tools.md#dashboards-9-tools) for component-key handling and partial-result semantics.

| Tool | Functionality |
| --- | --- |
| `list-epm-dashboards` | Discover objects using the historical Composite Form object type. |
| `get-epm-dashboard-definition` | Retrieve settings, layout, sources, and persisted component keys. |
| `create-epm-dashboard` | Create a dashboard from native JSON. |
| `update-epm-dashboard` | Update selected dashboard properties. |
| `replace-epm-dashboard` | Replace a complete supported dashboard definition. |
| `update-epm-dashboard-component` | Update one component by its persisted key. |
| `delete-epm-dashboard` | Delete a dashboard definition. |
| `export-epm-dashboard-data` | Export selected/all supported components and execute load callbacks. |
| `import-epm-dashboard-data` | Save writable form-backed components and execute save callbacks. |

## Discovery and application context

### `get-epm-api-versions`

Returns the Planning REST API versions advertised by the configured Oracle EPM environment. Use it as a lightweight connectivity check, to identify the current supported API version, or to investigate behavior after an Oracle environment update.

- Arguments: none.
- Returns: Oracle's version collection, including any lifecycle status, latest-version indicators, and related links supplied by the service.
- Side effects: none.

### `list-epm-applications`

Lists Planning applications visible to the configured service account. Use it to discover the correct application name, validate account access, and inspect application characteristics such as type, storage, Unicode, hybrid mode, administration mode, theme, and related metadata.

- Arguments: none. This tool does not require `EPM_APPLICATION` because its purpose is application discovery.
- Returns: Oracle's application collection and related links.
- Side effects: none.
- Access note: Oracle documents Service Administrator as the required role.

### `get-epm-application-summary`

Retrieves Oracle's AI-focused summary of a Planning application. It provides broad structural context—such as cubes, dimensions, hierarchies, forms, rules, and variables—without requiring a separate request for every artifact. Use it near the beginning of an analysis or discovery workflow.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `fullHierarchyThreshold` (optional non-negative integer): include full hierarchies for dimensions at or below this member count. Oracle's documented default is 100.
- `aliasTableName` (optional string): alias table used for returned aliases, such as `Default`.
- `dimensionsToInclude` (optional string): comma-separated dimension allowlist, such as `Account,Entity,Period`.
- Returns: Oracle's application-summary payload.
- Side effects: none.
- Stability note: Oracle describes this AI-oriented response as subject to change between releases, so consumers should not treat it as a fixed integration contract.
- Compatibility behavior: the server omits `aliasTableName=Default` because Default is Oracle's documented default. It first requests `application/json`; if this endpoint alone returns HTTP 406, it retries the same idempotent GET once with `Accept: */*` to accommodate tenant rollout differences. The fallback shares the operation deadline and transient retry budget, remains available with `EPM_MAX_RETRIES=0`, and does not loop on another 406. Successful JSON and Markdown/plain-text representations are supported; HTML success responses are rejected.

## Plan types and metadata

### `list-epm-plan-types`

Lists the plan types or cubes in a Planning application. Use it before dimension, hierarchy, or data-slice requests to discover valid cube names and distinguish standard/BSO and ASO cubes.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- Returns: plan-type names and identifiers, cube names and types, dimension counts, and related links supplied by Oracle.
- Side effects: none.
- Access note: Oracle documents Any Role as sufficient.

### `list-epm-dimensions`

Lists dimensions associated with one plan type. Use it to discover valid dimension names and types before retrieving a hierarchy, looking up a member, or composing a grid definition.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `planType` (required string): exact plan type or cube name, such as `Plan1`.
- `q` (optional string): Oracle MongoDB-style JSON filter string, passed as text; for example `{"dimType":{"$ne":"Attribute Dimension"}}`.
- `offset` (optional non-negative integer): zero-based first result index.
- `limit` (optional integer of `-1` or greater): maximum records; Oracle documents `0` or `-1` as all remaining records.
- `fields` (optional string): comma-separated response fields, such as `id,name,level,dimType,objectType`.
- Returns: dimension items, pagination information, total results, and links.
- Side effects: none.

### `get-epm-dimension`

Retrieves one dimension hierarchy within a selected plan type. Use it when hierarchy context, paths, aliases, or child relationships are needed. Large dimensions can produce large responses, so request only necessary fields.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `planType` (required string): exact plan type or cube name.
- `dimension` (required string): exact dimension name, such as `Entity` or `Account`.
- `fields` (optional string): comma-separated fields such as `id,name,alias,path,children`.
- `aliasTableName` (optional string): alias table used for aliases, such as `Default`.
- Returns: Oracle's dimension hierarchy payload.
- Side effects: none.

### `get-epm-member`

Retrieves detailed properties for one exact member in one dimension. Use it for focused validation when the dimension and member names are already known instead of loading a complete hierarchy.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `dimension` (required string): exact dimension name containing the member.
- `member` (required string): exact member name; the server URL-encodes spaces and reserved path characters.
- Returns: member properties supplied by Oracle, potentially including name, parent, description, data type, storage, dimension, object type, two-pass setting, children information, and links.
- Side effects: none.
- Access note: Oracle documents Service Administrator as the required role.

## Substitution variables

### `list-epm-substitution-variables`

Lists substitution variables visible in an application across application and plan-type scopes. Use it to resolve environment-specific values such as the current year, period, scenario, or version before building reports and data queries. Identically named variables may have different values at application and cube scopes.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- Returns: variables with their names, values, plan-type scopes, and links supplied by Oracle.
- Side effects: none.
- Access note: Oracle documents Any Role as sufficient.

### `get-epm-substitution-variable`

Retrieves one named application substitution variable. Use it when the exact name is known and a focused result is preferable to listing every variable.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `name` (required string): exact variable name without a leading ampersand; for example `CurrYear`.
- Returns: the variable name, resolved value, plan-type scope, and related links supplied by Oracle.
- Side effects: none.
- Access note: Oracle documents Any Role as sufficient.

## Planning data

### `export-epm-data-slice`

Reads a precisely defined multidimensional region from a Planning cube and returns Oracle's JSON grid. Use it for targeted analysis after validating plan type, dimension, and member names. Keep the grid narrow to avoid large Oracle responses and excessive model context.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `planType` (required string): exact plan type or cube name.
- `gridDefinition` (required object): Oracle Planning grid definition containing POV, columns, rows, dimension names, and member selections.
- `exportPlanningData` (optional boolean): when true, request supporting detail and cell notes where available; defaults to false.
- Returns: Oracle's JSON data grid, including POV, columns, rows, cell values, and optional Planning details.
- Side effects: none. Oracle implements this read operation with HTTP `POST`.

## Read-only job inspection

### `list-epm-job-definitions`

Lists jobs configured in the application, optionally filtered by job type. Use it to inventory exact case-sensitive job names and types for auditing, documentation, or workflows executed outside this MCP server. It does not execute a definition.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `jobType` (optional string): exact Oracle job-type filter, such as `RULES`, `RULESET`, `IMPORT_DATA`, or `CUBE_REFRESH`.
- Returns: configured job definitions containing job type and job name.
- Side effects: none.
- Access note: Oracle documents Service Administrator as the required role.

### `get-epm-job-status`

Reads one existing Planning job using its Oracle-assigned identifier. Use it to determine whether externally submitted work is processing, completed, failed, cancelled, pending cancellation, or rejected.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `jobId` (required string or non-negative integer): existing Oracle job identifier.
- Returns: Oracle's status code, descriptive status, job name, details, detailed status, and related links.
- Side effects: none; safe to poll.

### `get-epm-job-details`

Retrieves detailed processing records for an existing Planning import or export job. Use it after checking job status to diagnose rejected data, metadata, warnings, and informational records.

- `application` (optional string): application name; defaults to `EPM_APPLICATION`.
- `jobId` (required string or non-negative integer): parent Oracle job identifier.
- `messageType` (optional enum): `ERROR`, `WARNING`, or `INFO`.
- `offset` (optional non-negative integer): zero-based result offset.
- `limit` (optional positive integer): maximum detailed records; Oracle's documented default is 25.
- Returns: Oracle's detailed processing records, pagination information, and child-job links where supplied.
- Side effects: none.
- Scope note: Oracle documents this details endpoint for `IMPORT_DATA`, `EXPORT_DATA`, `IMPORT_METADATA`, and `EXPORT_METADATA` jobs.

## Connection status

### `get-epm-connection-status`

Checks local server configuration without calling Oracle. Takes no arguments and returns sanitized `connection` and ISO 8601 `checkedAt` fields. Missing variables appear in `connection.missing`. Safe to retry and read-only.

`connection.authMode` identifies `basic` or `oauth`. Basic configuration requires `EPM_BASE_URL`, `EPM_USERNAME`, and `EPM_PASSWORD`; OAuth requires `EPM_BASE_URL`, `EPM_OAUTH_DOMAIN_URL`, `EPM_OAUTH_CLIENT_ID`, and `EPM_OAUTH_SCOPE`. `connection.configured` and `connection.missing` reflect that mode. An absent default `EPM_APPLICATION` does not make the connection unconfigured; application-specific calls can pass an explicit application.

`connection.signedIn` reports local authentication readiness. In OAuth mode, configuration can be complete before browser sign-in. Neither this flag nor `configured` proves that Oracle will accept the identity or authorize a particular tool; this check does not contact Oracle.

The username is masked consistently for email, domain-qualified, and plain service accounts: at most two initial characters are retained, followed by `****`; accounts of one or two characters return `****`.

The Command Center GUI, maintained in a separate repository, calls these standard MCP tools over HTTP. The MCP server exposes no UI resources or app-only tools.

### `start-epm-login`

Takes no arguments and begins the configured local single-user Oracle OAuth flow. Opens the Oracle authorization page when possible and returns `structuredContent.data.authorizationUrl` as a fallback. Complete sign-in in the browser, then call `get-epm-connection-status` to check `signedIn`. This tool changes local authentication state and is not annotated read-only.

It requires `EPM_AUTH_MODE=oauth` and the registered Oracle public-client configuration described in the [setup guide](../README.md#local-oracle-browser-sign-in). It works with HTTP or stdio transport, uses a loopback callback, and keeps tokens in server memory. Restarting the server requires signing in again. This outbound Oracle flow does not authenticate incoming MCP clients.

## Rule execution and unavailable generic jobs

`run-epm-business-rule` and `run-epm-business-ruleset` submit only their respective job types; see [authoring tools](authoring-tools.md). Poll their returned job IDs with `get-epm-job-status`. `execute-epm-job` remains unavailable, so arbitrary administrative jobs cannot be submitted through this server. The old snapshot-based `create-epm-rule` also remains removed. See [endpoint-roadmap.md](endpoint-roadmap.md) for the remaining deferred operations.
