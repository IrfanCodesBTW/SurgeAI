import type { EdgeRef } from "../api/types";

function toInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Parse the API's keyed directed edge form. Accepts `[u, v, key]`, a
 * `{u, v, key}` object, or the compact string `"u,v,key"`. Parallel edges
 * keep their nonnegative key; nothing is merged or normalised to a road pair.
 */
export function parseEdge(value: unknown): EdgeRef | null {
  if (Array.isArray(value) && value.length >= 3) {
    const u = toInteger(value[0]);
    const v = toInteger(value[1]);
    const key = toInteger(value[2]);
    return u === null || v === null || key === null || key < 0
      ? null
      : [u, v, key];
  }

  if (typeof value === "string") {
    const parts = value.split(",");
    return parts.length === 3 ? parseEdge(parts) : null;
  }

  if (typeof value === "object" && value !== null) {
    const candidate = value as Record<string, unknown>;
    const u = toInteger(candidate.u ?? candidate.from ?? candidate.source);
    const v = toInteger(candidate.v ?? candidate.to ?? candidate.target);
    const key = toInteger(candidate.key ?? 0);
    return u === null || v === null || key === null || key < 0
      ? null
      : [u, v, key];
  }

  return null;
}

export function edgeKey(edge: EdgeRef): string {
  return `${edge[0]},${edge[1]},${edge[2]}`;
}

export function edgeEquals(a: EdgeRef | null, b: EdgeRef | null): boolean {
  return a !== null && b !== null && edgeKey(a) === edgeKey(b);
}

export function formatEdge(edge: EdgeRef): string {
  return `[${edge[0]},${edge[1]},${edge[2]}]`;
}

export function edgeNodes(edge: EdgeRef): [number, number] {
  return [edge[0], edge[1]];
}

export function isEdgeRef(value: unknown): value is EdgeRef {
  return parseEdge(value) !== null;
}
