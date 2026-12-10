export type JsonMutation =
  | { op: "set"; path: string; json: string }
  | { op: "remove"; path: string }
  | { op: "nullify"; path: string }
  | { op: "empty_array"; path: string }
  | {
      op: "type_mismatch";
      path: string;
      targetType: "string" | "number" | "boolean" | "null";
    };

type MutationResult = { applied: boolean; value: unknown };

const MAX_OVERRIDE_JSON_LENGTH = 16_384;
const MAX_JSON_DEPTH = 64;
const MAX_MUTATION_BODY_BYTES = 5 * 1024 * 1024;

export function parseOverrideJson(json: string): unknown {
  if (typeof json !== "string" || json.length > MAX_OVERRIDE_JSON_LENGTH) {
    throw new Error("Replacement JSON must be at most 16,384 characters");
  }
  const value: unknown = JSON.parse(json);
  validateJsonValue(value, 0);
  return value;
}

function validateJsonValue(value: unknown, depth: number): void {
  if (depth > MAX_JSON_DEPTH) throw new Error("Replacement JSON is nested too deeply");
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new Error("Replacement JSON numbers must be finite");
  }
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) validateJsonValue(child, depth + 1);
  }
}

export function isJsonMutationPath(path: string): boolean {
  return parseJsonPointer(path) !== null;
}

export function applyJsonMutations(rawBody: string, mutations: JsonMutation[]): string {
  return previewJsonMutations(rawBody, mutations).body;
}

export function previewJsonMutations(
  rawBody: string,
  mutations: JsonMutation[],
): { body: string; matches: number[] } {
  const matches = mutations.map(() => 0);
  try {
    let value: unknown = JSON.parse(rawBody);
    const original = JSON.stringify(value);
    let replacementBytes = 0;
    mutations.forEach((mutation, index) => {
      const replacement = mutation.op === "remove" ? undefined : replacementValue(mutation);
      const bytesPerReplacement = mutation.op === "set"
        ? new TextEncoder().encode(JSON.stringify(replacement)).byteLength
        : 0;
      const result = applyJsonMutation(value, mutation, replacement, () => {
        replacementBytes += bytesPerReplacement;
        if (replacementBytes > MAX_MUTATION_BODY_BYTES) {
          throw new Error("Replacement budget exceeded");
        }
        matches[index] += 1;
      });
      if (result.applied) value = result.value;
    });

    const body = JSON.stringify(value);
    if (body !== original && new TextEncoder().encode(body).byteLength <= MAX_MUTATION_BODY_BYTES) {
      return { body, matches };
    }
  } catch {
    return { body: rawBody, matches: mutations.map(() => 0) };
  }
  return { body: rawBody, matches };
}

function applyJsonMutation(
  value: unknown,
  mutation: JsonMutation,
  replacement: unknown,
  onMatch: () => void,
): MutationResult {
  const path = parseJsonPointer(mutation.path);
  if (path == null) return { applied: false, value };

  if (path.length === 0) {
    if (mutation.op === "remove") return { applied: false, value };
    onMatch();
    return { applied: true, value: replacement };
  }

  return applyAtPath(value, path, mutation, replacement, onMatch);
}

function applyAtPath(
  value: unknown,
  path: string[],
  mutation: JsonMutation,
  replacement: unknown,
  onMatch: () => void,
): MutationResult {
  const [key, ...rest] = path;
  if (key === "*") {
    if (Array.isArray(value)) {
      let applied = false;
      for (let index = value.length - 1; index >= 0; index -= 1) {
        const result = applyChildMutation(value, String(index), rest, mutation, replacement, onMatch);
        applied ||= result.applied;
      }
      return { applied, value };
    }
    if (isObject(value)) {
      let applied = false;
      for (const childKey of Object.keys(value)) {
        const result = applyChildMutation(value, childKey, rest, mutation, replacement, onMatch);
        applied ||= result.applied;
      }
      return { applied, value };
    }
    return { applied: false, value };
  }

  if (!hasChild(value, key)) {
    if (mutation.op !== "set" || rest.length > 0) return { applied: false, value };
    if (isObject(value) || (Array.isArray(value) && key === "-")) {
      onMatch();
      if (Array.isArray(value)) value.push(structuredClone(replacement));
      else setChild(value, key, structuredClone(replacement));
      return { applied: true, value };
    }
    return { applied: false, value };
  }
  return applyChildMutation(value, key, rest, mutation, replacement, onMatch);
}

function applyChildMutation(
  parent: unknown,
  key: string,
  rest: string[],
  mutation: JsonMutation,
  replacement: unknown,
  onMatch: () => void,
): MutationResult {
  if (rest.length > 0) {
    const child = getChild(parent, key);
    const result = applyAtPath(child, rest, mutation, replacement, onMatch);
    if (result.applied) setChild(parent, key, result.value);
    return { applied: result.applied, value: parent };
  }

  onMatch();
  if (mutation.op === "remove") {
    removeChild(parent, key);
  } else {
    setChild(parent, key, structuredClone(replacement));
  }
  return { applied: true, value: parent };
}

function parseJsonPointer(path: string): string[] | null {
  if (path === "") return [];
  if (!path.startsWith("/") || path.length > 2048) return null;

  const tokens = path.slice(1).split("/");
  if (tokens.length > MAX_JSON_DEPTH) return null;
  if (tokens.some((token) => /~(?:[^01]|$)/.test(token))) return null;
  return tokens.map((token) => token.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function hasChild(value: unknown, key: string): boolean {
  if (Array.isArray(value)) {
    const index = parseArrayIndex(key);
    return index != null && index < value.length;
  }
  return (
    typeof value === "object" &&
    value !== null &&
    Object.prototype.hasOwnProperty.call(value, key)
  );
}

function getChild(value: unknown, key: string): unknown {
  return Array.isArray(value)
    ? value[parseArrayIndex(key) as number]
    : (value as Record<string, unknown>)[key];
}

function setChild(value: unknown, key: string, child: unknown): void {
  if (Array.isArray(value)) {
    value[parseArrayIndex(key) as number] = child;
  } else {
    Object.defineProperty(value, key, {
      value: child,
      configurable: true,
      enumerable: true,
      writable: true,
    });
  }
}

function removeChild(value: unknown, key: string): void {
  if (Array.isArray(value)) {
    value.splice(parseArrayIndex(key) as number, 1);
  } else {
    delete (value as Record<string, unknown>)[key];
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseArrayIndex(key: string): number | null {
  if (!/^(0|[1-9]\d*)$/.test(key)) return null;
  const index = Number(key);
  return Number.isSafeInteger(index) ? index : null;
}

function replacementValue(
  mutation: Exclude<JsonMutation, { op: "remove" }>,
): unknown {
  if (mutation.op === "set") return parseOverrideJson(mutation.json);
  if (mutation.op === "nullify") return null;
  if (mutation.op === "empty_array") return [];
  return valueForType(mutation.targetType);
}

export function collectJsonPaths(rawBody: string, maxPaths = 500): string[] {
  let value: unknown;
  try {
    value = JSON.parse(rawBody);
  } catch {
    return [];
  }

  const paths = new Set<string>();
  collectPaths(value, "", paths, maxPaths);
  return [...paths].sort();
}

function collectPaths(
  value: unknown,
  path: string,
  paths: Set<string>,
  maxPaths: number,
): void {
  if (paths.size >= maxPaths || value == null || typeof value !== "object")
    return;
  if (Array.isArray(value)) {
    if (value.length === 0) return;
    const wildcardPath = `${path}/*`;
    paths.add(wildcardPath);
    collectPaths(value[0], wildcardPath, paths, maxPaths);
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    if (paths.size >= maxPaths) return;
    const childPath = `${path}/${escapeJsonPointerToken(key)}`;
    paths.add(childPath);
    collectPaths(child, childPath, paths, maxPaths);
  }
}

function escapeJsonPointerToken(value: string): string {
  return value.replace(/~/g, "~0").replace(/\//g, "~1");
}

function valueForType(
  targetType: "string" | "number" | "boolean" | "null",
): unknown {
  if (targetType === "string") return "";
  if (targetType === "number") return 0;
  if (targetType === "boolean") return false;
  return null;
}
