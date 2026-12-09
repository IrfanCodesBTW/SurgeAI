"""Keyed directed graph snapshots and deterministic safe routing."""

from __future__ import annotations

import heapq
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

import networkx as nx  # type: ignore[import-untyped]

from app.models.domain import EdgeRef, Point
from app.models.enums import EdgeStatus


@dataclass(frozen=True)
class GraphEdge:
    edge: EdgeRef
    length_m: float
    travel_time_ms: int
    geometry: tuple[Point, Point]
    name: str = ""
    road_class: str = "unclassified"
    bridge: str = ""
    status: EdgeStatus = "open"
    risk_bps: int = 0


@dataclass
class GraphSnapshot:
    graph_id: str
    nodes: dict[int, Point]
    edges: dict[EdgeRef, GraphEdge]
    attribution: str = "© OpenStreetMap contributors"
    revision: int = 0
    _adjacency: dict[int, list[EdgeRef]] = field(default_factory=dict, init=False)

    def __post_init__(self) -> None:
        for edge in sorted(self.edges):
            self._adjacency.setdefault(edge[0], []).append(edge)

    def node_position(self, node_id: int) -> Point:
        try:
            return self.nodes[node_id]
        except KeyError as error:
            raise ValueError(f"unknown graph node {node_id}") from error

    def set_edge_state(
        self, edge: EdgeRef, status: EdgeStatus, *, risk_bps: int | None = None
    ) -> None:
        current = self.edges.get(edge)
        if current is None:
            raise ValueError(f"unknown directed edge {edge}")
        self.edges[edge] = GraphEdge(
            edge=current.edge,
            length_m=current.length_m,
            travel_time_ms=current.travel_time_ms,
            geometry=current.geometry,
            name=current.name,
            road_class=current.road_class,
            bridge=current.bridge,
            status=status,
            risk_bps=current.risk_bps if risk_bps is None else risk_bps,
        )

    def passable(self, edge: EdgeRef) -> bool:
        item = self.edges.get(edge)
        return item is not None and item.status in {"open", "caution"}

    def shortest_path(
        self, start: int, target: int, blocked: Iterable[EdgeRef] | None = None
    ) -> tuple[tuple[EdgeRef, ...], float, int, int] | None:
        denied = set(blocked or ())
        if start not in self.nodes or target not in self.nodes:
            return None

        queue: list[tuple[int, tuple[EdgeRef, ...], int]] = [(0, (), start)]
        best: dict[int, tuple[int, tuple[EdgeRef, ...]]] = {start: (0, ())}
        while queue:
            cost, path, node = heapq.heappop(queue)
            known = best.get(node)
            if known != (cost, path):
                continue
            if node == target:
                distance = sum(self.edges[edge].length_m for edge in path)
                eta = sum(self.edges[edge].travel_time_ms for edge in path)
                risk = sum(
                    self.edges[edge].travel_time_ms * self.edges[edge].risk_bps // 10_000
                    for edge in path
                )
                return path, round(distance, 3), eta, risk
            for edge_ref in sorted(self._adjacency.get(node, ())):
                if edge_ref in denied or not self.passable(edge_ref):
                    continue
                edge = self.edges[edge_ref]
                candidate_cost = (
                    cost
                    + edge.travel_time_ms
                    + edge.travel_time_ms * edge.risk_bps // 10_000
                )
                candidate_path = path + (edge_ref,)
                previous = best.get(edge_ref[1])
                if previous is None or (candidate_cost, candidate_path) < previous:
                    best[edge_ref[1]] = (candidate_cost, candidate_path)
                    heapq.heappush(queue, (candidate_cost, candidate_path, edge_ref[1]))
        return None

    def path_cost(self, edges: Iterable[EdgeRef]) -> tuple[float, int, int]:
        distance = 0.0
        eta_ms = 0
        risk_ms = 0
        for edge_ref in edges:
            edge = self.edges.get(edge_ref)
            if edge is None:
                raise ValueError(f"unknown directed edge {edge_ref}")
            if not self.passable(edge_ref):
                raise ValueError(f"route uses blocked edge {edge_ref}")
            distance += edge.length_m
            eta_ms += edge.travel_time_ms
            risk_ms += edge.travel_time_ms * edge.risk_bps // 10_000
        return round(distance, 3), eta_ms, risk_ms


def synthetic_graph() -> GraphSnapshot:
    """Small graph from docs/06_SCENARIOS.md with coordinates near the Musi corridor."""

    nodes = {
        1: (78.4680, 17.3760),
        2: (78.4720, 17.3740),
        3: (78.4760, 17.3720),
        4: (78.4650, 17.3720),
        5: (78.4780, 17.3700),
        6: (78.4820, 17.3680),
        7: (78.4840, 17.3680),
        8: (78.4800, 17.3760),
        9: (78.4740, 17.3780),
        10: (78.4820, 17.3740),
    }
    names = {
        (1, 2, 0): "Supply depot to junction",
        (4, 2, 0): "North supply point to junction",
        (2, 3, 0): "Relay bridge",
        (2, 3, 1): "Relay bypass",
        (4, 5, 0): "Junction to camp 2",
    }
    lengths = {
        (1, 2, 0): (100.0, 10_000),
        (4, 2, 0): (100.0, 10_000),
        (2, 3, 0): (100.0, 10_000),
        (2, 3, 1): (200.0, 20_000),
        (4, 5, 0): (150.0, 15_000),
    }
    edges = {
        edge: GraphEdge(
            edge=edge,
            length_m=length,
            travel_time_ms=travel,
            geometry=(nodes[edge[0]], nodes[edge[1]]),
            name=names[edge],
            road_class="primary",
            bridge="yes" if edge[:2] == (2, 3) else "",
        )
        for edge, (length, travel) in lengths.items()
    }
    return GraphSnapshot(
        graph_id="surgeai-synthetic-v1", nodes=nodes, edges=edges, attribution="Synthetic test graph"
    )


def graph_from_networkx(
    graph: nx.MultiDiGraph, *, graph_id: str, revision: int = 0
) -> GraphSnapshot:
    nodes = {int(node): (float(data["x"]), float(data["y"])) for node, data in graph.nodes(data=True)}
    edges: dict[EdgeRef, GraphEdge] = {}
    for u, v, key, data in graph.edges(keys=True, data=True):
        edge = (int(u), int(v), int(key))
        edges[edge] = GraphEdge(
            edge=edge,
            length_m=float(data.get("length_m", 0)),
            travel_time_ms=int(data.get("travel_time_ms", 1)),
            geometry=(nodes[int(u)], nodes[int(v)]),
            name=str(data.get("name", "")),
            road_class=str(data.get("highway", "unclassified")),
            bridge=str(data.get("bridge", "")),
        )
    return GraphSnapshot(graph_id=graph_id, nodes=nodes, edges=edges, revision=revision)


def load_graphml(path: Path, *, graph_id: str) -> GraphSnapshot:
    graph = nx.read_graphml(path, node_type=int, edge_key_type=int, force_multigraph=True)
    return graph_from_networkx(graph, graph_id=graph_id)
