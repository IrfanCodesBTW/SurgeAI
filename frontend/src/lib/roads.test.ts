import { describe, expect, it } from "vitest";
import { normalizeRoadCollection } from "../api/normalize";
import {
  buildRoadIndex,
  extractPolygonRings,
  pointAtFraction,
  roadStates,
  searchRoads,
} from "./roads";
import { makeSnapshot } from "../test/fixtures";

function roads() {
  return buildRoadIndex(
    normalizeRoadCollection({
      type: "FeatureCollection",
      attribution: "© OpenStreetMap contributors",
      features: [
        {
          type: "Feature",
          properties: {
            edge: [1, 2, 0],
            name: "Relay bridge",
            road_class: "primary",
            bridge: true,
            length_m: 100,
          },
          geometry: {
            type: "LineString",
            coordinates: [
              [78.48, 17.38],
              [78.49, 17.39],
            ],
          },
        },
        {
          type: "Feature",
          properties: {
            edge: [1, 2, 1],
            name: "Relay bridge",
            road_class: "primary",
            length_m: 200,
          },
          geometry: {
            type: "LineString",
            coordinates: [
              [78.48, 17.38],
              [78.5, 17.4],
            ],
          },
        },
        {
          type: "Feature",
          properties: {
            edge: [2, 3, 0],
            name: "Camp approach",
            road_class: "residential",
            length_m: 150,
          },
          geometry: {
            type: "LineString",
            coordinates: [
              [78.49, 17.39],
              [78.51, 17.41],
            ],
          },
        },
      ],
    }),
  );
}

describe("local road index", () => {
  it("keeps parallel edges separate by key", () => {
    const index = roads();
    expect(index.roads).toHaveLength(3);
    expect(index.byKey.has("1,2,0")).toBe(true);
    expect(index.byKey.has("1,2,1")).toBe(true);
    expect(index.byKey.get("1,2,1")?.lengthM).toBe(200);
  });

  it("derives node coordinates from edge endpoints", () => {
    const index = roads();
    expect(index.nodes.get(1)).toEqual([78.48, 17.38]);
    expect(index.nodes.get(3)).toEqual([78.51, 17.41]);
  });

  it("filters the picker by name or key and caps the result", () => {
    const index = roads();
    expect(searchRoads(index.roads, "camp")).toHaveLength(1);
    expect(searchRoads(index.roads, "1,2,1")).toHaveLength(1);
    expect(searchRoads(index.roads, "bridge")).toHaveLength(2);
    expect(searchRoads(index.roads, "", 10)).toHaveLength(0);
  });

  it("blocks a keyed edge without affecting its parallel key", () => {
    const snapshot = makeSnapshot({
      hazards: [
        {
          hazard_id: "h1",
          severity: "blocked",
          source: "scenario",
          edges: [[1, 2, 0]],
          simulated: true,
        },
      ],
      routes: [
        {
          route_id: "r1",
          vehicle_id: "V01",
          edges: [[1, 2, 1]],
          status: "active",
        },
      ],
    });
    const states = roadStates(snapshot).states;
    expect(states.get("1,2,0")).toBe("blocked");
    expect(states.get("1,2,1")).toBe("active");
  });

  it("prioritises a blocked state over an old route", () => {
    const snapshot = makeSnapshot({
      hazards: [
        {
          hazard_id: "h1",
          severity: "blocked",
          source: "operator",
          edges: [[2, 3, 0]],
        },
      ],
      routes: [
        {
          route_id: "old",
          edges: [[2, 3, 0]],
          status: "invalidated",
        },
      ],
    });
    expect(roadStates(snapshot).states.get("2,3,0")).toBe("blocked");
  });

  it("interpolates a point along polyline fraction", () => {
    const point = pointAtFraction(
      [
        [0, 0],
        [0.01, 0],
      ],
      0.5,
    );
    expect(point?.[1]).toBe(0);
    expect(point?.[0]).toBeCloseTo(0.005, 6);
  });

  it("extracts polygon rings from GeoJSON and plain rings", () => {
    const ring = [
      [78.48, 17.38],
      [78.49, 17.38],
      [78.49, 17.39],
      [78.48, 17.38],
    ];
    expect(
      extractPolygonRings({ type: "Polygon", coordinates: [ring] }),
    ).toHaveLength(1);
    expect(extractPolygonRings(ring)).toHaveLength(1);
    expect(extractPolygonRings(null)).toHaveLength(0);
  });
});
