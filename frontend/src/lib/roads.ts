import type {
  EdgeRef,
  Hazard,
  LonLat,
  RoadCollection,
  RoadFeature,
  Route,
  Snapshot,
} from "../api/types";
import { edgeKey, parseEdge } from "./edges";

export type RoadStatus =
  | "open"
  | "caution"
  | "risk"
  | "blocked"
  | "active"
  | "previous";

export interface RoadRecord {
  edge: EdgeRef;
  key: string;
  name: string;
  roadClass: string;
  bridge: boolean;
  coords: LonLat[];
  lengthM: number;
  riskBps: number;
  attribution: string[];
  feature: RoadFeature;
}

export interface RoadIndex {
  roads: RoadRecord[];
  byKey: Map<string, RoadRecord>;
  nodes: Map<number, LonLat>;
  attribution: string[];
}

export interface RoadStateSummary {
  states: Map<string, RoadStatus>;
  blockedEdges: EdgeRef[];
  activeRouteEdges: EdgeRef[];
  previousRouteEdges: EdgeRef[];
  hazards: Hazard[];
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readCoordinates(feature: RoadFeature): LonLat[] {
  const geometry = feature.geometry;
  if (!geometry || geometry.type !== "LineString") {
    return [];
  }
  if (!Array.isArray(geometry.coordinates)) {
    return [];
  }
  return geometry.coordinates.filter(
    (point): point is LonLat =>
      Array.isArray(point) &&
      point.length >= 2 &&
      typeof point[0] === "number" &&
      typeof point[1] === "number" &&
      Number.isFinite(point[0]) &&
      Number.isFinite(point[1]),
  );
}

function readAttribution(
  value: unknown,
  fallback: string[],
): string[] {
  if (typeof value === "string" && value.trim() !== "") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }
  return fallback;
}

function distanceMetres(a: LonLat, b: LonLat): number {
  const meanLat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const dx = (b[0] - a[0]) * Math.cos(meanLat);
  const dy = b[1] - a[1];
  return Math.hypot(dx, dy) * 111_320;
}

export function polylineLength(coords: LonLat[]): number {
  let total = 0;
  for (let index = 1; index < coords.length; index += 1) {
    total += distanceMetres(coords[index - 1], coords[index]);
  }
  return total;
}

export function buildRoadIndex(collection: RoadCollection | null): RoadIndex {
  const collectionAttribution = readAttribution(collection?.attribution, []);
  const roads: RoadRecord[] = [];
  const byKey = new Map<string, RoadRecord>();
  const nodes = new Map<number, LonLat>();

  for (const feature of collection?.features ?? []) {
    const edge = parseEdge(feature.properties.edge);
    const coords = readCoordinates(feature);
    if (!edge || coords.length < 2) {
      continue;
    }
    const key = edgeKey(edge);
    if (byKey.has(key)) {
      continue;
    }
    const lengthM = asNumber(feature.properties.length_m) ?? polylineLength(coords);
    const name =
      asString(feature.properties.name) ??
      `Road ${edge[0]}→${edge[1]}`;
    const road: RoadRecord = {
      edge,
      key,
      name,
      roadClass: asString(feature.properties.road_class) ?? "unclassified",
      bridge: Boolean(feature.properties.bridge),
      coords,
      lengthM: Math.max(1, lengthM),
      riskBps: asNumber(feature.properties.risk_bps) ?? 0,
      attribution: readAttribution(
        feature.properties.attribution,
        collectionAttribution,
      ),
      feature,
    };
    roads.push(road);
    byKey.set(key, road);
    if (!nodes.has(edge[0])) {
      nodes.set(edge[0], coords[0]);
    }
    if (!nodes.has(edge[1])) {
      nodes.set(edge[1], coords[coords.length - 1]);
    }
  }

  roads.sort(
    (a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key),
  );

  return {
    roads,
    byKey,
    nodes,
    attribution: collectionAttribution,
  };
}

export function roadStates(snapshot: Snapshot | null): RoadStateSummary {
  const states = new Map<string, RoadStatus>();
  const blockedEdges: EdgeRef[] = [];
  const activeRouteEdges: EdgeRef[] = [];
  const previousRouteEdges: EdgeRef[] = [];
  const hazards = snapshot?.hazards ?? [];

  const apply = (edge: EdgeRef, status: RoadStatus) => {
    const key = edgeKey(edge);
    const current = states.get(key);
    const priority: Record<RoadStatus, number> = {
      open: 0,
      caution: 1,
      risk: 2,
      previous: 3,
      active: 4,
      blocked: 5,
    };
    if (!current || priority[status] >= priority[current]) {
      states.set(key, status);
    }
  };

  for (const hazard of hazards) {
    const status =
      hazard.severity === "blocked"
        ? "blocked"
        : hazard.severity === "danger"
          ? "risk"
          : "caution";
    for (const edge of hazard.edges ?? []) {
      apply(edge, status);
      if (status === "blocked") {
        blockedEdges.push(edge);
      }
    }
  }

  const routes: Route[] = snapshot?.routes ?? [];
  for (const route of routes) {
    if (route.status === "invalidated" || route.status === "completed") {
      for (const edge of route.edges ?? []) {
        apply(edge, "previous");
        previousRouteEdges.push(edge);
      }
    }
  }
  for (const route of routes) {
    if (route.status === "active") {
      for (const edge of route.edges ?? []) {
        apply(edge, "active");
        activeRouteEdges.push(edge);
      }
    }
  }

  return { states, blockedEdges, activeRouteEdges, previousRouteEdges, hazards };
}

export function pointAtFraction(
  coords: LonLat[],
  fraction: number,
): LonLat | null {
  if (coords.length === 0) {
    return null;
  }
  const target = Math.min(1, Math.max(0, fraction));
  if (coords.length === 1 || target === 0) {
    return coords[0];
  }
  const segments = coords.slice(1).map((point, index) => ({
    start: coords[index],
    end: point,
    length: distanceMetres(coords[index], point),
  }));
  const total = segments.reduce((sum, segment) => sum + segment.length, 0);
  if (total === 0) {
    return coords[0];
  }
  let remaining = total * target;
  for (const segment of segments) {
    if (remaining <= segment.length || segment === segments.at(-1)) {
      const ratio = segment.length === 0 ? 0 : remaining / segment.length;
      return [
        segment.start[0] + (segment.end[0] - segment.start[0]) * ratio,
        segment.start[1] + (segment.end[1] - segment.start[1]) * ratio,
      ];
    }
    remaining -= segment.length;
  }
  return coords[coords.length - 1];
}

export function pointAlongRoad(
  road: RoadRecord,
  offsetMm: number | null | undefined,
): LonLat {
  const fraction =
    offsetMm === null || offsetMm === undefined
      ? 0
      : Math.min(1, Math.max(0, offsetMm / (road.lengthM * 1000)));
  return pointAtFraction(road.coords, fraction) ?? road.coords[0];
}

export function bearingAlongRoad(
  road: RoadRecord,
  fraction: number,
): number {
  const point = pointAtFraction(road.coords, fraction);
  const ahead = pointAtFraction(road.coords, Math.min(1, fraction + 0.02));
  if (!point || !ahead) {
    return 0;
  }
  const angle =
    (Math.atan2(ahead[1] - point[1], ahead[0] - point[0]) * 180) / Math.PI;
  return angle;
}

export function roadMidpoint(road: RoadRecord): LonLat {
  return pointAtFraction(road.coords, 0.5) ?? road.coords[0];
}

export function roadLabel(road: RoadRecord): string {
  return `${road.name} · ${road.edge[0]}→${road.edge[1]} key ${road.edge[2]}`;
}

export function uniqueEdges(edges: EdgeRef[]): EdgeRef[] {
  const seen = new Set<string>();
  const unique: EdgeRef[] = [];
  for (const edge of edges) {
    const key = edgeKey(edge);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(edge);
    }
  }
  return unique;
}

export function searchRoads(
  roads: RoadRecord[],
  query: string,
  limit = 40,
): RoadRecord[] {
  const term = query.trim().toLowerCase();
  if (term === "") {
    return [];
  }
  const matches: RoadRecord[] = [];
  for (const road of roads) {
    const haystack = [
      road.name,
      road.roadClass,
      road.key,
      `${road.edge[0]},${road.edge[1]}`,
      road.bridge ? "bridge" : "",
    ]
      .join(" ")
      .toLowerCase();
    if (haystack.includes(term)) {
      matches.push(road);
      if (matches.length >= limit) {
        break;
      }
    }
  }
  return matches;
}

export function extractPolygonRings(geometry: unknown): LonLat[][] {
  if (!geometry) {
    return [];
  }
  if (Array.isArray(geometry)) {
    if (
      geometry.length > 0 &&
      Array.isArray(geometry[0]) &&
      typeof geometry[0][0] === "number"
    ) {
      return [geometry as LonLat[]];
    }
    return (geometry as unknown[])
      .map(extractPolygonRings)
      .filter((rings) => rings.length > 0)
      .flat();
  }
  if (typeof geometry === "object" && geometry !== null) {
    const record = geometry as Record<string, unknown>;
    const type = record.type;
    const coordinates = record.coordinates;
    if (!Array.isArray(coordinates)) {
      return [];
    }
    if (type === "Polygon") {
      return coordinates.filter(
        (ring): ring is LonLat[] =>
          Array.isArray(ring) &&
          ring.every(
            (point) =>
              Array.isArray(point) &&
              typeof point[0] === "number" &&
              typeof point[1] === "number",
          ),
      );
    }
    if (type === "MultiPolygon") {
      return (coordinates as unknown[])
        .map((polygon) =>
          extractPolygonRings({ type: "Polygon", coordinates: polygon }),
        )
        .flat();
    }
  }
  return [];
}
