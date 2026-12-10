import type { Scenario } from "@faultlab/core";

export const scenarioRecipes: ReadonlyArray<Omit<Scenario, "id" | "builtIn">> = [
  {
    name: "First checkout attempt fails",
    description: "Return HTTP 503 once so you can test the checkout retry.",
    rules: [{
      id: "checkout-retry",
      name: "Fail the first checkout",
      enabled: true,
      maxApplications: 1,
      matcher: {
        urlEndpoint: "https://example.test/api/checkout",
        methods: ["POST"],
        resourceTypes: ["fetch", "xhr"],
      },
      action: { type: "error", status: 503, probability: 1 },
    }],
  },
  {
    name: "Empty product list",
    description: "Set the items array to empty to test the catalog empty state.",
    rules: [{
      id: "empty-product-list",
      name: "Empty catalog items",
      enabled: true,
      matcher: {
        urlEndpoint: "https://example.test/api/products",
        methods: ["GET"],
        resourceTypes: ["fetch", "xhr"],
      },
      action: {
        type: "mutate",
        mutations: [{ op: "set", path: "/items", json: "[]" }],
        probability: 1,
      },
    }],
  },
  {
    name: "Product out of stock",
    description: "Set stock to zero and availability to false.",
    rules: [{
      id: "product-out-of-stock",
      name: "Override product availability",
      enabled: true,
      matcher: {
        urlEndpoint: "https://example.test/api/products/42",
        methods: ["GET"],
        resourceTypes: ["fetch", "xhr"],
      },
      action: {
        type: "mutate",
        mutations: [
          { op: "set", path: "/stock", json: "0" },
          { op: "set", path: "/available", json: "false" },
        ],
        probability: 1,
      },
    }],
  },
  {
    name: "Polling transition",
    description: "Return pending and then ready to test a polling flow.",
    rules: [{
      id: "polling-transition",
      name: "Return job states in order",
      enabled: true,
      matcher: {
        urlEndpoint: "https://example.test/api/jobs/42",
        methods: ["GET"],
        resourceTypes: ["fetch", "xhr"],
      },
      action: {
        type: "sequence",
        bodies: ['{"state":"pending"}', '{"state":"ready"}'],
        probability: 1,
      },
    }],
  },
];
