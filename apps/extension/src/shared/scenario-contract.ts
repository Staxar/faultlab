import { MAX_SCENARIO_RULES, validateScenario, type Scenario } from "@faultlab/core";

export const MAX_ID_LENGTH = 200;
export const MAX_URL_LENGTH = 4_000;
export const MAX_MESSAGE_LENGTH = 2_000;
export const MAX_TARGET_LENGTH = 200;
// Match the existing Recorder capacity; older persisted files may exceed this.
export const MAX_RULES = MAX_SCENARIO_RULES;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

export function boundedString(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length <= limit;
}

const ACTION_KEYS: Record<string, readonly string[]> = {
  error: ["status"], delay: ["delayMs"], timeout: ["timeoutMs"],
  throttle: ["latencyMs", "downloadKbps", "uploadKbps"],
  mutate: ["mutations"], sequence: ["bodies"], offline: [],
};
const MUTATION_KEYS: Record<string, readonly string[]> = {
  set: ["json"], remove: [], nullify: [], empty_array: [], type_mismatch: ["targetType"],
};

function validMatcher(value: unknown): boolean {
  if (!isRecord(value) || !onlyKeys(value, ["urlIncludes", "urlEndpoint", "graphqlOperationName", "methods", "resourceTypes"])) return false;
  for (const key of ["urlIncludes", "urlEndpoint", "graphqlOperationName"]) {
    if (value[key] !== undefined && !boundedString(value[key], key === "graphqlOperationName" ? 100 : MAX_URL_LENGTH)) return false;
  }
  for (const key of ["methods", "resourceTypes"]) {
    const list = value[key];
    if (list !== undefined && (!Array.isArray(list) || list.length > 10 || !list.every(item => boundedString(item, 20)))) return false;
  }
  return true;
}

function validAction(value: unknown): boolean {
  if (!isRecord(value) || typeof value.type !== "string" || !Object.hasOwn(ACTION_KEYS, value.type) ||
      !onlyKeys(value, ["type", "probability", ...ACTION_KEYS[value.type]]) ||
      typeof value.probability !== "number") return false;
  if (value.type === "mutate") {
    return Array.isArray(value.mutations) && value.mutations.length <= 50 && value.mutations.every(mutation =>
      isRecord(mutation) && typeof mutation.op === "string" && Object.hasOwn(MUTATION_KEYS, mutation.op) &&
      onlyKeys(mutation, ["op", "path", ...MUTATION_KEYS[mutation.op]]) && boundedString(mutation.path, 2048));
  }
  if (value.type === "sequence") return Array.isArray(value.bodies) && value.bodies.length <= 20 && value.bodies.every(body => boundedString(body, 16384));
  return true;
}

export function isScenarioPayload(value: unknown, options: { persisted?: boolean } = {}): value is Scenario {
  if (!isRecord(value) || !onlyKeys(value, ["id", "name", "description", "builtIn", "rules"]) ||
      !boundedString(value.id, MAX_ID_LENGTH) || !boundedString(value.name, 50) ||
      !boundedString(value.description, 200) || typeof value.builtIn !== "boolean" ||
      !Array.isArray(value.rules) || (!options.persisted && value.rules.length > MAX_RULES)) return false;
  if (!value.rules.every(rule => isRecord(rule) &&
      onlyKeys(rule, ["id", "name", "enabled", "maxApplications", "matcher", "action"]) &&
      boundedString(rule.id, MAX_ID_LENGTH) && (options.persisted ? typeof rule.name === "string" : boundedString(rule.name, 200)) &&
      typeof rule.enabled === "boolean" && validMatcher(rule.matcher) && validAction(rule.action))) return false;
  try {
    return validateScenario(value as unknown as Scenario) === null;
  } catch {
    return false;
  }
}
