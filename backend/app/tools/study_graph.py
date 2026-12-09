"""Build and verify the offline Musi road graph from an Overpass JSON snapshot."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import pairwise
from pathlib import Path
from typing import Any

import networkx as nx

BBOX = (78.42, 17.33, 78.52, 17.42)
DETAIL_BBOX = (78.454, 17.352, 78.497, 17.388)
LOCAL_CLASSES = {"residential", "living_street", "unclassified"}
GRAPH_ID = "hyderabad-musi-v1"
GRAPH_FILE = "hyderabad-musi.graphml"
GEOMETRY_FILE = "roads.geojson"
ATTRIBUTION = "© OpenStreetMap contributors"
LICENSE_URL = "https://opendatacommons.org/licenses/odbl/1-0/"
SPEED_KPH = {
    "motorway": 50, "trunk": 40, "primary": 35, "secondary": 30,
    "tertiary": 25, "residential": 20, "unclassified": 20,
    "living_street": 10, "motorway_link": 35, "trunk_link": 30,
    "primary_link": 25, "secondary_link": 25, "tertiary_link": 20,
}
BLOCKED_ACCESS = {"no", "private", "customers", "destination", "delivery"}
Edge = tuple[int, int, int]
Point = tuple[float, float]


@dataclass(frozen=True)
class Route:
    edges: tuple[Edge, ...]
    distance_m: float
    travel_time_ms: int


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path: Path, value: object) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n")


def inside_bbox(point: Point, bbox: tuple[float, float, float, float] = BBOX) -> bool:
    west, south, east, north = bbox
    return west <= point[0] <= east and south <= point[1] <= north


def distance_m(start: Point, end: Point) -> float:
    lon_a, lat_a, lon_b, lat_b = map(math.radians, (*start, *end))
    haversine = (
        math.sin((lat_b - lat_a) / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin((lon_b - lon_a) / 2) ** 2
    )
    return 12_742_000 * math.asin(min(1.0, math.sqrt(haversine)))


def directions(tags: dict[str, str]) -> tuple[bool, bool]:
    direction = tags.get("oneway:motor_vehicle", tags.get("oneway", ""))
    if direction in {"yes", "true", "1"}:
        return True, False
    if direction == "-1":
        return False, True
    if direction in {"no", "false", "0"}:
        return True, True
    if direction in {"reversible", "alternating"}:
        return False, False
    forward_only = tags.get("junction") in {"roundabout", "circular"}
    forward_only |= tags["highway"] in {"motorway", "motorway_link"}
    return True, not forward_only


def add_way(graph: nx.MultiDiGraph, way: dict[str, Any], points: dict[int, Point]) -> None:
    tags = way.get("tags", {})
    highway = tags.get("highway")
    if highway not in SPEED_KPH or tags.get("area") == "yes":
        return
    access = next(
        (tags[key] for key in ("motorcar", "motor_vehicle", "vehicle", "access") if key in tags),
        "",
    )
    if access in BLOCKED_ACCESS:
        return
    forward, backward = directions(tags)
    for u, v in pairwise(way["nodes"]):
        if not (forward or backward) or u == v or u not in points or v not in points:
            continue
        point_u, point_v = points[u], points[v]
        if highway in LOCAL_CLASSES and not (
            inside_bbox(point_u, DETAIL_BBOX) or inside_bbox(point_v, DETAIL_BBOX)
        ):
            continue
        length = distance_m(point_u, point_v)
        if not length:
            continue
        graph.add_node(u, x=point_u[0], y=point_u[1])
        graph.add_node(v, x=point_v[0], y=point_v[1])
        properties = {
            "osmid": way["id"],
            "name": tags.get("name:en", tags.get("name", "")),
            "highway": highway,
            "bridge": tags.get("bridge", ""),
            "oneway": not (forward and backward),
            "access": access,
            "length": round(length, 3),
            "length_m": round(length, 3),
            "travel_time_ms": max(1, round(length * 3600 / SPEED_KPH[highway])),
        }
        if forward:
            graph.add_edge(u, v, **properties)
        if backward:
            graph.add_edge(v, u, **properties)


def load_snapshot(path: Path) -> tuple[nx.MultiDiGraph, str]:
    document = json.loads(path.read_text())
    if document.get("remark"):
        raise ValueError(f"Overpass returned an incomplete snapshot: {document['remark']}")
    osm_timestamp = document["osm3s"]["timestamp_osm_base"]
    points: dict[int, Point] = {}
    ways = []
    for element in document["elements"]:
        if element["type"] == "node":
            point = (element["lon"], element["lat"])
            if inside_bbox(point):
                points[element["id"]] = point
        if element["type"] == "way":
            ways.append(element)
    graph = nx.MultiDiGraph(crs="EPSG:4326", graph_id=GRAPH_ID, simplified=False)
    for way in sorted(ways, key=lambda item: item["id"]):
        add_way(graph, way, points)
    component = max(nx.strongly_connected_components(graph), key=len)
    return graph.subgraph(component).copy(), osm_timestamp


def shortest_route(
    graph: nx.MultiDiGraph, start: int, end: int, blocked: set[Edge] | None = None,
) -> Route:
    blocked = blocked or set()
    permitted = nx.subgraph_view(graph, filter_edge=lambda u, v, key: (u, v, key) not in blocked)
    nodes = nx.shortest_path(permitted, start, end, weight="travel_time_ms")
    edges = tuple(
        (u, v, min(permitted[u][v], key=lambda key: (permitted[u][v][key]["travel_time_ms"], key)))
        for u, v in pairwise(nodes)
    )
    return Route(
        edges,
        round(sum(graph.edges[edge]["length_m"] for edge in edges), 3),
        sum(graph.edges[edge]["travel_time_ms"] for edge in edges),
    )


def coordinates(graph: nx.MultiDiGraph, node: int) -> Point:
    return graph.nodes[node]["x"], graph.nodes[node]["y"]


def closest_nodes(graph: nx.MultiDiGraph, targets: tuple[Point, ...]) -> list[int]:
    return [min(graph, key=lambda n: (distance_m(point, coordinates(graph, n)), n)) for point in targets]


def write_geometry(graph: nx.MultiDiGraph, path: Path) -> None:
    features = []
    for u, v, key, edge in sorted(graph.edges(keys=True, data=True)):
        features.append({
            "type": "Feature",
            "geometry": {"type": "LineString", "coordinates": [coordinates(graph, u), coordinates(graph, v)]},
            "properties": {
                "edge": [u, v, key], "name": edge["name"], "road_class": edge["highway"],
                "osm_way_id": edge["osmid"], "bridge": edge["bridge"],
            },
        })
    write_json(path, {
        "type": "FeatureCollection", "attribution": ATTRIBUTION, "license_url": LICENSE_URL,
        "features": features,
    })


def benchmark_load(path: Path) -> list[float]:
    command = (
        "from time import perf_counter; started=perf_counter(); "
        "import networkx as nx, sys; "
        "nx.read_graphml(sys.argv[1], node_type=int, edge_key_type=int, force_multigraph=True); "
        "print(round((perf_counter()-started)*1000, 1))"
    )
    return [float(subprocess.check_output([sys.executable, "-c", command, str(path)])) for _ in range(3)]


def binding(
    graph: nx.MultiDiGraph, bridge_way_ids: list[int], approach: int, supplier: int, camp: int,
) -> dict[str, object]:
    matches = {
        (u, v, key)
        for u, v, key, data in graph.edges(keys=True, data=True)
        if data["osmid"] in bridge_way_ids and data["bridge"] not in {"", "no"}
    }
    if not matches:
        raise ValueError("Bridge way selection did not resolve to mapped bridge-tagged edges")
    feeder = shortest_route(graph, supplier, approach)
    baseline = shortest_route(graph, approach, camp)
    detour = shortest_route(graph, approach, camp, matches)
    dispatch = shortest_route(graph, supplier, camp)
    if not (
        feeder.edges and baseline.edges and detour.edges
        and matches.intersection(baseline.edges) and not matches.intersection(feeder.edges)
        and dispatch.edges == feeder.edges + baseline.edges
    ):
        raise ValueError("The selected scenario must approach and use the closed bridge before rerouting")
    if detour.travel_time_ms <= baseline.travel_time_ms:
        raise ValueError("Expected a slower alternate route for the bridge fixture")
    return {
        "supplier_node_id": supplier,
        "approach_node_id": approach,
        "camp_node_id": camp,
        "closure_edges": sorted(matches),
        "bridge_osm_way_ids": bridge_way_ids,
        "approach": {"edges": feeder.edges, "distance_m": feeder.distance_m, "travel_time_ms": feeder.travel_time_ms},
        "baseline": {"edges": baseline.edges, "distance_m": baseline.distance_m, "travel_time_ms": baseline.travel_time_ms},
        "detour": {"edges": detour.edges, "distance_m": detour.distance_m, "travel_time_ms": detour.travel_time_ms},
        "caveat": (
            "Mapped road directions only. Profile speeds are assumed, and turn, clearance, "
            "flood and traffic conditions are not verified."
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="Local Overpass JSON snapshot")
    parser.add_argument("--output", type=Path, default=Path("data/graph"))
    parser.add_argument("--source-url", required=True)
    parser.add_argument("--bridge-way", required=True, type=int, action="append")
    parser.add_argument("--approach-node", required=True, type=int)
    parser.add_argument("--supplier-node", required=True, type=int)
    parser.add_argument("--camp-node", required=True, type=int)
    args = parser.parse_args()
    graph, osm_timestamp = load_snapshot(args.snapshot)
    s2 = binding(graph, args.bridge_way, args.approach_node, args.supplier_node, args.camp_node)
    args.output.mkdir(parents=True, exist_ok=True)
    graph_path, geometry_path = args.output / GRAPH_FILE, args.output / GEOMETRY_FILE
    nx.write_graphml(graph, graph_path)
    write_geometry(graph, geometry_path)
    timings = benchmark_load(graph_path)
    supplier_nodes = closest_nodes(graph, ((78.467, 17.376), (78.480, 17.365), (78.490, 17.371)))
    camp_nodes = closest_nodes(
        graph, ((78.480, 17.372), (78.470, 17.365), (78.489, 17.367), (78.491, 17.377)),
    )
    write_json(args.output / "manifest.json", {
        "schema_version": 1, "graph_id": GRAPH_ID, "bbox": BBOX, "graph_sha256": sha256(graph_path),
        "detail_bbox": DETAIL_BBOX, "peripheral_road_filter": "arterial and connector roads only",
        "source": {
            "url": args.source_url, "osm_timestamp": osm_timestamp,
            "extracted_at": datetime.now(UTC).isoformat(), "attribution": ATTRIBUTION,
            "license_url": LICENSE_URL, "snapshot_sha256": sha256(args.snapshot),
        },
        "graph": {
            "file": GRAPH_FILE, "nodes": graph.number_of_nodes(), "directed_edges": graph.number_of_edges(),
            "cold_load_ms": timings, "loader": "networkx.read_graphml",
        },
        "geometry": {"file": GEOMETRY_FILE, "sha256": sha256(geometry_path), "features": graph.number_of_edges()},
        "s2": s2,
        "seed_nodes": {
            "supplier": [args.supplier_node, *supplier_nodes],
            "camp": [args.camp_node, *camp_nodes],
            "vehicle": [args.supplier_node, *supplier_nodes, args.approach_node, args.camp_node],
        },
    })
    print(f"{graph.number_of_nodes()} nodes, {graph.number_of_edges()} directed edges; cold load ms {timings}")


if __name__ == "__main__":
    main()
