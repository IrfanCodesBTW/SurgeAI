import { useEffect, useMemo, useRef, useState } from "react";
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
import type { MapView as MapViewMode } from "./Header";

interface MapViewProps {
  index: RoadIndex;
  states: Map<string, RoadStatus>;
  blockedEdges: EdgeRef[];
  activeRouteEdges: EdgeRef[];
  snapshot: Snapshot | null;
  selectedEdge: EdgeRef | null;
  selectedVehicleId: string | null;
  selectedCampId: string | null;
  onSelectEdge: (edge: EdgeRef | null) => void;
  onSelectVehicle: (vehicleId: string | null) => void;
  onSelectCamp: (campId: string | null) => void;
  view: MapViewMode;
  focusEdge?: EdgeRef | null;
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
  const bridgeWeight = road?.bridge ? 0.8 : 0;
  switch (status) {
    case "blocked":
      return {
        color: "#EF4444",
        weight: 5 + bridgeWeight,
        opacity: 1,
        dashArray: "4 6",
        lineCap: "butt",
      };
    case "risk":
      return {
        color: "#F5A623",
        weight: 4 + bridgeWeight,
        opacity: 0.95,
        dashArray: "10 5",
      };
    case "caution":
      return {
        color: "#F5A623",
        weight: 3.2 + bridgeWeight,
        opacity: 0.9,
        dashArray: "1 6",
      };
    case "active":
      return {
        color: "#FF6B35",
        weight: 4.6 + bridgeWeight,
        opacity: 1,
      };
    case "previous":
      return {
        color: "#94A3B8",
        weight: 2.6 + bridgeWeight,
        opacity: 0.75,
        dashArray: "7 8",
      };
    default:
      return {
        color: "#FFFFFF",
        weight: 2.8 + bridgeWeight,
        opacity: 1,
      };
  }
}

function roadCasing(status: RoadStatus, road: RoadRecord | undefined): L.PathOptions {
  const bridgeWeight = road?.bridge ? 1 : 0;
  const base = baseStyle(status, road);
  return {
    ...base,
    color: "#C9D7D2",
    weight: (base.weight ?? 2) + 3.2 + bridgeWeight,
    opacity: status === "open" ? 1 : 0.4,
    dashArray: undefined,
  };
}

function scenarioBounds(snapshot: Snapshot | null, index: RoadIndex): L.LatLngBounds | null {
  if (!snapshot) {
    return null;
  }
  const points: L.LatLng[] = [];
  const add = (position: [number, number] | null | undefined) => {
    if (position) {
      points.push(L.latLng(position[1], position[0]));
    }
  };
  for (const camp of snapshot.camps ?? []) {
    add(
      camp.position ??
        (camp.node_id !== null && camp.node_id !== undefined
          ? (index.nodes.get(camp.node_id) ?? null)
          : null),
    );
  }
  for (const supplier of snapshot.suppliers ?? []) {
    add(
      supplier.position ??
        (supplier.node_id !== null && supplier.node_id !== undefined
          ? (index.nodes.get(supplier.node_id) ?? null)
          : null),
    );
  }
  for (const vehicle of snapshot.vehicles ?? []) {
    if (vehicle.edge) {
      const road = index.byKey.get(edgeKey(vehicle.edge));
      if (road) {
        add(roadMidpoint(road));
        continue;
      }
    }
    add(
      vehicle.position ??
        (vehicle.node_id !== null && vehicle.node_id !== undefined
          ? (index.nodes.get(vehicle.node_id) ?? null)
          : null),
    );
  }
  for (const route of snapshot.routes ?? []) {
    for (const edge of route.edges ?? []) {
      const road = index.byKey.get(edgeKey(edge));
      if (road) {
        add(roadMidpoint(road));
      }
    }
  }
  return points.length > 1 ? L.latLngBounds(points) : null;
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

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const CLUSTER_ZOOM = 13;

export function MapView({
  index,
  states,
  blockedEdges,
  activeRouteEdges,
  snapshot,
  selectedEdge,
  selectedVehicleId,
  selectedCampId,
  onSelectEdge,
  onSelectVehicle,
  onSelectCamp,
  view,
  focusEdge = null,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const roadLayerRef = useRef<L.LayerGroup | null>(null);
  const casingLayerRef = useRef<L.LayerGroup | null>(null);
  const edgeLayersRef = useRef(new Map<string, L.Path>());
  const markerGroupRef = useRef<L.LayerGroup | null>(null);
  const hazardGroupRef = useRef<L.LayerGroup | null>(null);
  const routeMarkerGroupRef = useRef<L.LayerGroup | null>(null);
  const fittedKeyRef = useRef<string | null>(null);
  const selectedKeyRef = useRef<string | null>(null);
  const statesRef = useRef(states);
  const indexRef = useRef(index);
  const onSelectRef = useRef(onSelectEdge);
  const onVehicleRef = useRef(onSelectVehicle);
  const onCampRef = useRef(onSelectCamp);
  const [zoomTick, setZoomTick] = useState(0);
  const selectedVehicleRef = useRef(selectedVehicleId);
  const selectedCampRef = useRef(selectedCampId);
  statesRef.current = states;
  indexRef.current = index;
  onSelectRef.current = onSelectEdge;
  onVehicleRef.current = onSelectVehicle;
  onCampRef.current = onSelectCamp;
  selectedVehicleRef.current = selectedVehicleId;
  selectedCampRef.current = selectedCampId;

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
    L.control.zoom({ position: "topright" }).addTo(map);
    map.on("click", () => {
      onSelectRef.current(null);
    });
    map.on("zoomend", () => {
      setZoomTick((tick) => tick + 1);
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
      casingLayerRef.current = null;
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
    if (casingLayerRef.current) {
      map.removeLayer(casingLayerRef.current);
      casingLayerRef.current = null;
    }
    edgeLayersRef.current.clear();
    if (index.roads.length === 0) {
      return;
    }

    const casing = L.geoJSON(collection, {
      style: (feature) => {
        const edge = parseEdge(feature?.properties?.edge);
        const road = edge ? indexRef.current.byKey.get(edgeKey(edge)) : undefined;
        const status = edge
          ? (statesRef.current.get(edgeKey(edge)) ?? "open")
          : "open";
        return roadCasing(status, road);
      },
      interactive: false,
    });
    casing.addTo(map);
    casingLayerRef.current = casing;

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
        color: "#0F1A2E",
        weight: 6,
        opacity: 1,
      });
      selectedPath.bringToFront();
    }

    const fitKey = snapshot?.run_id ?? "initial-roads";
    if (fittedKeyRef.current !== fitKey) {
      const focus = scenarioBounds(snapshot, indexRef.current);
      const bounds =
        focus && focus.isValid() ? focus : mapBounds(index.roads);
      if (bounds && bounds.isValid()) {
        map.fitBounds(bounds.pad(focus ? 0.22 : 0.06), { animate: false });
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
          ? { ...style, color: "#0F1A2E", weight: 6, opacity: 1 }
          : style,
      );
    }
    const selected = selectedKeyRef.current;
    if (selected) {
      edgeLayersRef.current.get(selected)?.bringToFront();
    }
  }, [statusSignature]);

  useEffect(() => {
    if (!focusEdge) {
      return;
    }
    const map = mapRef.current;
    const road = index.byKey.get(edgeKey(focusEdge));
    if (!map || !road) {
      return;
    }
    const points = road.coords.map(
      ([lon, lat]) => [lat, lon] as L.LatLngTuple,
    );
    if (points.length > 0) {
      map.flyToBounds(L.latLngBounds(points).pad(1.6), {
        animate: !prefersReducedMotion(),
        duration: 0.35,
        maxZoom: 15,
      });
    }
  }, [focusEdge, index]);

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
      path.setStyle({ ...style, color: "#0F1A2E", weight: 6, opacity: 1 });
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
    const map = mapRef.current;
    if (!group || !map) {
      return;
    }
    group.clearLayers();
    const currentIndex = indexRef.current;
    const zoom = map.getZoom();

    type PlacedVehicle = {
      vehicle: NonNullable<Snapshot>["vehicles"][number];
      point: [number, number];
      bearing: number;
    };
    const placed: PlacedVehicle[] = [];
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
      placed.push({ vehicle, point: position, bearing });
    }

    const clusteredGroups: Array<{
      point: [number, number];
      vehicles: PlacedVehicle[];
    }> = [];
    const selectedPlaced = placed.filter(
      (item) => item.vehicle.vehicle_id === selectedVehicleRef.current,
    );
    const clusterable = placed.filter(
      (item) => item.vehicle.vehicle_id !== selectedVehicleRef.current,
    );
    for (const item of selectedPlaced) {
      clusteredGroups.push({ point: item.point, vehicles: [item] });
    }
    if (zoom < CLUSTER_ZOOM && clusterable.length > 1) {
      const pending = [...clusterable];
      while (pending.length > 0) {
        const anchor = pending.shift()!;
        const anchorPoint = map.latLngToContainerPoint([
          anchor.point[1],
          anchor.point[0],
        ]);
        const bucket = [anchor];
        for (let index = pending.length - 1; index >= 0; index -= 1) {
          const candidate = pending[index]!;
          const point = map.latLngToContainerPoint([
            candidate.point[1],
            candidate.point[0],
          ]);
          if (anchorPoint.distanceTo(point) <= 64) {
            bucket.push(candidate);
            pending.splice(index, 1);
          }
        }
        clusteredGroups.push({
          point: bucket[0]!.point,
          vehicles: bucket,
        });
      }
    } else {
      for (const item of clusterable) {
        clusteredGroups.push({ point: item.point, vehicles: [item] });
      }
    }

    for (const cluster of clusteredGroups) {
      const isCluster = cluster.vehicles.length > 1;
      if (isCluster) {
        const counts = new Map<string, number>();
        for (const item of cluster.vehicles) {
          const key = item.vehicle.status ?? "unknown";
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        const tone = counts.has("broken")
          ? "error"
          : counts.has("held")
            ? "warn"
            : "navy";
        const label = `${cluster.vehicles.length} trucks`;
        const icon = L.divIcon({
          className: "map-marker-shell",
          html: `<div class="cluster-marker cluster-${tone}" title="${escapeHtml(label)}"><span>${cluster.vehicles.length}</span><small>trucks</small></div>`,
          iconSize: [48, 48],
          iconAnchor: [24, 24],
        });
        L.marker([cluster.point[1], cluster.point[0]], {
          icon,
          keyboard: false,
          title: label,
          alt: label,
        })
          .on("click", (event) => {
            L.DomEvent.stopPropagation(event);
            const bounds = L.latLngBounds(
              cluster.vehicles.map(
                (item) => [item.point[1], item.point[0]] as L.LatLngTuple,
              ),
            );
            map.flyToBounds(bounds.pad(1.4), {
              maxZoom: 14,
              animate: !prefersReducedMotion(),
            });
          })
          .addTo(group);
        continue;
      }

      const { vehicle, point, bearing } = cluster.vehicles[0]!;
      const cargo = formatItems(vehicle.cargo);
      const title = `${vehicle.vehicle_id} · ${vehicle.status ?? "unknown"}${cargo !== "—" ? ` · ${cargo}` : ""}`;
      const selected = vehicle.vehicle_id === selectedVehicleRef.current;
      const icon = L.divIcon({
        className: "map-marker-shell",
        html: `<div class="vehicle-marker vehicle-${escapeHtml(vehicle.status ?? "available")}${selected ? " is-selected" : ""}" title="${escapeHtml(title)}"><span class="vehicle-arrow" style="transform: rotate(${bearing.toFixed(0)}deg)">▲</span><span class="vehicle-id">${escapeHtml(vehicle.vehicle_id)}</span></div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      L.marker([point[1], point[0]], {
        icon,
        keyboard: false,
        interactive: true,
        title,
        alt: title,
      })
        .on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onVehicleRef.current(vehicle.vehicle_id);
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
      const selected = camp.camp_id === selectedCampRef.current;
      const icon = L.divIcon({
        className: "map-marker-shell",
        html: `<div class="camp-marker camp-priority-${camp.priority ?? 3}${selected ? " is-selected" : ""}" title="${escapeHtml(title)}"><span class="camp-glyph" aria-hidden="true">◆</span><span class="marker-id">${escapeHtml(camp.camp_id)}</span></div>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      });
      L.marker([position[1], position[0]], {
        icon,
        keyboard: false,
        title,
        alt: title,
      })
        .on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onCampRef.current(camp.camp_id);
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
        iconSize: [96, 30],
        iconAnchor: [14, 15],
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
  }, [
    snapshot?.vehicles,
    snapshot?.camps,
    snapshot?.suppliers,
    index,
    zoomTick,
    selectedVehicleId,
    selectedCampId,
  ]);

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
          ? "#EF4444"
          : hazard.severity === "danger"
            ? "#F5A623"
            : "#F5A623";
      const latLngRings: L.LatLngTuple[][] = rings.map((ring) =>
        ring.map(([lon, lat]) => [lat, lon] as L.LatLngTuple),
      );
      L.polygon(latLngRings, {
        color: colour,
        weight: 2,
        opacity: 0.9,
        fillColor: colour,
        fillOpacity: 0.1,
        dashArray: hazard.severity === "blocked" ? "6 5" : "2 6",
        interactive: false,
      })
        .bindTooltip(
          `Hazard · ${hazard.severity} · ${hazard.source}${hazard.simulated ? " · simulated" : ""}`,
          { className: "road-tooltip" },
        )
        .addTo(group);

      if (
        hazard.sim_time_ms !== null &&
        hazard.sim_time_ms !== undefined &&
        hazard.sim_time_ms === snapshot?.sim_time_ms
      ) {
        const flat = rings[0] ?? [];
        if (flat.length > 0) {
          const lat = flat.reduce((sum, point) => sum + point[1], 0) / flat.length;
          const lon = flat.reduce((sum, point) => sum + point[0], 0) / flat.length;
          L.marker([lat, lon], {
            interactive: false,
            icon: L.divIcon({
              className: "map-marker-shell",
              html: '<span class="hazard-pulse" aria-hidden="true"></span>',
              iconSize: [40, 40],
              iconAnchor: [20, 20],
            }),
          }).addTo(group);
        }
      }
    }
  }, [snapshot?.hazards, snapshot?.sim_time_ms]);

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

    for (const edge of uniqueEdges(activeRouteEdges).slice(0, 60)) {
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
      className={`map-canvas view-${view}`}
      ref={containerRef}
      role="region"
      aria-label="Surge AI road map. Arrow keys pan the map; use the road picker for keyboard selection."
    />
  );
}
