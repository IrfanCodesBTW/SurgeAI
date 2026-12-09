"""Integer millisecond movement over exact keyed route edges."""

from __future__ import annotations

from dataclasses import dataclass

from app.models.domain import EdgeRef, Route, Vehicle
from app.runtime.state import WorldState
from app.tools.graph import GraphSnapshot


@dataclass
class MovementResult:
    moved: bool
    arrived: bool
    blocked_edge: EdgeRef | None = None


def remaining_eta_ms(state: WorldState, route: Route, vehicle: Vehicle) -> int | None:
    if route.status != "active" or not route.edges:
        return None
    progress = state.movement_progress.get(vehicle.vehicle_id, {"index": 0, "elapsed_ms": 0})
    index = int(progress.get("index", 0))
    elapsed = int(progress.get("elapsed_ms", 0))
    if index >= len(route.edges):
        return 0
    remaining = 0
    for offset, edge_ref in enumerate(route.edges[index:], start=index):
        travel = _travel(state, edge_ref)
        remaining += max(0, travel - elapsed) if offset == index else travel
    return remaining


def _travel(state: WorldState, edge_ref: EdgeRef) -> int:
    return _graph_for(state).edges[edge_ref].travel_time_ms


def _graph_for(state: WorldState) -> GraphSnapshot:
    # The graph registry is injected by the engine to avoid persisting geometry in every row.
    from app.runtime.registry import GRAPHS

    try:
        return GRAPHS[state.run.graph_id]
    except KeyError:
        graph = GraphSnapshot(graph_id=state.run.graph_id, nodes={}, edges={})
        for edge_ref in state.closed_edges:
            if edge_ref in graph.edges:
                graph.set_edge_state(edge_ref, "blocked")
        return graph


def advance_vehicle(
    state: WorldState, graph: GraphSnapshot, vehicle: Vehicle, delta_ms: int
) -> MovementResult:
    if vehicle.status != "en_route" or not vehicle.route_id:
        return MovementResult(moved=False, arrived=False)
    if state.depart_at.get(vehicle.vehicle_id, 0) > state.sim_time_ms:
        return MovementResult(moved=False, arrived=False)
    route = state.routes.get(vehicle.route_id)
    if route is None or route.status != "active":
        return MovementResult(moved=False, arrived=False)
    progress = state.movement_progress.setdefault(
        vehicle.vehicle_id, {"index": 0, "elapsed_ms": 0}
    )
    index = int(progress["index"])
    elapsed = int(progress["elapsed_ms"])
    original_position = (vehicle.node_id, vehicle.edge, vehicle.offset_mm)
    remaining_tick = delta_ms

    while remaining_tick > 0:
        if index >= len(route.edges):
            return MovementResult(
                moved=(vehicle.node_id, vehicle.edge, vehicle.offset_mm) != original_position,
                arrived=True,
            )
        edge_ref = route.edges[index]
        edge = graph.edges.get(edge_ref)
        if edge is None or not graph.passable(edge_ref):
            vehicle.status = "held"
            return MovementResult(
                moved=(vehicle.node_id, vehicle.edge, vehicle.offset_mm) != original_position,
                arrived=False,
                blocked_edge=edge_ref,
            )
        edge_remaining = edge.travel_time_ms - elapsed
        if remaining_tick < edge_remaining:
            elapsed += remaining_tick
            vehicle.node_id = None
            vehicle.edge = edge_ref
            vehicle.offset_mm = int(edge.length_m * 1000 * elapsed / edge.travel_time_ms)
            progress["index"] = index
            progress["elapsed_ms"] = elapsed
            return MovementResult(moved=True, arrived=False)
        remaining_tick -= max(0, edge_remaining)
        index += 1
        elapsed = 0
        vehicle.node_id = edge_ref[1]
        vehicle.edge = None
        vehicle.offset_mm = 0
        progress["index"] = index
        progress["elapsed_ms"] = 0
        if index >= len(route.edges):
            return MovementResult(moved=True, arrived=True)

    return MovementResult(
        moved=(vehicle.node_id, vehicle.edge, vehicle.offset_mm) != original_position,
        arrived=False,
    )
