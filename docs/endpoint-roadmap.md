# Oracle EPM NSPB endpoint roadmap

Last reviewed: 2026-12-11

This file is the persistent inventory of Oracle Cloud EPM endpoints intentionally implemented or deferred in the MCP server. The scope is Oracle Planning/Planning Modules functionality applicable to NSPB plus shared Cloud EPM Platform and Infrastructure APIs that a Planning environment can use.

Primary Oracle references:

- [Planning REST APIs](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/planning_rest_apis.html)
- [Cloud EPM Platform compatibility table](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/all_rest_apis_table_all.html)
- [Cloud EPM REST API table of contents](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/toc.htm)
- [Planning URL structure](https://docs.oracle.com/en/cloud/saas/enterprise-performance-management-common/prest/url_structure_33.html)

Oracle's current documented Planning version is v3. Never add or call an endpoint containing `/internal/`; Oracle explicitly states that internal path tokens are unsupported.

For detailed functionality, use cases, arguments, returns, visibility, and side effects for every active tool, see [tool-reference.md](tool-reference.md).

## Implemented now

| MCP tool | Oracle method and path | Purpose |
| --- | --- | --- |
| `get-epm-api-versions` | `GET /HyperionPlanning/rest/` | Discover supported Planning API versions. |
| `list-epm-applications` | `GET /HyperionPlanning/rest/v3/applications` | Discover applications visible to the service account. |
| `get-epm-application-summary` | `GET /HyperionPlanning/rest/v3/applications/{application}/summary` | Retrieve Oracle's AI-focused application summary. |
| `list-epm-plan-types` | `GET /HyperionPlanning/rest/v3/applications/{application}/plantypes` | Discover cubes/plan types. |
| `list-epm-dimensions` | `GET /HyperionPlanning/rest/v3/applications/{application}/plantypes/{plantype}/dimensions` | List and filter dimensions. |
| `get-epm-dimension` | `GET /HyperionPlanning/rest/v3/applications/{application}/plantypes/{plantype}/dimensions/{dimension}` | Retrieve a dimension hierarchy. |
| `get-epm-member` | `GET /HyperionPlanning/rest/v3/applications/{application}/dimensions/{dimension}/members/{member}` | Retrieve one member's properties. |
| `list-epm-job-definitions` | `GET /HyperionPlanning/rest/v3/applications/{application}/jobdefinitions` | Discover configured job types and names. |
| `get-epm-job-status` | `GET /HyperionPlanning/rest/v3/applications/{application}/jobs/{jobId}` | Poll asynchronous job status. |
| `get-epm-job-details` | `GET /HyperionPlanning/rest/v3/applications/{application}/jobs/{jobId}/details` | Diagnose import/export job processing. |
| `list-epm-substitution-variables` | `GET /HyperionPlanning/rest/v3/applications/{application}/substitutionvariables` | List application and plan-type scoped values. |
| `get-epm-substitution-variable` | `GET /HyperionPlanning/rest/v3/applications/{application}/substitutionvariables/{name}` | Retrieve one variable. |
| `export-epm-data-slice` | `POST /HyperionPlanning/rest/v3/applications/{application}/plantypes/{plantype}/exportdataslice` | Read a targeted JSON data grid. |

The server also exposes 37 native rule/ruleset, form, and dashboard tools. Their full method/path inventory, schemas, examples, and side effects are in [authoring-tools.md](authoring-tools.md). These include native authoring, validation, deployment, rule/ruleset execution, definition CRUD, component updates, object discovery, form slice matching, and form/dashboard data operations. Together with connection status and local sign-in, the total is 52 tools.

The former command-center request `GET .../jobs?limit=12` was removed on 2026-08-12 after it produced HTTP 405 Method Not Allowed. Oracle documents collection `POST` for job execution and `GET .../jobs/{jobId}` for status. The server uses only documented job routes: purpose-specific rule/ruleset submission and existing job-status/details retrieval.

The Application Summary endpoint has a narrow compatibility fallback for NSPB tenants that return HTTP 406 to Oracle's documented `Accept: application/json`: the server retries that same read-only GET once with `Accept: */*` and accepts JSON or Markdown/plain text. This fallback does not apply to any other endpoint.

## Removed: snapshot-based rule creation

The `create-epm-rule` tool, Oracle upload/import orchestration, and local snapshot builder were removed on 2026-12-11. New `create-epm-rule-package` and `create-epm-ruleset-package` tools use native Calculation Manager JSON endpoints and do not restore snapshot functionality.

## Intentionally deferred: generic job execution

Generic job submission was removed from the active server and UI on 2026-08-12. On 2026-12-11, purpose-specific `run-epm-business-rule` and `run-epm-business-ruleset` tools were added with fixed job types, prompt inputs, side-effect descriptions, and ambiguous-outcome handling. Read-only job discovery, status polling, and processing details remain implemented. Undocumented recent-job collection retrieval remains disabled.

| Deferred MCP tool | Oracle method and path | Reason deferred |
| --- | --- | --- |
| `execute-epm-job` | `POST /HyperionPlanning/rest/v3/applications/{application}/jobs` | Generic job submission can calculate, import, clear, refresh, restructure, export, or otherwise change application state. Restore only with reviewed job-specific schemas, authorization policy, explicit confirmation, and ambiguous-timeout handling. |

The generic tool is not registered. `scripts/verify-mcp.mjs` asserts the exact supported tool inventory, including the two constrained rule execution tools.

## Deferred: next likely additions

These are useful but either write data/metadata, need specialized payload design, return binary content, or have narrower day-to-day usage.

### Data and metadata

- Clear Data Slice
- Import Data Slice
- Export Planning Data to a repository file
- Add Member (requires a dynamic-child-enabled parent and prior cube refresh)
- Retrieve Child Job Status Details
- List Library Documents
- Import/export/delete Library Documents through job execution and file APIs

### Variables

- Create or update application substitution variables
- Get plan-type substitution variables
- Get derived plan-type substitution variables
- Create/update plan-type substitution variables
- Delete individual or multiple application/plan-type substitution variables
- Get, set, create, update, and delete user-variable definitions and values

### Planning approvals

- List All Planning Units
- Get Available Planning Unit Actions
- Get Planning Unit Promotional Path
- Get Planning Unit History and Annotations
- Get Planning Unit Owner Photo
- Get Filters with All Possible Values
- Change Planning Unit Status

### Planning connections and settings

- View a Connection
- View All Connections
- Update a Connection
- Get User Preferences
- Get/Set Essbase Query Governor Execution Time
- Export Essbase Data
- Essbase Block Analysis Report

## Deferred operations sharing the job-execution endpoint

These documented Planning operations share the jobs endpoint but have no exposed submission tool. Only rule and ruleset submission is implemented. Retain this inventory for future, strongly typed tools with operation-specific controls:

- Administration Mode
- Auto Predict
- Compact Cube
- Configure Oracle Guided Learning
- Clear Cube
- Cube Refresh
- Delete Library Documents
- Execute Application Diagnostics
- Export Audit
- Export Cell-Level Security
- Export Data
- Export Job Console
- Export Library Documents
- Export Metadata
- Export Security
- Export User Variable Values
- Export Valid Intersections
- Execute a Report Bursting Definition
- Import Cell-Level Security
- Import Data
- Import Exchange Rates
- Import Library Documents
- Import Metadata
- Import Security
- Import User Variable Values
- Import Valid Intersections
- Merge Data Slices
- Optimize Aggregation
- Plan Type Map
- Restructure Cube
- Sort Members

## Deferred: shared Cloud EPM Infrastructure APIs

All `/interop/rest/` APIs remain unexposed until their administrative risk and file-transfer behavior receive dedicated schemas and confirmation controls.

### Identity, users, groups, and access

- Add, update, list, and remove users
- Add/remove users in groups
- Assign/remove application and granular roles
- User, role assignment, invalid login, and assignment audit reports
- Available roles and team membership APIs

### Migration, files, snapshots, and backups

- Migration version discovery and status
- LCM import/export
- Upload, download, list, and delete files/folders
- Object Storage, SFTP, and cross-instance file copy
- Clone environment
- Application snapshot inspect, upload, download, copy, and rename
- Snapshot categories, artifacts, history, import options, repeated export, and artifact import
- List and restore backups; restore environment

### Service administration and security

- Service information, restart, recreate, and idle-session timeout
- Restricted data access
- Virus scan on upload
- Manual database-access permission
- Encryption keys
- Build version and daily maintenance window
- Run daily maintenance immediately
- Skip updates
- Email-domain allowlist
- Feedback and email
- Concurrent usage simulation

## Deferred: Data Integration and Reporting

All `/aif/rest/` Data Integration/Data Management routes and report-generation routes remain unexposed:

- API version discovery
- Pipeline details and execution
- Import/export data mappings
- Import/export Data Integration definitions
- Lock/unlock POV
- Run integrations, data rules, and batch rules
- Retrieve Data Integration job status
- Update Data Integration connections
- Generate Planning-compatible reports
- Retrieve report job status
- Execute Data Management reports

## Explicitly out of NSPB scope

Do not add product-specific APIs for Account Reconciliation, Enterprise Data Management, Enterprise Profitability and Cost Management, Profitability and Cost Management, Financial Consolidation and Close journals, Tax Reporting, Enterprise Journals, Supplemental Data Manager, or Task Manager unless the project scope is intentionally expanded beyond NSPB/Planning.

## Related roadmaps

- [Roadmap index](roadmap.md)
- [Authentication and authorization roadmap](authentication-roadmap.md)
- [Multi-tenancy roadmap](multi-tenancy-roadmap.md)
