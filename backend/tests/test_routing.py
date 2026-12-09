from app.models.domain import EdgeRef
from app.tools.graph import GraphSnapshot, synthetic_graph


def test_shortest_route_uses_lowest_parallel_key() -> None:
    graph = synthetic_graph()
    result = graph.shortest_path(1, 3)
    assert result is not None
    edges, distance, eta, risk = result
    assert edges == ((1, 2, 0), (2, 3, 0))
    assert distance == 200
    assert eta == 20_000
    assert risk == 0


def test_blocked_key_is_never_returned() -> None:
    graph = synthetic_graph()
    graph.set_edge_state((2, 3, 0), "blocked")
    result = graph.shortest_path(1, 3)
    assert result is not None
    edges, _, eta, _ = result
    assert edges == ((1, 2, 0), (2, 3, 1))
    assert eta == 30_000


def test_no_implied_reverse_edge() -> None:
    graph = synthetic_graph()
    assert graph.shortest_path(3, 1) is None


def test_no_path_when_both_bridge_keys_block() -> None:
    graph = synthetic_graph()
    graph.set_edge_state((2, 3, 0), "blocked")
    graph.set_edge_state((2, 3, 1), "blocked")
    assert graph.shortest_path(1, 3) is None


def test_coordinate_and_path_cost_validation() -> None:
    graph = synthetic_graph()
    assert graph.node_position(2) == (78.4720, 17.3740)
    distance, eta, risk = graph.path_cost(((1, 2, 0), (2, 3, 0)))
    assert (distance, eta, risk) == (200, 20_000, 0)


def test_graph_revision_is_independent_of_edge_mutation() -> None:
    graph: GraphSnapshot = synthetic_graph()
    graph.set_edge_state((2, 3, 0), "blocked")
    assert graph.revision == 0
    assert not graph.passable((2, 3, 0))
    graph.set_edge_state((2, 3, 0), "open")
    assert graph.passable((2, 3, 0))


def test_exact_edge_key_survives_round_trip() -> None:
    graph = synthetic_graph()
    edge: EdgeRef = (2, 3, 1)
    assert graph.edges[edge].edge == edge
