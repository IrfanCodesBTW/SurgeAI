import json

from app.config import PROJECT_ROOT
from app.tools.validate_data import verify


def test_committed_data_bundle_is_self_consistent() -> None:
    result = verify()
    assert result["graph_nodes"] == 25847
    assert result["graph_edges"] == 47401
    assert result["supplier_count"] == 4
    assert result["camp_count"] == 5
    assert result["vehicle_count"] == 6
    assert result["weather_samples"] == 24
    assert result["graph_load_ms"] < 3000


def test_s2_manifest_preserves_exact_bridge_and_detour() -> None:
    manifest = json.loads((PROJECT_ROOT / "data/graph/manifest.json").read_text())
    s2 = manifest["s2"]
    assert len(s2["closure_edges"]) >= 1
    assert s2["baseline"]["travel_time_ms"] > 0
    assert s2["detour"]["travel_time_ms"] > s2["baseline"]["travel_time_ms"]
    closures = {tuple(edge) for edge in s2["closure_edges"]}
    assert closures.intersection(map(tuple, s2["baseline"]["edges"]))
    assert not closures.intersection(map(tuple, s2["detour"]["edges"]))
