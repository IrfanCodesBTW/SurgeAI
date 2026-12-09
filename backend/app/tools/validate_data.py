"""Validate the committed offline input bundle without network calls."""

import json
from hashlib import sha256
from time import perf_counter

import networkx as nx  # type: ignore[import-untyped]

from app.config import PROJECT_ROOT
from app.models.seed import CampSeed, SeedFile, SupplierSeed, VehicleSeed, WeatherFile

DATA = PROJECT_ROOT / "data"


def verify() -> dict[str, object]:
    seed_manifest = json.loads((DATA / "seed/manifest.json").read_text())
    for filename, expected in seed_manifest["input_sha256"].items():
        if sha256((DATA / filename).read_bytes()).hexdigest() != expected:
            raise ValueError(f"Input hash does not match manifest: {filename}")

    graph_dir = DATA / "graph"
    manifest = json.loads((graph_dir / "manifest.json").read_text())
    graph_path = graph_dir / manifest["graph"]["file"]
    roads_path = graph_dir / manifest["geometry"]["file"]
    if sha256(graph_path.read_bytes()).hexdigest() != manifest["graph_sha256"]:
        raise ValueError("GraphML hash does not match its manifest")
    if sha256(roads_path.read_bytes()).hexdigest() != manifest["geometry"]["sha256"]:
        raise ValueError("Offline map hash does not match its manifest")

    started = perf_counter()
    graph = nx.read_graphml(graph_path, node_type=int, edge_key_type=int, force_multigraph=True)
    load_ms = round((perf_counter() - started) * 1000)
    if load_ms >= 3000:
        raise ValueError(f"Cold GraphML read exceeded 3 seconds: {load_ms} ms")
    if graph.number_of_nodes() != manifest["graph"]["nodes"]:
        raise ValueError("Graph node count does not match its manifest")
    if graph.number_of_edges() != manifest["graph"]["directed_edges"]:
        raise ValueError("Graph edge count does not match its manifest")
    features = json.loads(roads_path.read_bytes())["features"]
    road_keys = {
        tuple(feature["properties"]["edge"])
        for feature in features
    }
    if len(features) != len(road_keys) or road_keys != set(graph.edges(keys=True)):
        raise ValueError("Offline road layer keys do not match the graph")

    s2 = manifest["s2"]
    closed = {tuple(edge) for edge in s2["closure_edges"]}
    baseline = [tuple(edge) for edge in s2["baseline"]["edges"]]
    detour = [tuple(edge) for edge in s2["detour"]["edges"]]
    if not closed or not closed.intersection(baseline) or closed.intersection(detour):
        raise ValueError("S2 route fixtures do not demonstrate avoidance of the closure")
    for name, path in (("baseline", baseline), ("detour", detour)):
        if not path or path[0][0] != s2["approach_node_id"] or path[-1][1] != s2["camp_node_id"]:
            raise ValueError("S2 route does not connect the approach to the camp")
        if any(not graph.has_edge(*edge) for edge in path):
            raise ValueError("S2 route references an unknown directed edge")
        if any(current[1] != following[0] for current, following in zip(path, path[1:])):
            raise ValueError("S2 route is disconnected")
        travel_ms = sum(graph.edges[edge]["travel_time_ms"] for edge in path)
        if travel_ms != s2[name]["travel_time_ms"]:
            raise ValueError("S2 route time does not match the committed road edges")

    suppliers = SeedFile[SupplierSeed].model_validate_json((DATA / "seed/suppliers.json").read_text())
    camps = SeedFile[CampSeed].model_validate_json((DATA / "seed/camps.json").read_text())
    vehicles = SeedFile[VehicleSeed].model_validate_json((DATA / "seed/vehicles.json").read_text())
    if not (4 <= len(suppliers.items) <= 6 and 5 <= len(camps.items) <= 8
            and 6 <= len(vehicles.items) <= 10):
        raise ValueError("Seed counts fall outside the demo scope")
    for collection in (suppliers, camps, vehicles):
        if collection.graph_id != manifest["graph_id"]:
            raise ValueError("Seed graph_id does not match the offline graph")
    ids = (
        [item.supplier_id for item in suppliers.items]
        + [item.camp_id for item in camps.items]
        + [item.vehicle_id for item in vehicles.items]
    )
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate seed entity ID")
    seed_nodes = (
        [item.node_id for item in suppliers.items]
        + [item.node_id for item in camps.items]
        + [item.depot_node_id for item in vehicles.items]
    )
    if any(not graph.has_node(node) for node in seed_nodes):
        raise ValueError("Seed references an unknown graph node")
    weather = WeatherFile.model_validate_json((DATA / "weather/musi_hourly.json").read_bytes())
    return {
        "graph_load_ms": load_ms,
        "graph_nodes": graph.number_of_nodes(),
        "graph_edges": graph.number_of_edges(),
        "supplier_count": len(suppliers.items),
        "camp_count": len(camps.items),
        "vehicle_count": len(vehicles.items),
        "weather_samples": len(weather.samples),
    }


if __name__ == "__main__":
    print(json.dumps(verify(), indent=2))
