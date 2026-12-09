import pytest

from app.models.commands import (
    DemandCommand,
    FloodRoadCommand,
    RunCommand,
    ScenarioStartCommand,
)
from app.runtime.engine import Engine
from app.runtime.errors import ApiError
from app.runtime.metrics import current_metrics


def _start(engine: Engine, scenario: str) -> str:
    result = engine.start(scenario, ScenarioStartCommand(mode="offline_sim", seed=73))
    run_id = result.receipt.run_id
    engine.play(RunCommand(run_id=run_id))
    return run_id


def _advance(engine: Engine, run_id: str, ticks: int) -> None:
    for _ in range(ticks):
        engine.advance(run_id)


def test_s1_direct_delivery(engine: Engine) -> None:
    run_id = _start(engine, "S1")
    _advance(engine, run_id, 20)
    state = engine.get_state(run_id)
    assert state is not None
    route = state.routes[state.aliases["R01"]]
    assert route.edges == [(1, 2, 0), (2, 3, 0)]
    assert state.camps["C01"].delivered["drinking_water"] == 100
    metrics = current_metrics(state)
    assert metrics.fulfilment_pct == 100.0
    assert metrics.replan_count == 0
    assert metrics.hazard_reroute_count == 0
    assert metrics.orders_placed == 1
    assert metrics.orders_approved == 0


def test_s2_flood_uses_key_one_and_delivers(engine: Engine) -> None:
    run_id = _start(engine, "S2")
    _advance(engine, run_id, 10)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.status == "paused"
    assert state.vehicles["V01"].node_id == 2
    engine.flood(FloodRoadCommand(run_id=run_id, edge=(2, 3, 0)))
    state = engine.get_state(run_id)
    assert state is not None
    vehicle = state.vehicles["V01"]
    route = state.routes[vehicle.route_id or ""]
    assert route.edges == [(2, 3, 1)]
    assert state.comparison is not None
    assert state.comparison.before.projected_fulfilment_pct == 0.0
    assert state.comparison.after.projected_fulfilment_pct == 100.0
    assert state.comparison.before.avg_eta_ms is None
    assert state.comparison.after.avg_eta_ms == 20_000
    assert state.comparison.after.objective == 0.002
    engine.play(RunCommand(run_id=run_id))
    _advance(engine, run_id, 20)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.camps["C01"].delivered["drinking_water"] == 100
    assert state.sim_time_ms == 30_000
    metrics = current_metrics(state)
    assert metrics.replan_count == 1
    assert metrics.hazard_reroute_count == 1


def test_s2_both_edges_blocked_holds_cargo(engine: Engine) -> None:
    run_id = _start(engine, "S2")
    _advance(engine, run_id, 10)
    engine.flood(
        FloodRoadCommand(run_id=run_id, edge=(2, 3, 0), edges=[(2, 3, 1)])
    )
    state = engine.get_state(run_id)
    assert state is not None
    order = next(iter(state.orders.values()))
    assert order.status == "held"
    assert state.vehicles["V01"].status == "held"
    assert state.vehicles["V01"].cargo["drinking_water"] == 100
    assert state.vehicles["V01"].route_id is None


def test_s3_stockout_resources_from_second_supplier(engine: Engine) -> None:
    run_id = _start(engine, "S3")
    _advance(engine, run_id, 25)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.camps["C01"].delivered["drinking_water"] == 100
    assert state.suppliers["S01"].stock["drinking_water"] == 0
    assert state.suppliers["S01"].reserved.get("drinking_water", 0) == 0
    orders = state.orders.values()
    assert sum(1 for order in orders if order.supplier_id == "S01") == 1
    assert sum(1 for order in orders if order.supplier_id == "S02") == 1
    metrics = current_metrics(state)
    assert metrics.fulfilment_pct == 100.0
    assert metrics.replan_count == 1
    assert metrics.hazard_reroute_count == 0


def test_s4_breakdown_transfers_to_v03_once(engine: Engine) -> None:
    run_id = _start(engine, "S4")
    _advance(engine, run_id, 20)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.camps["C01"].delivered["drinking_water"] == 100
    assert state.vehicles["V01"].status == "broken"
    assert state.vehicles["V01"].cargo.get("drinking_water", 0) == 0
    assert state.vehicles["V03"].status == "available"
    assert state.vehicles["V04"].status == "available"
    assert state.vehicles["V03"].cargo.get("drinking_water", 0) == 0
    metrics = current_metrics(state)
    assert metrics.replan_count == 1
    assert metrics.hazard_reroute_count == 0


def test_s5_composite_batch_keeps_unmet_critical_demand(engine: Engine) -> None:
    run_id = _start(engine, "S5")
    _advance(engine, run_id, 20)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.camps["C01"].delivered.get("drinking_water", 0) == 0
    assert state.camps["C02"].delivered["drinking_water"] == 80
    metrics = current_metrics(state)
    item = next(item for item in metrics.items if item.item == "drinking_water")
    assert item.demand_quantity == 200
    assert item.delivered_quantity == 80
    assert item.unmet_quantity == 120
    assert item.fulfilment_pct == 40.0
    assert item.weighted_fulfilment_pct == 20.0
    assert metrics.replan_count == 1
    assert metrics.hazard_reroute_count == 0


def test_s2_medical_order_requires_approval_and_dispatches_once(engine: Engine) -> None:
    run_id = _start(engine, "S2")
    _advance(engine, run_id, 10)
    engine.flood(FloodRoadCommand(run_id=run_id, edge=(2, 3, 0)))
    engine.play(RunCommand(run_id=run_id))
    _advance(engine, run_id, 20)
    engine.new_demand(
        DemandCommand(run_id=run_id, camp_id="C02", sku="medical_kits", quantity=60)
    )
    state = engine.get_state(run_id)
    assert state is not None
    pending = [order for order in state.orders.values() if order.status == "pending_approval"]
    assert len(pending) == 1
    order = pending[0]
    assert order.total_paise == 6_000_000
    assert state.vehicles[order.vehicle_id or ""].status == "reserved"
    before = state.sim_time_ms
    _advance(engine, run_id, 5)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.sim_time_ms == before + 5_000
    assert state.orders[order.order_id].status == "pending_approval"

    engine.approve_order(run_id, order.order_id)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.orders[order.order_id].status == "placed"
    assert state.orders_approved == 1
    _advance(engine, run_id, 15)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.orders[order.order_id].status == "delivered"
    assert state.camps["C02"].delivered["medical_kits"] == 60
    with pytest.raises(ApiError, match="not pending"):
        engine.approve_order(run_id, order.order_id)


def test_rejected_high_value_order_releases_unpicked_stock(engine: Engine) -> None:
    run_id = _start(engine, "S2")
    _advance(engine, run_id, 10)
    engine.flood(FloodRoadCommand(run_id=run_id, edge=(2, 3, 0)))
    engine.play(RunCommand(run_id=run_id))
    _advance(engine, run_id, 20)
    engine.new_demand(
        DemandCommand(run_id=run_id, camp_id="C02", sku="medical_kits", quantity=60)
    )
    state = engine.get_state(run_id)
    assert state is not None
    pending = [order for order in state.orders.values() if order.status == "pending_approval"]
    order = pending[0]
    engine.reject_order(run_id, order.order_id)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.orders[order.order_id].status == "rejected"
    assert state.suppliers["S02"].reserved["medical_kits"] == 0
    assert state.vehicles["V02"].status == "available"
    with pytest.raises(ApiError, match="not pending"):
        engine.reject_order(run_id, order.order_id)


def test_seed_zero_is_preserved(engine: Engine) -> None:
    result = engine.start("S1", ScenarioStartCommand(mode="offline_sim", seed=0))
    assert result.state.run.seed == 0


def test_offline_mode_and_missing_live_credentials(engine: Engine) -> None:
    assert engine.available_modes() == ["offline_sim", "replay"]
