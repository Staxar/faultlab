import { describe, expect, it } from "vitest";
import {
  createScenarioFromRecordedRequests,
  defaultScenarios,
  formatObservatoryMarkdown,
  groupDetectedIssues,
  getSequenceReplacement,
  MAX_SEQUENCE_BODIES,
  matchesRule,
  redactReportText,
  validateScenario,
  type DetectedIssue,
} from "./index";
import { applyJsonMutations, collectJsonPaths, parseOverrideJson, previewJsonMutations } from "./mutations";

describe("scenario validation and matching", () => {
  it("accepts the built-in scenarios", () => {
    expect(defaultScenarios.every((scenario) => validateScenario(scenario) === null)).toBe(true);
  });

  it("rejects an invalid application limit", () => {
    const scenario = structuredClone(defaultScenarios[0]);
    scenario.rules[0].maxApplications = 0;
    expect(validateScenario(scenario)).toBe("Application limit must be between 1 and 1000");
  });

  it("validates timeout bounds", () => {
    const scenario = structuredClone(defaultScenarios[0]);
    scenario.rules[0].action = {
      type: "timeout",
      timeoutMs: 50,
      probability: 1,
    };
    expect(validateScenario(scenario)).toBe(
      "Timeout must be between 100 and 60000 ms",
    );
    scenario.rules[0].action = {
      type: "timeout",
      timeoutMs: 5000,
      probability: 1,
    };
    expect(validateScenario(scenario)).toBeNull();
  });

  it("matches method, resource type, and URL together", () => {
    const rule = structuredClone(defaultScenarios[0].rules[0]);
    rule.matcher = { urlIncludes: "/checkout", methods: ["POST"], resourceTypes: ["fetch"] };
    expect(matchesRule(rule, { url: "https://example.test/checkout", method: "POST", resourceType: "fetch" })).toBe(true);
    expect(matchesRule(rule, { url: "https://example.test/checkout", method: "GET", resourceType: "fetch" })).toBe(false);
  });

  it("matches an exact origin and path while allowing query parameters", () => {
    const scenario = structuredClone(defaultScenarios[0]);
    const rule = scenario.rules[0];
    rule.matcher = { urlEndpoint: "https://example.test/api/items", methods: ["GET"] };
    expect(validateScenario(scenario)).toBeNull();

    const matches = (url: string) => matchesRule(rule, { url, method: "GET" });
    expect(matches("https://example.test:443/api/items?sort=price")).toBe(true);
    expect(matches("https://example.test/api/items-extra")).toBe(false);
    expect(matches("https://example.test/api/items/")).toBe(false);
    expect(matches("https://example.test:8443/api/items")).toBe(false);
    expect(matches("http://example.test/api/items")).toBe(false);
    expect(matches("https://other.test/api/items")).toBe(false);
    expect(matches("https://other.test/?url=https://example.test/api/items")).toBe(false);
    expect(matches("not-a-url")).toBe(false);

    for (const invalid of ["", "/api/items", "file:///api/items", "https://user@example.test/api/items", "https://example.test/api/items?x=1", "https://example.test/api/items#top"]) {
      rule.matcher.urlEndpoint = invalid;
      expect(validateScenario(scenario)).toBe("Enter an exact HTTP or HTTPS endpoint without a query or fragment");
    }
  });
});

describe("response sequences", () => {
  it("uses configured JSON bodies in order and passes through after exhaustion or for non-JSON", () => {
    const action = { type: "sequence", bodies: ["false", '[{"ready":true}]'], probability: 1 } as const;
    const sequence = { ...action, bodies: [...action.bodies] };
    expect(getSequenceReplacement(sequence, 0, '{"status":"pending"}')).toBe("false");
    expect(getSequenceReplacement(sequence, 1, "null")).toBe('[{"ready":true}]');
    expect(getSequenceReplacement(sequence, 2, "{}")).toBeUndefined();
    expect(getSequenceReplacement(sequence, 0, "<html>")).toBeUndefined();
  });

  it("rejects invalid counts, malformed bodies, and bodies above the JSON size limit", () => {
    const scenario = structuredClone(defaultScenarios[0]);
    const action = { type: "sequence" as const, probability: 1, bodies: ["null", "false"] };
    scenario.rules[0].action = action;
    expect(validateScenario(scenario)).toBeNull();
    action.bodies = ["null", "{"];
    expect(validateScenario(scenario)).toBe("Response 2 · Enter valid replacement JSON");
    action.bodies = ["null", JSON.stringify("a".repeat(16_384))];
    expect(validateScenario(scenario)).toContain("Response 2");
    action.bodies = ["null"];
    expect(validateScenario(scenario)).toContain("2 to 20");
    action.bodies = Array(MAX_SEQUENCE_BODIES + 1).fill("null");
    expect(validateScenario(scenario)).toContain("2 to 20");
  });
});

describe("JSON mutations", () => {
  it("applies pointer mutations and wildcard paths", () => {
    const body = JSON.stringify({ items: [{ id: 1 }, { id: 2 }], profile: { email: "a@b.test" } });
    expect(applyJsonMutations(body, [{ op: "remove", path: "/items/*/id" }])).toBe(
      JSON.stringify({ items: [{}, {}], profile: { email: "a@b.test" } }),
    );
  });

  it("rejects malformed pointer escapes and supports escaped keys", () => {
    const body = '{"a~":1,"a/b":2,"~2":3}';
    expect(applyJsonMutations(body, [{ op: "remove", path: "/a~" }])).toBe(body);
    expect(applyJsonMutations(body, [{ op: "remove", path: "/~2" }])).toBe(body);
    expect(applyJsonMutations(body, [{ op: "remove", path: "/a~0" }, { op: "remove", path: "/a~1b" }])).toBe('{"~2":3}');
  });

  it("sets falsey values, inserts fields and runs operations in order", () => {
    const raw = '{"user":{"name":"Jane"},"items":[1,2],"stock":3}';
    const result = previewJsonMutations(raw, [
      { op: "set", path: "/user/name", json: '""' },
      { op: "set", path: "/user/active", json: "false" },
      { op: "set", path: "/stock", json: "0" },
      { op: "set", path: "/items/0", json: "null" },
      { op: "set", path: "/items/-", json: '{"id":3}' },
      { op: "remove", path: "/items/1" },
      { op: "set", path: "/items/1/id", json: "4" },
      { op: "set", path: "/missing/child", json: "true" },
      { op: "set", path: "/items/99", json: "true" },
    ]);
    expect(JSON.parse(result.body)).toEqual({
      user: { name: "", active: false },
      items: [null, { id: 4 }],
      stock: 0,
    });
    expect(result.matches).toEqual([1, 1, 1, 1, 1, 1, 1, 0, 0]);
  });

  it("replaces the whole response and isolates wildcard replacements", () => {
    const result = previewJsonMutations("null", [
      { op: "set", path: "", json: "[{},{}]" },
      { op: "set", path: "/*/example", json: '{"id":1}' },
      { op: "set", path: "/0/example/id", json: "2" },
    ]);
    expect(JSON.parse(result.body)).toEqual([{ example: { id: 2 } }, { example: { id: 1 } }]);
    expect(result.matches).toEqual([1, 2, 1]);
  });

  it("sets special property names as own JSON fields without following prototypes", () => {
    const body = applyJsonMutations("{}", [
      { op: "set", path: "/constructor/prototype/faultlab", json: "true" },
      { op: "set", path: "/__proto__", json: '{"safe":true}' },
      { op: "set", path: "/__proto__/value", json: "1" },
    ]);
    expect(body).toBe('{"__proto__":{"safe":true,"value":1}}');
    expect(Object.prototype).not.toHaveProperty("faultlab");
    expect(Object.prototype).not.toHaveProperty("safe");
  });

  it("preserves original bytes for no-ops and invalid replacements", () => {
    const body = '{ "value": false }';
    expect(applyJsonMutations(body, [{ op: "set", path: "/value", json: "false" }])).toBe(body);
    expect(applyJsonMutations(body, [{ op: "set", path: "", json: "{" }])).toBe(body);
  });

  it("rejects oversized, deeply nested and non-finite custom JSON", () => {
    expect(() => parseOverrideJson(JSON.stringify("a".repeat(16_384)))).toThrow();
    expect(() => parseOverrideJson("[".repeat(65) + "0" + "]".repeat(65))).toThrow();
    expect(() => parseOverrideJson("1e400")).toThrow();
    const scenario = structuredClone(defaultScenarios.find(({ id }) => id === "bad-data")!);
    scenario.rules[0].action = {
      type: "mutate",
      probability: 1,
      mutations: [{ op: "set", path: "/value", json: "undefined" }],
    };
    expect(validateScenario(scenario)).toBe("Enter valid replacement JSON");
  });

  it("bounds wildcard response expansion", () => {
    const body = JSON.stringify(Array(400).fill(null));
    expect(applyJsonMutations(body, [
      { op: "set", path: "/*", json: JSON.stringify("a".repeat(16_000)) },
    ])).toBe(body);
  });

  it("passes invalid JSON through unchanged", () => {
    const body = "not-json";
    expect(applyJsonMutations(body, [{ op: "nullify", path: "/value" }])).toBe(body);
    expect(collectJsonPaths(body)).toEqual([]);
  });
});

describe("Error Observatory", () => {
  const issue = (overrides: Partial<DetectedIssue> = {}): DetectedIssue => ({
    id: crypto.randomUUID(),
    timestamp: 1000,
    tabId: 7,
    type: "runtime",
    message: "Checkout crashed",
    ...overrides,
  });

  it("groups repeated issues and preserves the time range", () => {
    const findings = groupDetectedIssues([
      issue(),
      issue({ timestamp: 2000 }),
      issue({ id: crypto.randomUUID(), message: "Another issue" }),
    ]);
    expect(findings).toHaveLength(2);
    expect(findings.find((finding) => finding.message === "Checkout crashed")).toMatchObject({
      count: 2,
      firstSeen: 1000,
      lastSeen: 2000,
    });
  });

  it.each([
    ["Authorization: Bearer part.one.two", "Authorization: Bearer [REDACTED]"],
    ["#access_token=example&tab=1", "#access_token=[REDACTED]&tab=1"],
    ["?refresh_token=short&api_key=local&view=cart", "?refresh_token=[REDACTED]&api_key=[REDACTED]&view=cart"],
    ["GET /checkout?view=cart", "GET /checkout?view=cart"],
  ])("redacts credentials while preserving useful context in %s", (input, expected) => {
    expect(redactReportText(input)).toBe(expected);
  });

  it("redacts sensitive query values in a markdown export", () => {
    const data = {
      issues: [issue({ url: "https://example.test/checkout?token=secret-value" })],
      injections: [],
      notes: [{ id: "note-1", timestamp: 1000, body: "token=another-secret-value" }],
    };
    const markdown = formatObservatoryMarkdown(data);
    expect(markdown).toContain("token=[REDACTED]");
    expect(markdown).not.toContain("secret-value");
    expect(redactReportText("Bearer abcdefghijklmnopqrstuvwxyz123456")).toContain("[REDACTED]");
  });
});

describe("recorded scenario generation", () => {
  it("creates one delay rule per unique request shape", () => {
    const scenario = createScenarioFromRecordedRequests(
      "Checkout journey",
      [
        { id: "1", url: "https://example.test/cart?cache=1", method: "GET", resourceType: "fetch" },
        { id: "2", url: "https://example.test/cart?cache=2", method: "GET", resourceType: "fetch" },
      ],
      "custom-checkout",
    );
    expect(scenario.builtIn).toBe(false);
    expect(scenario.rules).toHaveLength(1);
    expect(scenario.rules[0].action).toMatchObject({ type: "delay", delayMs: 800 });
  });
});
