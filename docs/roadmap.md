# Oracle EPM NSPB MCP roadmaps

Last reviewed: 2026-12-11

The project roadmap is separated by concern so endpoint scope, identity, and tenant architecture can evolve independently.

| Roadmap | Scope |
| --- | --- |
| [Endpoint roadmap](endpoint-roadmap.md) | Active Oracle EPM tools, native authoring and rule execution, deferred generic jobs, and APIs outside the current NSPB scope. |
| [Authentication and authorization roadmap](authentication-roadmap.md) | Inbound MCP OAuth with Oracle IDCS/OCI IAM, outbound Oracle EPM OAuth, token boundaries, secrets, and authentication test requirements. |
| [Multi-tenancy roadmap](multi-tenancy-roadmap.md) | Tenant context, registry, routing, isolation, onboarding, operational controls, release gates, and commercial deployment progression. |

The roadmaps share these constraints:

- Discovery and inspection are active alongside native rule/ruleset, form, and dashboard operations. Purpose-specific rule execution is supported; generic job submission and snapshot-based rule creation remain unavailable. See [authoring tools](authoring-tools.md).
- An inbound MCP access token must never be passed through to Oracle EPM.
- Tenant identity must be established from trusted routing and verified authorization context, never from a tool argument.
- Higher-risk write and administrative operations require separate design, authorization, confirmation, and testing before activation.

## Overall roadmap

Status labels:

- **Complete:** implemented and covered by the current project verification.
- **Next:** the recommended next body of work.
- **Planned:** sequenced after its prerequisites.
- **Deferred:** intentionally unavailable pending product and security design.

### Milestone 1: read-only NSPB MCP foundation — Complete (historical baseline)

- HTTP Streamable MCP and local `stdio` transports.
- Configurable HTTP listening address (`HOST`), hostname validation (`MCP_ALLOWED_HOSTS`), and a credential-free `GET /health` liveness endpoint.
- Standard MCP interface for hosts and external clients, including the independently maintained Command Center.
- Fourteen tools at this milestone covering API discovery, applications, summaries, plan types, dimensions, members, job inspection, substitution variables, data-slice export, and local connection status. The current inventory is 52 tools.
- Descriptive tool schemas and a complete [tool reference](tool-reference.md).
- Explicit JSON request headers and endpoint-specific Application Summary compatibility handling.
- Removal of unsupported recent-job collection retrieval after Oracle returned HTTP 405.
- Removal of generic job and business-rule execution at this milestone; purpose-specific rule/ruleset execution was subsequently added with native authoring.
- Build, MCP contract, absence of GUI resources, and release-compliance verification.
- GPLv3 licensing, third-party notices, license texts, and automated notice checks.

Historical exit state: a single-environment, read-only MCP foundation with an optional GUI in a separate repository. Native authoring and constrained rule execution were added on 2026-12-11; see the [endpoint roadmap](endpoint-roadmap.md) for current coverage.

Verification baseline completed on 2026-10-17 using Node.js 24.22.0 and npm 11.19.1: a clean `npm ci --include=dev` installation and `npm run release:check` passed. This covers TypeScript compilation, notices for 93 production packages and five license families, discovery of all 14 read-only tools over stdio, and HTTP health, hostname validation, and MCP connectivity. Notice checks also passed with Windows CRLF line endings. These checks do not call Oracle or validate live Oracle credentials.

Dependency audit baseline refreshed on 2026-10-17: upgraded the MCP SDK, fast-uri, hono, ip-address, proxy-addr, and qs to patched releases. `npm audit --package-lock-only` reported zero known vulnerabilities across the lockfile, and the release checks passed after regenerating dependency notices. The SDK minimum is now `^1.32.1`. Automated recurring dependency scanning remains planned below; the npm audit does not assess Node.js runtime vulnerabilities.

### Milestone 2: production configuration and operational hardening — Next

- Extend the documented configuration strategy for production deployment: npm startup commands load an optional local `.env`, and deployed environment variables take precedence.
- **Complete:** validate the required Oracle URL and credentials at startup with safe, actionable errors; validate HTTP listening and hostname settings in HTTP mode. Keep the default application optional and cover these rules with `npm run verify:config`.
- **Complete:** JSON application logs on stderr, server-generated HTTP/tool request IDs, safe error codes and Oracle HTTP guidance, and consistent username masking. Request arguments, headers, bodies, raw upstream errors, and stack traces are excluded from logs. `npm run verify:logging` covers correlation, private-value exclusion, error responses, and stdio compatibility.
- **Complete:** configurable Oracle operation deadlines shared across retry waits, body downloads, and the summary compatibility fallback; bounded GET retries with exponential backoff, jitter, and `Retry-After`; streamed decoded-response byte limits with safe errors; cancellation of pending retry waits and reads. POST exports are not retried. `npm run verify:oracle` covers these rules with mocked upstream responses, and request-limit settings are validated in both transports.
- **Complete:** replace unrestricted `cors()` with the `MCP_ALLOWED_ORIGINS` browser-origin allowlist. Validate origin settings at startup; reject unapproved origins, support MCP preflight and browser response headers, and retain clients without an Origin header. `npm run verify:http` covers configured and empty allowlists, origin rejection, preflight, and browser MCP connectivity.
- **Complete:** graceful HTTP shutdown on `SIGTERM` and `SIGINT`, with a configurable `SHUTDOWN_TIMEOUT_MS` deadline (25 seconds by default), request draining, notification-stream and idle-connection closure, MCP resource cleanup, and cancellation of abandoned Oracle reads. `npm run verify:shutdown` covers draining, repeated signals, timeout termination, abandoned reads, and cleanup using a mocked Oracle response.
- Document reverse-proxy, HTTPS, and health-probe Host headers. The existing `/health` route reports liveness without checking Oracle connectivity.
- **Complete:** automated HTTP transport tests for content negotiation, parser and MCP errors, method handling, protocol negotiation/version headers, stateless session behavior, notifications, SSE cancellation, concurrent RPC-ID reuse, request correlation, and recovery after invalid requests. `npm run verify:http` runs both browser-origin profiles with a fixture that blocks all Oracle fetches. The SDK's malformed-parameter error-code compatibility is documented in the README.
- Establish supported Node.js and MCP SDK versions and an upgrade policy.
- **Complete:** GitHub Actions CI runs the full release check after a clean locked dependency installation on Node.js 22/24 and Ubuntu/Windows for pushes, pull requests, and manual runs. Actions are pinned, repository permissions are read-only, and no Oracle credentials are required. Enforcing these checks before merging requires repository branch-protection or ruleset configuration.
- Add dependency, secret, and vulnerability scanning to the release workflow.

Release gate: repeatable deployment, no secrets in artifacts or logs, graceful failure behavior, and passing transport/security checks.

### Milestone 3: single-tenant Oracle IDCS authorization — Planned

- Register the MCP server as an Oracle IDCS/OCI IAM protected resource.
- Add OAuth Protected Resource Metadata, bearer challenges, and JWT verification.
- Enforce incoming-request authentication before the `/mcp` handler; reject missing or invalid access tokens. Keep `/health` available without credentials and preserve the separation between inbound MCP tokens and outbound Oracle credentials.
- Enforce exact issuer, audience, signature, time, and scope validation.
- Use Authorization Code with PKCE for compatible interactive clients.
- Keep `stdio` local and environment-authenticated rather than attempting browser OAuth.
- Verify compatibility with every intended MCP host and its client-registration model.

Release gate: complete positive and negative token-validation tests, signing-key rotation tests, restricted CORS, and no token or secret leakage. See the [authentication and authorization roadmap](authentication-roadmap.md).

### Milestone 4: Oracle EPM OAuth and managed secrets — Planned

- Register tenant-specific Oracle OAuth clients and configure the required EPM resource, scope, secondary audience, and token policy.
- Comply with Oracle's July 2026 EPM OAuth configuration update.
- Store Basic credentials, client secrets, and refresh tokens in OCI Vault or an equivalent managed secret store.
- Add encrypted refresh-token handling, tenant/user/resource-scoped access-token caching, distributed refresh locking, and reauthorization states.
- Decide which tool categories use delegated users versus tenant service accounts.

Release gate: secrets are absent from source, `.env` release artifacts, logs, browser state, and the general application database; revocation and rotation are tested.

### Milestone 5: tenant-ready server architecture — Planned

- Replace global Oracle configuration with dependency-injected tenant, user, scope, and Oracle connection context.
- Validate all application selections against tenant policy.
- Create the tenant registry, identity bindings, Oracle connection records, and audit event model.
- Separate tenant administration into a protected control plane.
- Add hostname-first tenant resolution and strict Oracle-origin/SSRF protections.

Release gate: forged tool arguments, claims, URLs, and hostnames cannot change tenant routing or Oracle destinations. See the [multi-tenancy roadmap](multi-tenancy-roadmap.md).

### Milestone 6: first commercial tenant deployment — Planned

- Begin with a dedicated customer deployment or a shared control plane with a dedicated tenant data plane.
- Implement tenant onboarding, application approval, quotas, audit policy, retention, suspension, reauthorization, and offboarding.
- Add customer-facing operational documentation, support boundaries, backup/recovery procedures, and service monitoring.
- Complete license/legal review, security review, privacy terms, Oracle branding/API-usage review, and commercial agreements appropriate to the chosen deployment.
- Produce a versioned release package with notices, checksums, deployment instructions, configuration reference, changelog, support policy, and known limitations.

Release gate: successful customer acceptance testing, recoverability exercise, credential rotation, security assessment, and documented support ownership.

### Milestone 7: shared multi-tenant SaaS — Planned after dedicated deployment

- Add tenant-keyed caches, queues, limits, retries, token state, logs, metrics, traces, exports, and UI persistence.
- Enforce per-tenant quotas, backpressure, data lifecycle, support access, and operational visibility.
- Test with at least two deliberately similar tenants and negative cases for every cross-tenant identifier.
- Complete deployment-level penetration testing and an independent architecture/security review.
- Add regional deployment and data-residency controls if required by the commercial offering.

Release gate: automated isolation tests prove that no tool, UI action, cache, retry, error, log, metric, export, or support path can cross tenant boundaries.

### Milestone 8: native authoring — Implemented; further administration — Deferred

Native rule/ruleset, form, and dashboard operations were added for the current single-environment server on 2026-12-11 with purpose-specific schemas, side-effect annotations, validation, diagnostic preservation, and ambiguous-timeout handling. They do not complete the preceding inbound authentication or tenant-isolation milestones. Evaluate further administrative expansion alongside those controls.

The implementation adds 18 rule/ruleset tools, 10 form tools, and 9 dashboard tools. Verification passed with 108 automated tests, 52-tool stdio discovery, TypeScript compilation, dependency-notice checks, and diff checks. Tests use synthetic configuration and mocked Oracle responses; no live tenant validation or Docker redeployment was performed. See [authoring tools](authoring-tools.md) for usage and limitations.

Generic job submission remains disabled. Rule/ruleset execution is available only through tools that fix the job type and instruct callers to inspect completion. Snapshot/LCM operations remain outside the active server.

## Cross-roadmap dependency order

This is the planned commercial deployment sequence. The current single-environment implementation already includes native authoring and constrained rule execution.

```text
Read-only MCP foundation
  -> production hardening
  -> inbound MCP OAuth
  -> managed Oracle authentication
  -> tenant-context refactor and registry
  -> dedicated commercial deployment
  -> pooled multi-tenant SaaS
  -> further administrative expansion
```

## Project-level decisions

- Commercial deployment model: dedicated, hybrid, or pooled.
- Identity model: vendor-managed federation, customer-owned Identity Domains, or both.
- Oracle authorization model: delegated users, service accounts, or a tool-specific combination.
- Hosting region, residency, retention, recovery, encryption-key, and support commitments.
- Control-plane database, cache, queue, secrets, and observability services.
- Product packaging, pricing, quotas, support tiers, and service-level objectives.
- Which implemented authoring and execution tools belong in each commercial offering, and whether additional administrative job types should be added.
