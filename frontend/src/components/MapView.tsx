import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import type { FeatureCollection } from "geojson";
import type { EdgeRef, Snapshot } from "../api/types";
import type { RoadIndex, RoadRecord, RoadStatus } from "../lib/roads";
import {
  bearingAlongRoad,
  extractPolygonRings,
  pointAlongRoad,
  roadMidpoint,
  uniqueEdges,
} from "../lib/roads";
import { edgeKey, parseEdge } from "../lib/edges";
import { formatItems } from "../lib/format";

interface MapViewProps {
  index: RoadIndex;
  states: Map<string, RoadStatus>;
  blockedEdges: EdgeRef[];
  activeRouteEdges: EdgeRef[];
  snapshot: Snapshot | null;
  selectedEdge: EdgeRef | null;
  onSelectEdge: (edge: EdgeRef | null) => void;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function baseStyle(
  status: RoadStatus,
  road: RoadRecord | undefined,
): L.PathOptions {
  const bridgeWeight = road?.bridge ? 0.6 : 0;
  switch (status) {
    case "blocked":
      return {
        color: "#ff5d6c",
        weight: 4.5 + bridgeWeight,
        opacity: 1,
        dashArray: "3 6",
        lineCap: "butt",
      };
    case "risk":
      return {
        color: "#ff9a4d",
        weight: 3.2 + bridgeWeight,
        opacity: 0.95,
        dashArray: "10 4",
      };
    case "caution":
      return {
        color: "#f2c15c",
        weight: 2.6 + bridgeWeight,
        opacity: 0.95,
        dashArray: "1 6",
      };
    case "active":
      return {
        color: "#65e4f8",
        weight: 4.2 + bridgeWeight,
        opacity: 1,
      };
    case "previous":
      return {
        color: "#93a3b8",
        weight: 2.4 + bridgeWeight,
        opacity: 0.8,
        dashArray: "7 8",
      };
    default:
      return {
        color: "#5c7188",
        weight: 1.4 + bridgeWeight,
        opacity: 0.7,
      };
  }
}

function mapBounds(roads: RoadRecord[]): L.LatLngBounds | null {
  const points: L.LatLng[] = [];
  for (const road of roads) {
    for (const coordinate of road.coords) {
      points.push(L.latLng(coordinate[1], coordinate[0]));
    }
  }
  return points.length > 0 ? L.latLngBounds(points) : null;
}

export function MapView({
  index,
  states,
  blockedEdges,
  activeRouteEdges,
  snapshot,
  selectedEdge,
  onSelectEdge,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const roadLayerRef = useRef<L.GeoJSON | null>(null);
  const edgeLayersRef = useRef(new Map<string, L.Path>());
  const markerGroupRef = useRef<L.LayerGroup | null>(null);
  const hazardGroupRef = useRef<L.LayerGroup | null>(null);
  const routeMarkerGroupRef = useRef<L.LayerGroup | null>(null);
  const fittedKeyRef = useRef<string | null>(null);
  const selectedKeyRef = useRef<string | null>(null);
  const statesRef = useRef(states);
  const indexRef = useRef(index);
  const onSelectRef = useRef(onSelectEdge);
  statesRef.current = states;
  indexRef.current = index;
  onSelectRef.current = onSelectEdge;

  const collection = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: index.roads.map(
        (road) => road.feature as unknown as FeatureCollection["features"][number],
      ),
    }),
    [index],
  );

  const statusSignature = useMemo(
    () =>
      JSON.stringify(
        [...states.entries()].sort(([a], [b]) => a.localeCompare(b)),
      ),
    [states],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }
    const map = L.map(container, {
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
      minZoom: 3,
      maxZoom: 19,
      keyboard: true,
      worldCopyJump: false,
    });
    map.setView([17.385, 78.4867], 12);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    map.on("click", () => {
      onSelectRef.current(null);
    });
    mapRef.current = map;
    markerGroupRef.current = L.layerGroup().addTo(map);
    hazardGroupRef.current = L.layerGroup().addTo(map);
    routeMarkerGroupRef.current = L.layerGroup().addTo(map);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObserver.observe(container);
    }
    const handleWindowResize = () => {
      map.invalidateSize({ animate: false });
    };
    window.addEventListener("resize", handleWindowResize);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", handleWindowResize);
      map.remove();
      mapRef.current = null;
      roadLayerRef.current = null;
      edgeLayersRef.current.clear();
      markerGroupRef.current = null;
      hazardGroupRef.current = null;
      routeMarkerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (roadLayerRef.current) {
      map.removeLayer(roadLayerRef.current);
      roadLayerRef.current = null;
    }
    edgeLayersRef.current.clear();
    if (index.roads.length === 0) {
      return;
    }

    const layer = L.geoJSON(collection, {
      style: (feature) => {
        const edge = parseEdge(feature?.properties?.edge);
        const road = edge ? indexRef.current.byKey.get(edgeKey(edge)) : undefined;
        const status = edge
          ? (statesRef.current.get(edgeKey(edge)) ?? "open")
          : "open";
        return baseStyle(status, road);
      },
      onEachFeature: (feature, featureLayer) => {
        const edge = parseEdge(feature.properties?.edge);
        const path = featureLayer as L.Path;
        if (!edge) {
          return;
        }
        const key = edgeKey(edge);
        const road = indexRef.current.byKey.get(key);
        edgeLayersRef.current.set(key, path);
        path.on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onSelectRef.current(edge);
        });
        path.bindTooltip(
          `${escapeHtml(road?.name ?? "Unnamed road")} · [${edge[0]},${edge[1]},${edge[2]}]${road?.bridge ? " · bridge" : ""}`,
          {
            sticky: true,
            direction: "top",
            className: "road-tooltip",
          },
        );
      },
    });
    layer.addTo(map);
    roadLayerRef.current = layer;

    const selectedKey = selectedKeyRef.current;
    const selectedPath = selectedKey
      ? edgeLayersRef.current.get(selectedKey)
      : undefined;
    if (selectedPath && selectedKey) {
      const status = statesRef.current.get(selectedKey) ?? "open";
      selectedPath.setStyle({
        ...baseStyle(status, indexRef.current.byKey.get(selectedKey)),
        color: "#ffffff",
        weight: 6,
        opacity: 1,
      });
      selectedPath.bringToFront();
    }

    const fitKey = snapshot?.run_id ?? "initial-roads";
    if (fittedKeyRef.current !== fitKey) {
      const bounds = mapBounds(index.roads);
      if (bounds && bounds.isValid()) {
        map.fitBounds(bounds.pad(0.06), { animate: false });
      }
      fittedKeyRef.current = fitKey;
    }
  }, [collection, index, snapshot?.run_id]);

  useEffect(() => {
    for (const [key, path] of edgeLayersRef.current) {
      const status = statesRef.current.get(key) ?? "open";
      const style = baseStyle(status, indexRef.current.byKey.get(key));
      path.setStyle(
        key === selectedKeyRef.current
          ? { ...style, color: "#ffffff", weight: 6, opacity: 1 }
          : style,
      );
    }
    const selected = selectedKeyRef.current;
    if (selected) {
      edgeLayersRef.current.get(selected)?.bringToFront();
    }
  }, [statusSignature]);

  const selectedKey = selectedEdge ? edgeKey(selectedEdge) : null;

  useEffect(() => {
    const previousKey = selectedKeyRef.current;
    const apply = (key: string | null) => {
      if (!key) {
        return;
      }
      const path = edgeLayersRef.current.get(key);
      if (!path) {
        return;
      }
      const status = statesRef.current.get(key) ?? "open";
      const style = baseStyle(status, indexRef.current.byKey.get(key));
      path.setStyle({ ...style, color: "#ffffff", weight: 6, opacity: 1 });
      path.bringToFront();
    };
    if (previousKey && previousKey !== selectedKey) {
      const path = edgeLayersRef.current.get(previousKey);
      if (path) {
        const status = statesRef.current.get(previousKey) ?? "open";
        path.setStyle(
          baseStyle(status, indexRef.current.byKey.get(previousKey)),
        );
      }
    }
    selectedKeyRef.current = selectedKey;
    apply(selectedKey);
  }, [selectedKey]);

  // Vehicles, camps and suppliers. Positions are computed from authoritative
  // edge offset or node; there is no client-side movement between snapshots.
  useEffect(() => {
    const group = markerGroupRef.current;
    if (!group) {
      return;
    }
    group.clearLayers();
    const currentIndex = indexRef.current;

    for (const vehicle of snapshot?.vehicles ?? []) {
      let position: [number, number] | null = null;
      let bearing = 0;
      if (vehicle.edge) {
        const road = currentIndex.byKey.get(edgeKey(vehicle.edge));
        if (road) {
          position = pointAlongRoad(road, vehicle.offset_mm);
          const fraction =
            vehicle.offset_mm === null || vehicle.offset_mm === undefined
              ? 0
              : Math.min(1, Math.max(0, vehicle.offset_mm / (road.lengthM * 1000)));
          bearing = bearingAlongRoad(road, fraction);
        }
      }
      if (!position && vehicle.node_id !== null && vehicle.node_id !== undefined) {
        position = currentIndex.nodes.get(vehicle.node_id) ?? null;
      }
      if (!position && vehicle.position) {
        position = vehicle.position;
      }
      if (!position) {
        continue;
      }
      const cargo = formatItems(vehicle.cargo);
      const title = `${vehicle.vehicle_id} · ${vehicle.status ?? "unknown"}${cargo !== "—" ? ` · ${cargo}` : ""}`;
      const icon = L.divIcon({
        className: "map-marker-shell",
        html: `<div class="vehicle-marker vehicle-${escapeHtml(vehicle.status ?? "available")}" title="${escapeHtml(title)}"><span class="vehicle-arrow" style="transform: rotate(${bearing.toFixed(0)}deg)">▲</span><span class="vehicle-id">${escapeHtml(vehicle.vehicle_id)}</span></div>`,
        iconSize: [64, 28],
        iconAnchor: [10, 14],
      });
      L.marker([position[1], position[0]], {
        icon,
        keyboard: false,
        interactive: true,
        title,
        alt: title,
      })
        .bindTooltip(escapeHtml(title), {
          direction: "top",
          className: "road-tooltip",
        })
        .addTo(group);
    }

    for (const camp of snapshot?.camps ?? []) {
      const position =
        camp.position ??
        (camp.node_id !== null && camp.node_id !== undefined
          ? (currentIndex.nodes.get(camp.node_id) ?? null)
          : null);
      if (!position) {
        continue;
      }
      const title = `${camp.camp_id} · camp${camp.priority ? ` · P${camp.priority}` : ""} · demand ${formatItems(camp.demand)}`;
      const icon = L.divIcon({
        className: "map-marker-shell",
        html: `<div class="camp-marker camp-priority-${camp.priority ?? 3}" title="${escapeHtml(title)}"><span class="camp-glyph" aria-hidden="true">◆</span><span class="marker-id">${escapeHtml(camp.camp_id)}</span><span class="marker-sub">P${camp.priority ?? "?"}</span></div>`,
        iconSize: [70, 30],
        iconAnchor: [12, 15],
      });
      L.marker([position[1], position[0]], {
        icon,
        keyboard: false,
        title,
        alt: title,
      })
        .bindTooltip(escapeHtml(title), {
          direction: "top",
          className: "road-tooltip",
        })
        .addTo(group);
    }

    for (const supplier of snapshot?.suppliers ?? []) {
      const position =
        supplier.position ??
        (supplier.node_id !== null && supplier.node_id !== undefined
          ? (currentIndex.nodes.get(supplier.node_id) ?? null)
          : null);
      if (!position) {
        continue;
      }
      const water = supplier.stock?.drinking_water ?? 0;
      const kits = supplier.stock?.medical_kits ?? 0;
      const stockLabel = [
        water > 0 ? `${water} L` : "",
        kits > 0 ? `${kits} kits` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const fullStock = [
        water > 0 ? `${water} L drinking water` : "",
        kits > 0 ? `${kits} medical kits` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const title = `${supplier.supplier_id} · supplier${fullStock ? ` · ${fullStock}` : ""}`;
      const icon = L.divIcon({
        className: "map-marker-shell",
        html: `<div class="supplier-marker" title="${escapeHtml(title)}"><span class="supplier-glyph" aria-hidden="true">■</span><span class="marker-id">${escapeHtml(supplier.supplier_id)}</span><span class="marker-sub">${escapeHtml(stockLabel || "0 stock")}</span></div>`,
        iconSize: [104, 32],
        iconAnchor: [12, 16],
      });
      L.marker([position[1], position[0]], {
        icon,
        keyboard: false,
        title,
        alt: title,
      })
        .bindTooltip(escapeHtml(title), {
          direction: "top",
          className: "road-tooltip",
        })
        .addTo(group);
    }
  }, [snapshot?.vehicles, snapshot?.camps, snapshot?.suppliers, index]);

  useEffect(() => {
    const group = hazardGroupRef.current;
    if (!group) {
      return;
    }
    group.clearLayers();
    for (const hazard of snapshot?.hazards ?? []) {
      const rings = extractPolygonRings(hazard.geometry);
      if (rings.length === 0) {
        continue;
      }
      const colour =
        hazard.severity === "blocked"
          ? "#ff5d6c"
          : hazard.severity === "danger"
            ? "#ff9a4d"
            : "#f2c15c";
      const latLngRings: L.LatLngTuple[][] = rings.map((ring) =>
        ring.map(([lon, lat]) => [lat, lon] as L.LatLngTuple),
      );
      L.polygon(latLngRings, {
        color: colour,
        weight: 2,
        opacity: 0.9,
        fillColor: colour,
        fillOpacity: 0.14,
        dashArray: "8 5",
        interactive: false,
      })
        .bindTooltip(
          `Hazard · ${hazard.severity} · ${hazard.source}${hazard.simulated ? " · simulated" : ""}`,
          { className: "road-tooltip" },
        )
        .addTo(group);
    }
  }, [snapshot?.hazards]);

  useEffect(() => {
    const group = routeMarkerGroupRef.current;
    if (!group) {
      return;
    }
    group.clearLayers();
    const currentIndex = indexRef.current;

    for (const edge of uniqueEdges(blockedEdges).slice(0, 30)) {
      const road = currentIndex.byKey.get(edgeKey(edge));
      if (!road) {
        continue;
      }
      const point = roadMidpoint(road);
      const icon = L.divIcon({
        className: "map-marker-shell",
        html: `<div class="edge-tag edge-tag-blocked">Blocked</div>`,
        iconSize: [56, 18],
        iconAnchor: [28, 9],
      });
      L.marker([point[1], point[0]], {
        icon,
        keyboard: false,
        interactive: false,
      }).addTo(group);
    }

    for (const edge of uniqueEdges(activeRouteEdges).slice(0, 40)) {
      const road = currentIndex.byKey.get(edgeKey(edge));
      if (!road) {
        continue;
      }
      const point = roadMidpoint(road);
      const bearing = bearingAlongRoad(road, 0.5);
      const icon = L.divIcon({
        className: "map-marker-shell",
        html: `<span class="route-chevron" style="transform: rotate(${bearing.toFixed(0)}deg)" aria-hidden="true">➤</span>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      L.marker([point[1], point[0]], {
        icon,
        keyboard: false,
        interactive: false,
      }).addTo(group);
    }
  }, [blockedEdges, activeRouteEdges, index]);

  return (
    <div
      className="map-canvas"
      ref={containerRef}
      role="region"
      aria-label="ReliefSwarm road map. Arrow keys pan the map; use the road picker for keyboard selection."
    />
  );
}
