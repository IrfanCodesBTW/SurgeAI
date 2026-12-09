"""Process-wide graph registry loaded from pinned offline inputs."""

from __future__ import annotations

from app.tools.graph import GraphSnapshot, synthetic_graph

GRAPHS: dict[str, GraphSnapshot] = {}


def register_default_graphs() -> None:
    graph = synthetic_graph()
    GRAPHS.setdefault(graph.graph_id, graph)
