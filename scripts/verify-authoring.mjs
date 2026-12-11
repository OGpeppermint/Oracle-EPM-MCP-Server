import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../dist/server.js";
import { authoringCases, rulePackage, rulesetPackage, formDefinition, dashboardDefinition, grid } from "./fixtures/authoring-cases.mjs";

async function fixture(t) {
  const settings = { EPM_BASE_URL: "https://example.oraclecloud.com", EPM_AUTH_MODE: "basic", EPM_USERNAME: "fixture-user", EPM_PASSWORD: "fixture-password",
    EPM_APPLICATION: "Vision", EPM_REQUEST_TIMEOUT_MS: "1000", EPM_MAX_RETRIES: "0", EPM_MAX_RESPONSE_BYTES: "1048576" };
  const original = Object.fromEntries(Object.keys(settings).map(k => [k, process.env[k]]));
  Object.assign(process.env, settings);
  const calls = [];
  const logs = [];
  let response = { value: { id: "saved", name: "saved", extraProperty: { kept: true } }, status: 200 };
  t.mock.method(process.stderr, "write", line => { logs.push(String(line)); return true; });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: new URL(url), method: init.method, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    if (response.error) throw response.error;
    return new Response(response.status === 204 ? null : JSON.stringify(response.value), { status: response.status, headers: { "content-type": "application/json" } });
  });
  const server = createServer();
  const client = new Client({ name: "authoring-verifier", version: "1.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(async () => {
    await client.close(); await server.close();
    for (const [k, v] of Object.entries(original)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });
  return { client, calls, logs, respond: (value, status = 200) => { response = { value, status }; },
    fail: error => { response = { error }; }, call: (name, args) => client.callTool({ name, arguments: args }) };
}

test("all 37 native tools expose usable schemas and send the documented method, route, query and body", async t => {
  const f = await fixture(t);
  const { tools } = await f.client.listTools();
  assert.equal(tools.length, 52);
  for (const c of authoringCases) await t.test(c.name, async () => {
    f.calls.length = 0;
    const reply = c.reply ?? { id: "saved", extraProperty: { kept: true } };
    f.respond(reply);
    const tool = tools.find(x => x.name === c.name);
    assert.ok(tool, c.name);
    assert.equal(tool.annotations.readOnlyHint, c.readOnly);
    assert.equal(tool.annotations.destructiveHint, !c.readOnly);
    assert.ok(tool.description.includes("https://docs.oracle.com/"));
    assert.ok(tool.inputSchema.properties.application.description);
    const result = await f.call(c.name, c.input);
    assert.equal(result.isError, false, JSON.stringify(result));
    assert.equal(f.calls.length, 1);
    const request = f.calls[0];
    assert.equal(request.method, c.method);
    assert.equal(request.url.pathname, `/HyperionPlanning/rest/v3/applications/Vision${c.path}`);
    const expectedQuery = new URLSearchParams();
    for (const [k, v] of Object.entries(c.query)) for (const item of Array.isArray(v) ? v : [v]) expectedQuery.append(k, String(item));
    assert.deepEqual([...request.url.searchParams].sort(), [...expectedQuery].sort());
    assert.deepEqual(request.body, c.body);
    assert.deepEqual(result.structuredContent.data, reply);
    assert.deepEqual(JSON.parse(result.content[1].text), result.structuredContent, "Text-only clients must receive the same Oracle data.");
    assert.equal(typeof result._meta.requestId, "string");
    if (c.name.startsWith("run-")) assert.equal(result.structuredContent.outcome, "submitted");
  });
});

test("encodes raw names once, preserves payload characters and uses explicit application", async t => {
  const f = await fixture(t);
  const name = "Revenue | A/B:% café?&#";
  await f.call("get-epm-rule-package", { application: name, name, planType: name });
  assert.equal(f.calls[0].url.pathname, `/HyperionPlanning/rest/v3/applications/${encodeURIComponent(name)}/calcmanager/rules/${encodeURIComponent(name)}`);
  assert.equal(f.calls[0].url.searchParams.get("planType"), name);
  const pkg = structuredClone(rulePackage);
  pkg.rules[0].script.source = '/* <xml> & | % : / */\n"Sales" = 1;';
  await f.call("create-epm-rule-package", { package: pkg });
  assert.deepEqual(f.calls[1].body, pkg);
});

test("form inclusion flags and selective patches preserve omissions and enrichments", async t => {
  const f = await fixture(t);
  await f.call("get-epm-form-definition", { form: "Input", includeAllProperties: false, includeSegmentProperties: true });
  assert.equal(f.calls[0].url.searchParams.get("includeAllProperties"), "false");
  assert.equal(f.calls[0].url.searchParams.get("includeSegmentProperties"), "true");
  f.respond({ name: "Input", customReturnedProperty: { unknown: 1 } });
  const result = await f.call("get-epm-form-definition", { form: "Input" });
  assert.equal(Object.hasOwn(result.structuredContent.data, "hidden"), false);
  assert.equal(Object.hasOwn(result.structuredContent.data, "smartPushes"), false);
  assert.deepEqual(result.structuredContent.data.customReturnedProperty, { unknown: 1 });
  await f.call("update-epm-form", { form: "Input", changes: { hidden: false, description: null } });
  assert.deepEqual(f.calls.at(-1).body, { hidden: false, description: null });
  const def = structuredClone(formDefinition);
  def.gridDefinition.rowAxisDefinition = { dimensions: [{ name: "Account", displayAlias: true }],
    segments: [{ members: [["Sales"]], exclude: [["No Account"]], properties: { hidden: true } }] };
  await f.call("create-epm-form", { definition: def });
  assert.deepEqual(f.calls.at(-1).body, def);
});

test("validation modes, empty responses, diagnostic failures and job states are not falsely reported successful", async t => {
  const f = await fixture(t);
  f.respond({ status: "error", deployed: false, rules: [{ errors: [{ message: "Bad script", lineNumber: 3 }] }] });
  let result = await f.call("validate-epm-rule-package", { package: rulePackage, mode: "VALIDATE_AND_DEPLOY" });
  assert.equal(result.isError, true);
  assert.equal(f.calls.at(-1).url.searchParams.get("mode"), "VALIDATE_AND_DEPLOY");
  assert.equal(result.structuredContent.data.rules[0].errors[0].lineNumber, 3);
  for (const value of [{ status: "warning", deployed: false }, { status: "success", deployed: false }, { deployed: true }]) {
    f.respond(value);
    assert.equal((await f.call("validate-epm-saved-rule", { name: "Allocate", planType: "Plan1", mode: "VALIDATE_AND_DEPLOY" })).isError, true);
  }
  f.respond({ status: "success", deployed: true });
  assert.equal((await f.call("validate-epm-saved-rule", { name: "Allocate", planType: "Plan1", mode: "VALIDATE_AND_DEPLOY" })).isError, false);
  assert.equal(f.calls.at(-1).body, undefined);
  f.respond(null, 204);
  result = await f.call("delete-epm-rule", { name: "Allocate", planType: "Plan1", deleteFrom: "PLANNING" });
  assert.equal(result.isError, false);
  assert.deepEqual(result.structuredContent.data, {});
  f.respond({ status: 1, jobId: 99 });
  assert.equal((await f.call("run-epm-business-rule", { name: "Allocate" })).isError, true);
});

test("dashboard and form partial outcomes remain visible and are flagged for review", async t => {
  const f = await fixture(t);
  for (const value of [
    { status: "PARTIAL_SUCCESS", components: [{ status: "FAILED" }] },
    { status: "SUCCESS", components: { "2_0": { importStatus: "FAILED" } } },
    { status: "FAILED" },
    { callbackFailures: [{ phase: "afterSave" }] },
  ]) {
    f.respond(value, 201);
    const result = await f.call("import-epm-dashboard-data", { dashboard: "Review", data: { components: [{ key: "2_0", dataGrid: grid }] } });
    assert.equal(result.isError, true);
    assert.deepEqual(result.structuredContent.data, value);
  }
  f.respond({ numAcceptedCells: 1, numRejectedCells: 2 });
  assert.equal((await f.call("import-epm-form-data", { form: "Input", data: { dataGrid: grid } })).isError, true);
  f.respond({ id: "saved", warnings: [{ requested: 99, effective: 20 }] });
  const result = await f.call("update-epm-dashboard-component", { dashboard: "Review", componentKey: "2_0", changes: { title: "Revenue" } });
  assert.equal(result.isError, false);
  assert.equal(result.structuredContent.data.warnings.length, 1);
});

test("rejects invalid authoring input without contacting Oracle", async t => {
  const f = await fixture(t);
  const wrongPackage = structuredClone(rulePackage); wrongPackage.primaryArtifact.name = "Other";
  const wrongSteps = structuredClone(rulesetPackage); delete wrongSteps.rulesets[0].steps[0].targetPlanType;
  const wrongDashboard = structuredClone(dashboardDefinition); wrongDashboard.components.push(structuredClone(wrongDashboard.components[0]));
  const cases = [
    ["get-epm-rule-package", { name: "Allocate" }],
    ["get-epm-form-definition", { form: ".." }],
    ["get-epm-form-definition", { application: "..", form: "Input" }],
    ["create-epm-rule-package", { package: wrongPackage }],
    ["replace-epm-rule-package", { name: "Other", package: rulePackage }],
    ["create-epm-ruleset-package", { package: wrongSteps }],
    ["validate-epm-rule-package", { package: rulePackage, mode: "DEPLOY" }],
    ["delete-epm-rule", { name: "Allocate", planType: "Plan1" }],
    ["create-epm-form", { definition: { ...formDefinition, parentPath: "" } }],
    ["update-epm-form", { form: "Input", changes: {} }],
    ["update-epm-form", { form: "Input", changes: { description: null } }],
    ["import-epm-form-data", { form: "Input", data: { dryRun: true } }],
    ["find-epm-forms-by-slices", { requiredSlices: [] }],
    ["create-epm-dashboard", { definition: wrongDashboard }],
    ["create-epm-dashboard", { definition: { ...dashboardDefinition, parentId: "also-set" } }],
    ["update-epm-dashboard-component", { dashboard: "Review", componentKey: "2_0", changes: { key: "other" } }],
    ["import-epm-dashboard-data", { dashboard: "Review", data: { components: [] } }],
  ];
  for (const [name, input] of cases) assert.equal((await f.call(name, input)).isError, true, name);
  assert.equal(f.calls.length, 0);
});

test("writes are not retried and uncertain outcomes carry a warning without logging content", async t => {
  const f = await fixture(t);
  process.env.EPM_MAX_RETRIES = "2";
  f.fail(new TypeError("private network marker"));
  const pkg = structuredClone(rulePackage); pkg.rules[0].script.source = "private-script-marker";
  const result = await f.call("create-epm-rule-package", { package: pkg });
  assert.equal(f.calls.length, 1);
  assert.equal(result.isError, true);
  assert.equal(result._meta.outcomeUncertain, true);
  assert.ok(!JSON.stringify(result).includes("private network marker"));
  assert.ok(!f.logs.join("").includes("private-script-marker"));
  assert.ok(!f.logs.join("").includes("fixture-password"));
});
