"""Deterministic S1-S5 fixtures and their initial world states."""

from __future__ import annotations

from dataclasses import dataclass, field
from uuid import NAMESPACE_URL, uuid4, uuid5

from app.models.domain import (
    Assignment,
    Camp,
    Order,
    Plan,
    Reservation,
    Route,
    Run,
    Supplier,
    Vehicle,
)
from app.models.enums import Priority
from app.runtime.state import WorldState
from app.tools.graph import GraphSnapshot, synthetic_graph

DEFAULT_SEED = 73
MILESTONE_SIM_MS = 10_000
THRESHOLD_PAISE = 5_000_000


def stable_id(run_id: str, alias: str) -> str:
    return str(uuid5(NAMESPACE_URL, f"reliefswarm:{run_id}:{alias}"))


def _items(**values: int) -> dict[str, int]:
    return {key: int(value) for key, value in values.items()}


def _supplier(
    supplier_id: str, node: int, *, water: int = 0, kits: int = 0, food: int = 0, blankets: int = 0
) -> Supplier:
    return Supplier(
        supplier_id=supplier_id,
        name=f"Demo supply point {supplier_id[-1]}",
        node_id=node,
        stock=_items(
            drinking_water=water, medical_kits=kits, food_kits=food, blankets=blankets
        ),
        reserved={},
        unit_price_paise=_items(
            drinking_water=1000, food_kits=12000, medical_kits=100000, blankets=23000
        ),
    )


def _camp(
    camp_id: str, node: int, population: int, priority: Priority, demand: dict[str, int]
) -> Camp:
    return Camp(
        camp_id=camp_id,
        name=f"Demo relief camp {camp_id[-1]}",
        node_id=node,
        population=population,
        priority=priority,
        demand=demand,
        delivered={},
    )


def _vehicle(
    vehicle_id: str,
    node: int,
    *,
    water: int = 100,
    kits: int = 0,
    cargo: dict[str, int] | None = None,
) -> Vehicle:
    return Vehicle(
        vehicle_id=vehicle_id,
        name=f"Demo truck {vehicle_id[-1]}",
        depot_node_id=node,
        node_id=node,
        capacity=_items(drinking_water=water, medical_kits=kits, food_kits=20, blankets=20),
        cargo=cargo or {},
    )


def _base(state: WorldState) -> None:
    state.suppliers = {
        "S01": _supplier("S01", 1, water=100, food=10, blankets=6),
        "S02": _supplier("S02", 4, water=100, kits=60, food=20, blankets=8),
        "S03": _supplier("S03", 6, food=15, blankets=10),
        "S04": _supplier("S04", 7, blankets=5),
    }
    state.camps = {
        "C01": _camp("C01", 3, 120, 1, _items(drinking_water=100)),
        "C02": _camp("C02", 5, 100, 3, {}),
        "C03": _camp("C03", 8, 60, 2, {}),
        "C04": _camp("C04", 9, 40, 2, {}),
        "C05": _camp("C05", 10, 20, 3, {}),
    }
    state.vehicles = {
        "V01": _vehicle("V01", 1),
        "V02": _vehicle("V02", 4, kits=60),
        "V03": _vehicle("V03", 6),
        "V04": _vehicle("V04", 6),
        "V05": _vehicle("V05", 7),
        "V06": _vehicle("V06", 7),
    }


def _add_route(
    state: WorldState, alias: str, order: Order, vehicle: Vehicle, graph: GraphSnapshot, depart_at: int
) -> Route:
    camp = state.camps[order.camp_id]
    path = graph.shortest_path(vehicle.node_id or vehicle.depot_node_id, camp.node_id)
    if path is None:
        raise ValueError(f"fixture has no path for {order.order_id}")
    edges, distance, eta, risk = path
    route = Route(
        route_id=stable_id(state.run_id, alias),
        request_id=stable_id(state.run_id, f"request:{alias}"),
        vehicle_id=vehicle.vehicle_id,
        start_node=edges[0][0],
        end_node=edges[-1][1],
        edges=list(edges),
        distance_m=distance,
        eta_ms=eta,
        risk_ms=risk,
        graph_revision=state.graph_revision,
    )
    state.routes[route.route_id] = route
    state.aliases[alias] = route.route_id
    vehicle.route_id = route.route_id
    vehicle.order_id = order.order_id
    vehicle.status = "en_route" if order.status == "dispatched" else "reserved"
    state.depart_at[vehicle.vehicle_id] = depart_at
    return route


def _order(
    state: WorldState,
    alias: str,
    *,
    supplier_id: str,
    camp_id: str,
    vehicle_id: str | None,
    items: dict[str, int],
    status: str,
) -> Order:
    supplier = state.suppliers[supplier_id]
    total = sum(int(qty) * int(supplier.unit_price_paise[sku]) for sku, qty in items.items())
    order = Order(
        order_id=stable_id(state.run_id, alias),
        camp_id=camp_id,
        supplier_id=supplier_id,
        vehicle_id=vehicle_id,
        reservation_id=stable_id(state.run_id, f"reservation:{alias}"),
        items=items,
        total_paise=total,
        status=status,  # type: ignore[arg-type]
    )
    state.orders[order.order_id] = order
    state.aliases[alias] = order.order_id
    reservation = Reservation(
        reservation_id=order.reservation_id,
        order_id=order.order_id,
        supplier_id=supplier_id,
        items=items,
        status="consumed" if status == "dispatched" else "reserved",
    )
    state.reservations[reservation.reservation_id] = reservation
    if status != "dispatched":
        supplier.reserved = {
            sku: int(supplier.reserved.get(sku, 0)) + int(qty) for sku, qty in items.items()
        }
    if status == "dispatched":
        for sku, qty in items.items():
            supplier.stock[sku] = max(0, int(supplier.stock.get(sku, 0)) - int(qty))
    state.orders_created += 1
    return order


def _plan(state: WorldState, order: Order, vehicle: Vehicle, route: Route) -> None:
    plan_id = stable_id(state.run_id, "P01")
    plan = Plan(
        plan_id=plan_id,
        revision=1,
        graph_revision=state.graph_revision,
        assignments=[
            Assignment(
                order_id=order.order_id,
                vehicle_id=vehicle.vehicle_id,
                route_id=route.route_id,
            )
        ],
    )
    state.plans[plan_id] = plan
    state.aliases["P01"] = plan_id


def _run(run_id: str, scenario_id: str, mode: str, seed: int) -> Run:
    return Run(
        run_id=run_id,
        scenario_id=scenario_id,
        mode=mode,  # type: ignore[arg-type]
        seed=seed,
        graph_id="reliefswarm-synthetic-v1",
        sim_time_ms=0,
        speed=1,
        status="paused",
    )


def build_state(run_id: str, scenario_id: str, mode: str, seed: int = DEFAULT_SEED) -> WorldState:
    state = WorldState(run=_run(run_id, scenario_id, mode, seed))
    _base(state)
    graph = synthetic_graph()

    if scenario_id in {"S1", "S2", "S4"}:
        supplier = state.suppliers["S01"]
        vehicle = state.vehicles["V01"]
        if scenario_id == "S4":
            vehicle = state.vehicles["V01"]
        order = _order(
            state,
            "O01",
            supplier_id="S01",
            camp_id="C01",
            vehicle_id=vehicle.vehicle_id,
            items=_items(drinking_water=100),
            status="dispatched",
        )
        assert supplier
        vehicle.cargo = _items(drinking_water=100)
        route = _add_route(state, "R01", order, vehicle, graph, 0)
        _plan(state, order, vehicle, route)
        if scenario_id == "S4":
            for alias, node in (("V03", 2), ("V04", 2)):
                state.vehicles[alias].node_id = node
                state.vehicles[alias].depot_node_id = node
    elif scenario_id in {"S3", "S5"}:
        order = _order(
            state,
            "O01",
            supplier_id="S01",
            camp_id="C01",
            vehicle_id="V01",
            items=_items(drinking_water=100),
            status="placed",
        )
        vehicle = state.vehicles["V01"]
        route = _add_route(state, "R01", order, vehicle, graph, 10_000)
        _plan(state, order, vehicle, route)
        if scenario_id == "S5":
            state.suppliers["S02"].stock["drinking_water"] = 80
    else:
        raise ValueError(f"unknown scenario {scenario_id}")

    return state


@dataclass(frozen=True)
class ScenarioDefinition:
    scenario_id: str
    label: str
    description: str
    graph: GraphSnapshot = field(default_factory=synthetic_graph)
    milestones: tuple[int, ...] = ()
    scripts: tuple[tuple[int, str], ...] = ()


SCENARIOS: dict[str, ScenarioDefinition] = {
    "S1": ScenarioDefinition("S1", "S1 · Calm delivery", "Direct delivery to camp 1."),
    "S2": ScenarioDefinition(
        "S2",
        "S2 · Flood the bridge",
        "Close the keyed bridge edge and commit the open bypass.",
        milestones=(MILESTONE_SIM_MS,),
    ),
    "S3": ScenarioDefinition(
        "S3",
        "S3 · Supplier stock-out",
        "Cancel an unpicked order and resource from the alternate supplier.",
        scripts=((5_000, "s3_stockout"),),
    ),
    "S4": ScenarioDefinition(
        "S4",
        "S4 · Vehicle breakdown",
        "Transfer cargo once to the deterministic co-located replacement.",
        scripts=((MILESTONE_SIM_MS, "s4_breakdown"),),
    ),
    "S5": ScenarioDefinition(
        "S5",
        "S5 · Composite incident",
        "Apply closures and demand together and minimize unmet critical demand.",
        scripts=((5_000, "s5_composite"),),
    ),
}


def scenario_definition(scenario_id: str) -> ScenarioDefinition:
    try:
        return SCENARIOS[scenario_id.upper()]
    except KeyError as error:
        raise ValueError(f"unknown scenario {scenario_id}") from error


def new_run_id() -> str:
    return str(uuid4())
