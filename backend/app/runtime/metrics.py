"""Scorecard projections from committed run state."""

from __future__ import annotations

from collections import defaultdict

from app.models.domain import (
    ComparisonSide,
    MetricsComparison,
    MetricsCurrent,
    MetricsItem,
)
from app.models.enums import SKUS, UNITS, PriorityWeight
from app.runtime.state import WorldState
from app.sim.movement import remaining_eta_ms
from app.tools.graph import GraphSnapshot


def _weight(priority: int) -> int:
    return PriorityWeight.get(priority, 1)


def current_metrics(state: WorldState) -> MetricsCurrent:
    demand: dict[str, int] = defaultdict(int)
    delivered: dict[str, int] = defaultdict(int)
    weighted_need: dict[str, int] = defaultdict(int)
    weighted_delivered: dict[str, int] = defaultdict(int)
    for camp in state.camps.values():
        for sku, quantity in camp.demand.items():
            demand[sku] += int(quantity)
            weighted_need[sku] += int(quantity) * _weight(camp.priority)
        for sku, quantity in camp.delivered.items():
            delivered[sku] += int(quantity)
            weighted_delivered[sku] += int(quantity) * _weight(camp.priority)

    items: list[MetricsItem] = []
    for sku in SKUS:
        total = demand[sku]
        if total == 0:
            continue
        got = min(delivered[sku], total)
        fulfilment = 100.0 * got / total
        weighted = (
            100.0 * weighted_delivered[sku] / weighted_need[sku]
            if weighted_need[sku]
            else None
        )
        items.append(
            MetricsItem(
                item=sku,  # type: ignore[arg-type]
                unit=UNITS[sku],
                demand_quantity=total,
                delivered_quantity=got,
                unmet_quantity=max(0, total - got),
                fulfilment_pct=round(fulfilment, 6),
                weighted_fulfilment_pct=round(weighted, 6) if weighted is not None else None,
            )
        )

    etas = _active_etas(state)
    return MetricsCurrent(
        items=items,
        fulfilment_pct=_mean([item.fulfilment_pct for item in items])
        if items
        else None,
        weighted_fulfilment_pct=_mean([item.weighted_fulfilment_pct for item in items])
        if items
        else None,
        avg_eta_ms=round(sum(etas) / len(etas), 1) if etas else None,
        max_eta_ms=max(etas) if etas else None,
        held_order_count=sum(1 for order in state.orders.values() if order.status == "held"),
        replan_count=state.replan_count,
        hazard_reroute_count=state.hazard_reroute_count,
        last_replan_sim_ms=state.last_replan_sim_ms,
        max_replan_sim_ms=state.max_replan_sim_ms,
        last_replan_wall_ms=state.last_replan_wall_ms,
        max_replan_wall_ms=state.max_replan_wall_ms,
        orders_placed=sum(
            1
            for order in state.orders.values()
            if order.status in {"placed", "dispatched", "delivered", "held"}
        ),
        orders_approved=state.orders_approved,
        llm_attempts=state.llm_attempts,
        llm_valid_responses=state.llm_valid_responses,
        fallback_decisions=state.fallback_decisions,
    )


def _mean(values: list[float | None]) -> float | None:
    present = [value for value in values if value is not None]
    return sum(present) / len(present) if present else None


def _active_etas(state: WorldState) -> list[int]:
    etas: list[int] = []
    for order in state.orders.values():
        if order.status not in {"placed", "dispatched", "held"} or not order.vehicle_id:
            continue
        vehicle = state.vehicles.get(order.vehicle_id)
        if not vehicle or not vehicle.route_id:
            continue
        route = state.routes.get(vehicle.route_id)
        if not route:
            continue
        eta = remaining_eta_ms(state, route, vehicle)
        if eta is not None:
            etas.append(eta)
    return etas


def projection(
    state: WorldState, *, include_orders: set[str] | None = None
) -> tuple[dict[str, int], float | None, float | None, list[int]]:
    """Projected delivered quantity by SKU across currently feasible active orders."""

    covered: dict[str, int] = defaultdict(int)
    for camp in state.camps.values():
        for sku, quantity in camp.delivered.items():
            covered[sku] += int(quantity)

    for order in state.orders.values():
        if include_orders is not None and order.order_id not in include_orders:
            continue
        if order.status not in {"placed", "dispatched"}:
            continue
        if order.status == "placed" and order.total_paise > 5_000_000 and order.revision == 0:
            continue
        if not order.vehicle_id:
            continue
        vehicle = state.vehicles[order.vehicle_id]
        if not vehicle.route_id:
            continue
        route = state.routes.get(vehicle.route_id)
        if route is None or route.status != "active":
            continue
        for sku, quantity in order.items.items():
            covered[sku] += int(quantity)

    demand: dict[str, int] = defaultdict(int)
    weighted_need: dict[str, int] = defaultdict(int)
    weighted_cover: dict[str, int] = defaultdict(int)
    for camp in state.camps.values():
        for sku, quantity in camp.demand.items():
            demand[sku] += int(quantity)
            weighted_need[sku] += int(quantity) * _weight(camp.priority)
            weighted_cover[sku] += min(int(quantity), covered[sku]) * _weight(camp.priority)

    raw: list[float] = []
    weighted: list[float] = []
    for sku in SKUS:
        if demand[sku] == 0:
            continue
        raw.append(100.0 * min(covered[sku], demand[sku]) / demand[sku])
        if weighted_need[sku]:
            weighted.append(100.0 * min(weighted_cover[sku], weighted_need[sku]) / weighted_need[sku])
    return (
        dict(covered),
        sum(raw) / len(raw) if raw else None,
        sum(weighted) / len(weighted) if weighted else None,
        _active_etas(state),
    )


def comparison_side(
    state: WorldState,
    *,
    projected: bool,
    infeasible_orders: int,
    graph: GraphSnapshot,
) -> ComparisonSide:
    covered, fulfilment, weighted, etas = projection(state)
    objective: float | None = None
    if projected and fulfilment is not None:
        unmet = 1.0 - fulfilment / 100.0
        eta_seconds = sum(etas) / 1000
        risk_seconds = 0.0
        for order in state.orders.values():
            if order.status not in {"placed", "dispatched"} or not order.vehicle_id:
                continue
            vehicle = state.vehicles[order.vehicle_id]
            route = state.routes.get(vehicle.route_id or "")
            if not route or route.status != "active":
                continue
            for edge in route.edges:
                risk_seconds += (
                    graph.edges[edge].travel_time_ms
                    * graph.edges[edge].risk_bps
                    / 10_000_000
                )
        objective = round(unmet + 0.0001 * eta_seconds + 0.001 * risk_seconds, 6)
    return ComparisonSide(
        projected_fulfilment_pct=round(fulfilment, 6) if projected and fulfilment is not None else 0.0,
        projected_weighted_fulfilment_pct=(
            round(weighted, 6) if projected and weighted is not None else 0.0
        ),
        avg_eta_ms=round(sum(etas) / len(etas), 1) if projected and etas else None,
        max_eta_ms=max(etas) if projected and etas else None,
        objective=objective,
        infeasible_order_count=infeasible_orders,
    )


def make_comparison(
    state: WorldState,
    *,
    before: ComparisonSide,
    after: ComparisonSide,
    capture_sim_time_ms: int,
) -> MetricsComparison:
    delta = None
    if (
        before.projected_fulfilment_pct is not None
        and after.projected_fulfilment_pct is not None
    ):
        delta = round(after.projected_fulfilment_pct - before.projected_fulfilment_pct, 6)
    return MetricsComparison(
        capture_sim_time_ms=capture_sim_time_ms,
        deadline_sim_time_ms=max(45_000, capture_sim_time_ms + 35_000),
        before=before,
        after=after,
        fulfilment_delta_pp=delta,
    )
