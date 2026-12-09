"""Deterministic run engine and durable event-producing commands."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from time import monotonic
from typing import Any, Iterable
from uuid import uuid4

from app.agents.roles import AgentSet, RoleAgent, build_agents
from app.config import PROJECT_ROOT, Settings
from app.db.store import Store
from app.llm.adapter import Narrator
from app.models.commands import (
    BreakdownCommand,
    DemandCommand,
    FloodRoadCommand,
    RepairCommand,
    RoadCommand,
    RunCommand,
    ScenarioStartCommand,
    SpeedCommand,
    StockoutCommand,
)
from app.models.domain import (
    Assignment,
    CommandReceipt,
    EdgeRef,
    Hazard,
    Order,
    Plan,
    Quote,
    Reservation,
    Route,
    Vehicle,
    WeatherObservation,
)
from app.models.seed import WeatherFile
from app.runtime.errors import ApiError
from app.runtime.metrics import (
    comparison_side,
    current_metrics,
    make_comparison,
)
from app.runtime.registry import GRAPHS, register_default_graphs
from app.runtime.state import WorldState
from app.sim.movement import advance_vehicle
from app.sim.scenarios import (
    DEFAULT_SEED,
    build_bound_s2_state,
    build_state,
    new_run_id,
    scenario_definition,
    stable_id,
)
from app.tools.graph import GraphSnapshot, load_graphml


@dataclass
class ActionResult:
    receipt: CommandReceipt
    state: WorldState


class Engine:
    def __init__(self, settings: Settings, store: Store) -> None:
        self.settings = settings
        self.store = store
        self.narrator = Narrator(settings)
        self.agents: AgentSet = build_agents(self.narrator)
        register_default_graphs()
        self.bound_closure_edges: set[EdgeRef] = set()
        self._graph_cache: dict[
            tuple[str, int, tuple[EdgeRef, ...], str | None], GraphSnapshot
        ] = {}
        self._replay_cache: dict[str, dict[str, Any]] = {}
        if settings.bound_graph:
            graph_path = PROJECT_ROOT / "data/graph/hyderabad-musi.graphml"
            GRAPHS["hyderabad-musi-v1"] = load_graphml(
                graph_path, graph_id="hyderabad-musi-v1"
            )
            manifest = json.loads((PROJECT_ROOT / "data/graph/manifest.json").read_text())
            self.bound_closure_edges = {
                tuple(edge) for edge in manifest["s2"]["closure_edges"]
            }
        self._load_weather()

    def _load_weather(self) -> None:
        self._weather_file = WeatherFile.model_validate_json(
            (PROJECT_ROOT / "data/weather/musi_hourly.json").read_text()
        )

    def _observation(self, sim_time_ms: int) -> WeatherObservation:
        interval = self.settings.weather_sample_interval_ms
        index = min(len(self._weather_file.samples) - 1, sim_time_ms // interval)
        sample = self._weather_file.samples[index]
        return WeatherObservation(
            sample_id=str(sample.sample_id),
            observed_at=sample.observed_at.isoformat(),
            valid_at=sample.valid_at.isoformat(),
            position=sample.position,
            precipitation_mm=sample.precipitation_mm,
            precipitation_probability_pct=sample.precipitation_probability_pct,
            wind_kph=sample.wind_kph,
            source="cached",
            age_ms=max(0, sim_time_ms),
        )

    def _graph(self, state: WorldState) -> GraphSnapshot:
        weather_key = state.weather.sample_id if state.weather else None
        key = (
            state.run.graph_id,
            state.graph_revision,
            tuple(sorted(state.closed_edges)),
            weather_key,
        )
        cached = self._graph_cache.get(key)
        if cached is not None:
            return cached
        base = GRAPHS[state.run.graph_id]
        graph = GraphSnapshot(
            graph_id=base.graph_id,
            nodes=base.nodes,
            edges=dict(base.edges),
            attribution=base.attribution,
            revision=state.graph_revision,
        )
        for edge in state.closed_edges:
            graph.set_edge_state(edge, "blocked")
        observation = state.weather
        if (
            observation is not None
            and observation.precipitation_mm >= self.settings.weather_risk_precip_mm
        ):
            for graph_edge in graph.edges.values():
                if graph_edge.bridge and graph_edge.status != "blocked":
                    graph.set_edge_state(
                        graph_edge.edge,
                        graph_edge.status,
                        risk_bps=self.settings.weather_risk_bps,
                    )
        self._graph_cache = {key: graph}
        return graph

    def available_modes(self) -> list[str]:
        modes: list[str] = []
        if self.settings.groq_api_key is not None:
            modes.append("live_groq")
        if self.settings.command_code_api_key is not None:
            modes.append("live_deepseek")
        if self.settings.google_api_key is not None:
            modes.append("live_gemini")
        modes.append("offline_sim")
        if (PROJECT_ROOT / "data/replay/S2.jsonl").is_file():
            modes.append("replay")
        return modes

    def _require_run(self, state: WorldState | None, run_id: str) -> WorldState:
        if state is None or state.run_id != run_id:
            raise ApiError("STALE_RUN", "Reload the active run before retrying.")
        return state

    def _require_interactive(self, state: WorldState) -> None:
        if state.mode == "replay":
            raise ApiError("REPLAY_READ_ONLY", "Recorded replay is read-only.")

    def _event(
        self, event_type: str, payload: dict[str, Any], causation_id: str | None = None
    ) -> dict[str, Any]:
        return {"type": event_type, "payload": payload, "causation_id": causation_id}

    def _decision(
        self,
        state: WorldState,
        pending: list[dict[str, Any]],
        *,
        agent: str,
        action: str,
        inputs_summary: str,
        rationale: str,
        outcome: str,
        alternatives: list[str] | None = None,
        source: str = "rule",
        provider: str | None = None,
        model_id: str | None = None,
        causation_id: str | None = None,
    ) -> None:
        decision_id = str(uuid4())
        from app.models.domain import Decision

        decision = Decision(
            decision_id=decision_id,
            run_id=state.run_id,
            sim_time_ms=state.sim_time_ms,
            agent=agent,
            action=action,
            inputs_summary=inputs_summary,
            rationale=rationale,
            alternatives_considered=alternatives or [],
            outcome=outcome,
            source=source,  # type: ignore[arg-type]
            provider=provider,  # type: ignore[arg-type]
            model_id=model_id,
            causation_id=causation_id,
        )
        state.decisions.append(decision)
        pending.append(
            self._event(
                "DecisionRecorded",
                {
                    "decision_id": decision_id,
                    "agent": agent,
                    "action": action,
                    "source": source,
                    "provider": provider,
                    "model_id": model_id,
                },
                causation_id,
            )
        )

    def _narrated_decision(
        self,
        state: WorldState,
        pending: list[dict[str, Any]],
        agent: RoleAgent,
        *,
        action: str,
        inputs_summary: str,
        fallback_summary: str,
        facts: dict[str, Any],
        outcome: str,
        alternatives: list[str] | None = None,
        causation_id: str | None = None,
    ) -> None:
        narrative = agent.narrate(
            mode=state.mode,
            action=action,
            facts=facts,
            fallback_summary=fallback_summary,
        )
        state.llm_attempts += narrative.attempts
        state.llm_valid_responses += narrative.valid_responses
        state.fallback_decisions += 1 if narrative.fallback else 0
        self._decision(
            state,
            pending,
            agent=agent.name,
            action=action,
            inputs_summary=inputs_summary,
            rationale=narrative.summary,
            outcome=outcome,
            alternatives=alternatives,
            source=narrative.source,
            provider=narrative.provider,
            model_id=narrative.model_id,
            causation_id=causation_id,
        )

    def _commit(self, state: WorldState, pending: list[dict[str, Any]]) -> list[Any]:
        return self.store.append(state, pending, decisions=state.decisions)

    def start(self, scenario_id: str, command: ScenarioStartCommand) -> ActionResult:
        try:
            definition = scenario_definition(scenario_id)
        except ValueError as error:
            raise ApiError(
                "UNKNOWN_SCENARIO", f"Unknown scenario {scenario_id}.", status=404
            ) from error
        if command.mode not in self.available_modes():
            raise ApiError(
                "MODE_UNAVAILABLE",
                f"{command.mode} is not configured on this machine.",
                status=503,
                details={"mode": command.mode},
            )
        recording: dict[str, Any] | None = None
        if command.mode == "replay":
            from app.sim.replay import validate_recording

            try:
                recording = validate_recording(
                    PROJECT_ROOT / "data/replay" / f"{definition.scenario_id}.jsonl"
                )
            except ValueError as error:
                raise ApiError(
                    "MODE_UNAVAILABLE",
                    f"Replay artifact is invalid: {error}",
                    status=503,
                ) from error
        run_id = new_run_id()
        seed = command.seed if command.seed is not None else DEFAULT_SEED
        if recording is not None:
            return self._start_replay(run_id, definition.scenario_id, command, recording)
        if self.settings.bound_graph and definition.scenario_id == "S2":
            state = build_bound_s2_state(
                run_id, command.mode, seed, GRAPHS["hyderabad-musi-v1"]
            )
        else:
            state = build_state(run_id, definition.scenario_id, command.mode, seed)
        state.weather = self._observation(0)
        graph = self._graph(state)
        for route in state.routes.values():
            if route.status != "active":
                continue
            try:
                distance, eta, risk = graph.path_cost(route.edges)
            except ValueError:
                continue
            route.distance_m = distance
            route.eta_ms = eta
            route.risk_ms = risk
        pending: list[dict[str, Any]] = [
            self._event(
                "ScenarioStarted",
                {
                    "scenario_id": state.run.scenario_id,
                    "mode": state.mode,
                    "seed": state.run.seed,
                    "graph_id": state.run.graph_id,
                },
            ),
            self._event("WeatherObserved", {"sample_id": state.weather.sample_id}),
        ]
        self._bootstrap_events(state, graph, pending)
        if (
            state.weather is not None
            and state.weather.precipitation_mm >= self.settings.weather_risk_precip_mm
        ):
            risky = sum(1 for edge in graph.edges.values() if edge.risk_bps > 0)
            self._decision(
                state,
                pending,
                agent="Hazard",
                action="apply_weather_risk",
                inputs_summary=f"{state.weather.precipitation_mm} mm precipitation",
                rationale=(
                    f"Heavy rain raised travel risk on {risky} bridge segments; "
                    "routing prefers lower-risk keyed edges."
                ),
                outcome=f"Risk applied at graph revision {state.graph_revision}",
            )
        self.store.save_new_state(state)
        envelopes = self._commit(state, pending)
        return ActionResult(
            receipt=CommandReceipt(
                run_id=run_id, accepted_seq=envelopes[0].seq, event_id=str(envelopes[0].event_id)
            ),
            state=state,
        )

    def _start_replay(
        self,
        run_id: str,
        scenario_id: str,
        command: ScenarioStartCommand,
        recording: dict[str, Any],
    ) -> ActionResult:
        header = recording["header"]
        state = WorldState.model_validate(header["initial_state"])
        state.run.run_id = run_id
        state.run.mode = "replay"
        state.run.sim_time_ms = 0
        state.run.speed = 1
        state.run.status = "paused"
        state.run.last_seq = 0
        state.run.scenario_id = scenario_id
        for decision in state.decisions:
            decision.run_id = run_id
        if state.weather is None:
            raise ApiError("MODE_UNAVAILABLE", "Replay has no weather snapshot.", status=503)
        self._replay_cache[scenario_id] = recording
        self.store.save_new_state(state)
        pending = [
            self._event(
                "ScenarioStarted",
                {
                    "scenario_id": scenario_id,
                    "mode": "replay",
                    "seed": state.run.seed,
                    "graph_id": state.run.graph_id,
                },
            )
        ]
        envelopes = self._commit(state, pending)
        return ActionResult(
            receipt=CommandReceipt(
                run_id=run_id,
                accepted_seq=envelopes[0].seq,
                event_id=str(envelopes[0].event_id),
            ),
            state=state,
        )

    def _advance_replay(self, state: WorldState) -> None:
        from app.sim.replay import validate_recording

        recording = self._replay_cache.get(state.run.scenario_id)
        if recording is None:
            path = PROJECT_ROOT / "data/replay" / f"{state.run.scenario_id}.jsonl"
            recording = validate_recording(path)
            self._replay_cache[state.run.scenario_id] = recording
        snapshots: dict[int, Any] = recording["snapshots"]
        future = sorted(time for time in snapshots if time > state.sim_time_ms)
        if not future:
            state.run.status = "completed"
            self.store.append(state, [])
            return
        target = future[0]
        last_target = max(snapshots)
        raw = snapshots[target]
        new_state = WorldState.model_validate(raw)
        new_state.run.run_id = state.run_id
        new_state.run.mode = "replay"
        new_state.run.sim_time_ms = target
        new_state.run.speed = state.speed
        new_state.run.status = "completed" if target == last_target else "running"
        new_state.run.last_seq = state.run.last_seq
        for decision in new_state.decisions:
            decision.run_id = state.run_id
        pending = [
            {
                "type": event["type"],
                "payload": event["payload"],
                "causation_id": event.get("causation_id"),
            }
            for event in recording["events"]
            if int(event["sim_time_ms"]) == target
        ]
        self.store.append(new_state, pending)

    def _bootstrap_events(
        self, state: WorldState, graph: GraphSnapshot, pending: list[dict[str, Any]]
    ) -> None:
        first_order = next(iter(state.orders.values()))
        first_route = next(iter(state.routes.values()))
        first_plan = next(iter(state.plans.values()))
        supplier = state.suppliers[first_order.supplier_id]
        vehicle = state.vehicles[first_order.vehicle_id or "V01"]
        quote_id = stable_id(state.run_id, "Q01")
        pending.append(
            self._event(
                "OrderQuoteRequested",
                {
                    "request_id": stable_id(state.run_id, "quote-request"),
                    "camp_id": first_order.camp_id,
                    "items": first_order.items,
                },
            )
        )
        pending.append(
            self._event(
                "OrderQuoted",
                {
                    "quote_id": quote_id,
                    "request_id": stable_id(state.run_id, "quote-request"),
                    "supplier_id": supplier.supplier_id,
                    "camp_id": first_order.camp_id,
                    "items": first_order.items,
                    "total_paise": first_order.total_paise,
                },
            )
        )
        pending.append(
            self._event(
                "RouteRequested",
                {
                    "request_id": first_route.request_id,
                    "vehicle_id": vehicle.vehicle_id,
                    "target_node": first_route.end_node,
                },
            )
        )
        pending.append(
            self._event(
                "RoutePlanned",
                {
                    "request_id": first_route.request_id,
                    "vehicle_id": vehicle.vehicle_id,
                    "route_id": first_route.route_id,
                    "reason": None,
                    "graph_revision": first_route.graph_revision,
                },
            )
        )
        pending.append(
            self._event(
                "PlanCreated",
                {
                    "plan_id": first_plan.plan_id,
                    "revision": first_plan.revision,
                    "graph_revision": first_plan.graph_revision,
                },
            )
        )
        if first_order.status == "pending_approval":
            pending.append(
                self._event(
                    "ApprovalRequested",
                    {
                        "order_id": first_order.order_id,
                        "total_paise": first_order.total_paise,
                        "threshold_paise": self.settings.approval_threshold_paise,
                    },
                )
            )
        elif first_order.status in {"placed", "dispatched", "delivered"}:
            pending.append(
                self._event(
                    "OrderPlaced",
                    {
                        "order_id": first_order.order_id,
                        "reservation_id": first_order.reservation_id,
                        "total_paise": first_order.total_paise,
                    },
                )
            )
            if first_order.status == "dispatched":
                pending.append(
                    self._event(
                        "OrderDispatched",
                        {
                            "order_id": first_order.order_id,
                            "vehicle_id": vehicle.vehicle_id,
                            "items": first_order.items,
                        },
                    )
                )
        self._decision(
            state,
            pending,
            agent="Hazard",
            action="load_weather",
            inputs_summary=f"{state.weather.source} Open-Meteo observation" if state.weather else "none",
            rationale="Using the committed cached forecast; no road closure is inferred from rainfall.",
            outcome="Weather context loaded",
        )
        self._decision(
            state,
            pending,
            agent="Supplier",
            action="rank_supplier",
            inputs_summary=f"{supplier.supplier_id} for {first_order.items}",
            rationale="Selected the deterministic eligible supplier with sufficient on-hand stock.",
            outcome=f"Quoted {first_order.total_paise} paise",
        )
        self._decision(
            state,
            pending,
            agent="Route",
            action="validate_route",
            inputs_summary=f"{len(first_route.edges)} keyed directed edges",
            rationale="Accepted the shortest safe keyed-edge route at graph revision 0.",
            outcome=f"ETA {first_route.eta_ms} ms",
        )
        self._decision(
            state,
            pending,
            agent="Dispatcher",
            action="create_plan",
            inputs_summary=f"1 order, {len(state.vehicles)} vehicles",
            rationale="Reserved stock and capacity, then committed one feasible plan.",
            outcome=f"{first_order.status} at {first_order.total_paise} paise",
            alternatives=["hold"],
        )
        self._decision(
            state,
            pending,
            agent="Fleet",
            action="prepare_vehicle",
            inputs_summary=f"{vehicle.vehicle_id} at node {vehicle.node_id}",
            rationale="The assigned vehicle is inside capacity and cargo custody matches the order.",
            outcome="Vehicle ready" if first_order.status != "dispatched" else "Cargo loaded; route active",
        )

    def get_state(self, run_id: str | None = None) -> WorldState | None:
        return self.store.load_state(run_id)

    def play(self, command: RunCommand) -> ActionResult:
        return self._control(command.run_id, "play")

    def pause(self, command: RunCommand) -> ActionResult:
        return self._control(command.run_id, "pause")

    def _control(self, run_id: str, operation: str) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(run_id), run_id)
            state.run.status = "running" if operation == "play" else "paused"
            pending = [
                self._event(
                    "SimControlChanged",
                    {
                        "operation": operation,
                        "status": state.status,
                        "speed": int(state.speed),
                        "reason": None,
                    },
                )
            ]
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def speed(self, command: SpeedCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            state.run.speed = command.speed
            pending = [
                self._event(
                    "SimControlChanged",
                    {
                        "operation": "speed",
                        "status": state.status,
                        "speed": int(state.speed),
                        "reason": None,
                    },
                )
            ]
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def reset(self, command: RunCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            if state.mode == "replay":
                raise ApiError("REPLAY_READ_ONLY", "Recorded replay is read-only.")
            return self.start(
                state.run.scenario_id,
                ScenarioStartCommand(mode=state.mode, seed=state.run.seed),
            )

    def _result(self, envelopes: list[Any], state: WorldState) -> ActionResult:
        if not envelopes:
            raise RuntimeError("command did not commit an event")
        return ActionResult(
            receipt=CommandReceipt(
                run_id=state.run_id,
                accepted_seq=envelopes[0].seq,
                event_id=str(envelopes[0].event_id),
            ),
            state=state,
        )

    def advance(self, run_id: str) -> None:
        with self.store.locked():
            state = self.store.load_state(run_id)
            if state is None or state.status != "running":
                return
            if state.mode == "replay":
                self._advance_replay(state)
                return
            prior_sample = state.weather.sample_id if state.weather else None
            target_time = state.sim_time_ms + 1000
            pause_now = False
            if (
                state.auto_pause_at_ms is not None
                and state.sim_time_ms < state.auto_pause_at_ms <= target_time
                and state.auto_pause_at_ms not in state.milestone_paused
            ):
                target_time = state.auto_pause_at_ms
                pause_now = True
            delta_ms = target_time - state.sim_time_ms
            state.run.sim_time_ms = target_time
            state.weather = self._observation(state.sim_time_ms)
            graph = self._graph(state)
            pending = [self._event("SimulationTick", {"delta_sim_ms": delta_ms})]
            if (
                prior_sample != state.weather.sample_id
                and state.weather.precipitation_mm >= self.settings.weather_risk_precip_mm
            ):
                risky = sum(1 for edge in graph.edges.values() if edge.risk_bps > 0)
                self._decision(
                    state,
                    pending,
                    agent="Hazard",
                    action="apply_weather_risk",
                    inputs_summary=f"{state.weather.precipitation_mm} mm precipitation",
                    rationale=(
                        f"A new wet forecast sample raised travel risk on {risky} bridge "
                        "segments; routing prefers lower-risk keyed edges."
                    ),
                    outcome=f"Risk applied at graph revision {state.graph_revision}",
                )
            for vehicle in list(state.vehicles.values()):
                if vehicle.status != "en_route":
                    continue
                result = advance_vehicle(state, graph, vehicle, delta_ms)
                vehicle.revision += 1
                if result.moved:
                    pending.append(
                        self._event(
                            "VehicleMoved",
                            {
                                "vehicle_id": vehicle.vehicle_id,
                                "node_id": vehicle.node_id,
                                "edge": list(vehicle.edge) if vehicle.edge else None,
                                "offset_mm": vehicle.offset_mm,
                                "route_id": vehicle.route_id,
                            },
                        )
                    )
                if result.arrived:
                    self._complete_delivery(state, pending, vehicle)
                elif result.blocked_edge:
                    self._hold_for_blocked_edge(state, pending, vehicle, result.blocked_edge)
            self._apply_script(state, graph, pending)
            if pause_now:
                state.run.status = "paused"
                state.milestone_paused.append(target_time)
                pending.append(
                    self._event(
                        "SimControlChanged",
                        {
                            "operation": "pause",
                            "status": "paused",
                            "speed": int(state.speed),
                            "reason": "scenario_milestone",
                        },
                    )
                )
                self._decision(
                    state,
                    pending,
                    agent="Fleet",
                    action="pause_at_junction",
                    inputs_summary="V01 at junction before bridge edge",
                    rationale="The scenario pauses before the truck enters the bridge so the closure occurs at the same point every run.",
                    outcome="Simulation paused at milestone",
                )
            self._commit(state, pending)

    def _complete_delivery(
        self, state: WorldState, pending: list[dict[str, Any]], vehicle: Vehicle
    ) -> None:
        route = state.routes.get(vehicle.route_id or "")
        if route:
            route.status = "completed"
        order = state.orders.get(vehicle.order_id or "")
        if order is None:
            vehicle.status = "available"
            return
        camp = state.camps[order.camp_id]
        for sku, qty in order.items.items():
            delivered = min(int(qty), int(vehicle.cargo.get(sku, 0)))
            camp.delivered[sku] = min(
                int(camp.demand.get(sku, 0)), int(camp.delivered.get(sku, 0)) + delivered
            )
            vehicle.cargo[sku] = max(0, int(vehicle.cargo.get(sku, 0)) - delivered)
        order.status = "delivered"
        order.revision += 1
        vehicle.status = "available"
        vehicle.order_id = None
        vehicle.route_id = None
        vehicle.revision += 1
        pending.append(
            self._event(
                "ArrivalReached",
                {"order_id": order.order_id, "vehicle_id": vehicle.vehicle_id, "stop": "dropoff"},
            )
        )
        pending.append(
            self._event(
                "DeliveryCompleted",
                {
                    "order_id": order.order_id,
                    "vehicle_id": vehicle.vehicle_id,
                    "camp_id": order.camp_id,
                    "items": order.items,
                },
            )
        )
        self._decision(
            state,
            pending,
            agent="Dispatcher",
            action="commit_delivery",
            inputs_summary=f"{order.items} to {order.camp_id}",
            rationale="The final arrival guard passed and the delivery was committed exactly once.",
            outcome="Delivery completed",
        )

    def _hold_for_blocked_edge(
        self, state: WorldState, pending: list[dict[str, Any]], vehicle: Vehicle, edge: EdgeRef
    ) -> None:
        order = state.orders.get(vehicle.order_id or "")
        if order:
            order.status = "held"
            order.hold_reason = f"Blocked edge {list(edge)}"
            pending.append(
                self._event(
                    "DeliveryHeld",
                    {
                        "order_id": order.order_id,
                        "vehicle_id": vehicle.vehicle_id,
                        "reason": "NO_SAFE_ROUTE",
                        "revision": order.revision,
                    },
                )
            )

    def _apply_script(
        self, state: WorldState, graph: GraphSnapshot, pending: list[dict[str, Any]]
    ) -> None:
        definition = scenario_definition(state.run.scenario_id)
        for at, action in definition.scripts:
            key = f"{at}:{action}"
            if state.sim_time_ms == at and key not in state.script_actions_done:
                state.script_actions_done.append(key)
                if action == "s3_stockout":
                    self._s3_stockout(state, graph, pending)
                elif action == "s4_breakdown":
                    self._s4_breakdown(state, graph, pending)
                elif action == "s5_composite":
                    self._s5_composite(state, graph, pending)

    def _s3_stockout(
        self, state: WorldState, graph: GraphSnapshot, pending: list[dict[str, Any]]
    ) -> None:
        order = state.orders[state.aliases["O01"]]
        self._stockout(state, pending, "S01", "drinking_water", 0)
        current_route = state.routes[state.aliases["R01"]]
        current_route.status = "invalidated"
        self._cancel_order(state, pending, order, "SUPPLIER_STOCKOUT")
        replacement = self._resource_order(
            state,
            graph,
            pending,
            alias="O02",
            camp_id="C01",
            supplier_id="S02",
            vehicle_id="V02",
            items={"drinking_water": 100},
            trigger="stockout",
        )
        del replacement

    def _s5_composite(
        self, state: WorldState, graph: GraphSnapshot, pending: list[dict[str, Any]]
    ) -> None:
        order = state.orders[state.aliases["O01"]]
        blocked = [(2, 3, 0), (2, 3, 1)]
        old_route = state.routes[state.aliases["R01"]]
        old_route.status = "invalidated"
        state.graph_revision += 1
        hazard_id = str(uuid4())
        hazard = Hazard(
            hazard_id=hazard_id,
            severity="blocked",
            source="scenario",
            edges=blocked,
            sim_time_ms=state.sim_time_ms,
            simulated=True,
        )
        state.hazards[hazard_id] = hazard
        for edge in blocked:
            if edge not in state.closed_edges:
                state.closed_edges.append(edge)
            graph.set_edge_state(edge, "blocked")
            pending.append(
                self._event(
                    "RoadBlocked",
                    {
                        "edge": list(edge),
                        "graph_revision": state.graph_revision,
                        "hazard_id": hazard_id,
                    },
                )
            )
        pending.append(
            self._event(
                "HazardUpdated",
                {
                    "hazard_id": hazard_id,
                    "severity": "blocked",
                    "source": "scenario",
                    "graph_revision": state.graph_revision,
                },
            )
        )
        self._stockout(state, pending, "S01", "drinking_water", 0)
        self._cancel_order(state, pending, order, "NO_SAFE_ROUTE")
        camp = state.camps["C02"]
        camp.demand["drinking_water"] = int(camp.demand.get("drinking_water", 0)) + 100
        pending.append(
            self._event(
                "DemandUpdated",
                {
                    "camp_id": camp.camp_id,
                    "demand": camp.demand,
                    "priority": camp.priority,
                    "source": "scenario",
                },
            )
        )
        self._resource_order(
            state,
            graph,
            pending,
            alias="O02",
            camp_id="C02",
            supplier_id="S02",
            vehicle_id="V02",
            items={"drinking_water": 80},
            trigger="hazard",
        )
        self._decision(
            state,
            pending,
            agent="Hazard",
            action="apply_composite_incident",
            inputs_summary="both bridge edges blocked; S01 water set to zero; C02 demand added",
            rationale="Processed the three same-time inputs as one hazard batch.",
            outcome="Bridge impassable; deterministic resourcing applied",
        )

    def _stockout(
        self, state: WorldState, pending: list[dict[str, Any]], supplier_id: str, sku: str, qty: int
    ) -> None:
        supplier = state.suppliers[supplier_id]
        supplier.stock[sku] = qty
        affected: list[str] = []
        for reservation in state.reservations.values():
            if reservation.supplier_id != supplier_id or reservation.status != "reserved":
                continue
            if sku not in reservation.items:
                continue
            reservation.status = "released"
            supplier.reserved[sku] = max(
                0, int(supplier.reserved.get(sku, 0)) - int(reservation.items[sku])
            )
            affected.append(reservation.order_id)
        supplier.revision += 1
        pending.append(
            self._event(
                "StockOut",
                {
                    "supplier_id": supplier_id,
                    "sku": sku,
                    "remaining_quantity": int(supplier.stock.get(sku, 0)),
                    "affected_order_ids": affected,
                },
            )
        )
        pending.append(
            self._event(
                "StockUpdated",
                {
                    "supplier_id": supplier_id,
                    "stock": supplier.stock,
                    "reserved": supplier.reserved,
                    "revision": supplier.revision,
                },
            )
        )

    def _cancel_order(
        self, state: WorldState, pending: list[dict[str, Any]], order: Order, reason: str
    ) -> None:
        reservation = state.reservations.get(order.reservation_id)
        if reservation and reservation.status == "reserved":
            reservation.status = "released"
            supplier = state.suppliers[reservation.supplier_id]
            for sku, qty in reservation.items.items():
                supplier.reserved[sku] = max(0, int(supplier.reserved.get(sku, 0)) - int(qty))
        order.status = "cancelled"
        order.hold_reason = reason
        order.revision += 1
        if order.vehicle_id:
            vehicle = state.vehicles[order.vehicle_id]
            vehicle.status = "available"
            vehicle.order_id = None
            vehicle.route_id = None
            vehicle.cargo = {}
            vehicle.revision += 1
        pending.append(
            self._event(
                "OrderCancelled",
                {"order_id": order.order_id, "reason": reason, "revision": order.revision},
            )
        )

    def _resource_order(
        self,
        state: WorldState,
        graph: GraphSnapshot,
        pending: list[dict[str, Any]],
        *,
        alias: str,
        camp_id: str,
        supplier_id: str,
        vehicle_id: str,
        items: dict[str, int],
        trigger: str,
    ) -> Order:
        supplier = state.suppliers[supplier_id]
        vehicle = state.vehicles[vehicle_id]
        camp = state.camps[camp_id]
        total = sum(int(qty) * int(supplier.unit_price_paise[sku]) for sku, qty in items.items())
        request_id = stable_id(state.run_id, f"request:{alias}")
        quote_id = stable_id(state.run_id, f"Q:{alias}")
        route_id = stable_id(state.run_id, f"R:{alias}")
        order_id = stable_id(state.run_id, alias)
        reservation_id = stable_id(state.run_id, f"reservation:{alias}")
        quote = Quote(
            quote_id=quote_id,
            request_id=request_id,
            supplier_id=supplier_id,
            camp_id=camp_id,
            items=items,  # type: ignore[arg-type]
            unit_price_paise=supplier.unit_price_paise,
            total_paise=total,
            supplier_revision=supplier.revision,
        )
        state.quotes[quote_id] = quote
        pending.append(
            self._event(
                "OrderQuoteRequested",
                {"request_id": request_id, "camp_id": camp_id, "items": items},
            )
        )
        pending.append(
            self._event(
                "OrderQuoted",
                {
                    "quote_id": quote_id,
                    "request_id": request_id,
                    "supplier_id": supplier_id,
                    "camp_id": camp_id,
                    "items": items,
                    "total_paise": total,
                },
            )
        )
        path = graph.shortest_path(vehicle.node_id or vehicle.depot_node_id, camp.node_id)
        if path is None:
            raise ApiError("NO_SAFE_ROUTE", "No safe route for replacement order.")
        edges, distance, eta, risk = path
        route = Route(
            route_id=route_id,
            request_id=request_id,
            vehicle_id=vehicle_id,
            start_node=edges[0][0],
            end_node=edges[-1][1],
            edges=list(edges),
            distance_m=distance,
            eta_ms=eta,
            risk_ms=risk,
            graph_revision=state.graph_revision,
        )
        state.routes[route_id] = route
        order = Order(
            order_id=order_id,
            camp_id=camp_id,
            supplier_id=supplier_id,
            vehicle_id=vehicle_id,
            reservation_id=reservation_id,
            items=items,  # type: ignore[arg-type]
            total_paise=total,
            status=(
                "pending_approval"
                if total > self.settings.approval_threshold_paise
                else "dispatched"
            ),
        )
        state.orders[order_id] = order
        state.aliases[alias] = order_id
        reservation = Reservation(
            reservation_id=reservation_id,
            order_id=order_id,
            supplier_id=supplier_id,
            items=items,  # type: ignore[arg-type]
            status="reserved" if order.status == "pending_approval" else "consumed",
        )
        state.reservations[reservation_id] = reservation
        for sku, qty in items.items():
            supplier.reserved[sku] = int(supplier.reserved.get(sku, 0)) + (
                int(qty) if reservation.status == "reserved" else 0
            )
            if reservation.status == "consumed":
                supplier.stock[sku] = max(0, int(supplier.stock.get(sku, 0)) - int(qty))
                vehicle.cargo[sku] = int(qty)
        state.orders_created += 1
        vehicle.order_id = order_id
        vehicle.route_id = route_id
        vehicle.status = "reserved" if order.status == "pending_approval" else "en_route"
        state.depart_at[vehicle_id] = state.sim_time_ms
        state.movement_progress[vehicle_id] = {"index": 0, "elapsed_ms": 0}
        plan_id = stable_id(state.run_id, "P01")
        existing = state.plans.get(plan_id)
        plan = Plan(
            plan_id=plan_id,
            revision=(existing.revision + 1) if existing else 1,
            graph_revision=state.graph_revision,
            assignments=[
                Assignment(order_id=order_id, vehicle_id=vehicle_id, route_id=route_id)
            ],
        )
        state.plans[plan_id] = plan
        event_type = "PlanRevised" if existing else "PlanCreated"
        if event_type == "PlanRevised":
            pending.append(
                self._event(
                    "PlanRevised",
                    {
                        "plan_id": plan_id,
                        "revision": plan.revision,
                        "graph_revision": state.graph_revision,
                        "replaced_plan_id": plan_id,
                        "trigger": trigger,
                    },
                )
            )
            state.replan_count += 1
        else:
            pending.append(
                self._event(
                    "PlanCreated",
                    {
                        "plan_id": plan_id,
                        "revision": plan.revision,
                        "graph_revision": state.graph_revision,
                    },
                )
            )
        pending.append(
            self._event(
                "RouteRequested",
                {"request_id": request_id, "vehicle_id": vehicle_id, "target_node": camp.node_id},
            )
        )
        pending.append(
            self._event(
                "RoutePlanned",
                {
                    "request_id": request_id,
                    "vehicle_id": vehicle_id,
                    "route_id": route_id,
                    "reason": None,
                    "graph_revision": state.graph_revision,
                },
            )
        )
        if order.status == "pending_approval":
            pending.append(
                self._event(
                    "ApprovalRequested",
                    {
                        "order_id": order_id,
                        "total_paise": total,
                        "threshold_paise": self.settings.approval_threshold_paise,
                    },
                )
            )
        else:
            pending.append(
                self._event(
                    "OrderPlaced",
                    {
                        "order_id": order_id,
                        "reservation_id": reservation_id,
                        "total_paise": total,
                    },
                )
            )
            pending.append(
                self._event(
                    "OrderDispatched",
                    {"order_id": order_id, "vehicle_id": vehicle_id, "items": items},
                )
            )
        self._narrated_decision(
            state,
            pending,
            self.agents.supplier,
            action="source_order",
            inputs_summary=f"{alias} {items} from {supplier_id}",
            fallback_summary=(
                f"{supplier_id} has the required stock; {vehicle_id} was selected by stable ID "
                f"with a {eta} ms route."
            ),
            facts={
                "supplier_id": supplier_id,
                "available": {
                    sku: supplier.available(sku) for sku in items
                },
                "vehicle_id": vehicle_id,
                "eta_ms": eta,
                "status": order.status,
            },
            outcome=f"{order.status}; ETA {eta} ms",
            alternatives=["hold", "partial fill"],
        )
        return order

    def _s4_breakdown(
        self, state: WorldState, graph: GraphSnapshot, pending: list[dict[str, Any]]
    ) -> None:
        failed = state.vehicles["V01"]
        order = state.orders[state.aliases["O01"]]
        if failed.cargo.get("drinking_water", 0) <= 0:
            return
        failed.status = "broken"
        failed.route_id = None
        old_route = next(
            (route for route in state.routes.values() if route.vehicle_id == "V01"), None
        )
        if old_route:
            old_route.status = "invalidated"
        pending.append(
            self._event("VehicleBreakdown", {"vehicle_id": "V01", "route_id": None})
        )
        replacement = state.vehicles["V03"]
        replacement.node_id = failed.node_id
        replacement.cargo = dict(failed.cargo)
        failed.cargo = {}
        failed.order_id = None
        replacement.order_id = order.order_id
        replacement.status = "en_route"
        path = graph.shortest_path(replacement.node_id or 2, state.camps[order.camp_id].node_id)
        if path is None:
            raise ApiError("NO_SAFE_ROUTE", "Replacement vehicle has no route.")
        edges, distance, eta, risk = path
        route = Route(
            route_id=stable_id(state.run_id, "R02"),
            request_id=stable_id(state.run_id, "request:R02"),
            vehicle_id="V03",
            start_node=edges[0][0],
            end_node=edges[-1][1],
            edges=list(edges),
            distance_m=distance,
            eta_ms=eta,
            risk_ms=risk,
            graph_revision=state.graph_revision,
        )
        state.routes[route.route_id] = route
        replacement.route_id = route.route_id
        order.vehicle_id = "V03"
        order.revision += 1
        state.movement_progress["V03"] = {"index": 0, "elapsed_ms": 0}
        state.depart_at["V03"] = state.sim_time_ms
        pending.append(
            self._event(
                "CargoTransferred",
                {
                    "order_id": order.order_id,
                    "from_vehicle_id": "V01",
                    "to_vehicle_id": "V03",
                    "items": replacement.cargo,
                    "node_id": replacement.node_id,
                    "revision": order.revision,
                },
            )
        )
        pending.append(
            self._event(
                "RoutePlanned",
                {
                    "request_id": route.request_id,
                    "vehicle_id": "V03",
                    "route_id": route.route_id,
                    "reason": None,
                    "graph_revision": state.graph_revision,
                },
            )
        )
        plan_id = stable_id(state.run_id, "P01")
        plan = state.plans[plan_id]
        plan.revision += 1
        plan.assignments = [
            Assignment(
                order_id=order.order_id,
                vehicle_id="V03",
                route_id=route.route_id,
            )
        ]
        state.replan_count += 1
        pending.append(
            self._event(
                "PlanRevised",
                {
                    "plan_id": plan_id,
                    "revision": plan.revision,
                    "graph_revision": state.graph_revision,
                    "replaced_plan_id": plan_id,
                    "trigger": "breakdown",
                },
            )
        )
        self._narrated_decision(
            state,
            pending,
            self.agents.fleet,
            action="transfer_cargo",
            inputs_summary="V01 broken at junction; V03 and V04 co-located",
            fallback_summary=(
                "V01 is broken at the junction; V03 wins the stable vehicle-ID tie and "
                "accepts the complete cargo within capacity."
            ),
            facts={
                "vehicle_id": "V01",
                "position": replacement.node_id,
                "cargo": replacement.cargo,
                "replacement_ids": ["V03", "V04"],
                "selected": "V03",
            },
            outcome="Cargo transferred once to V03",
            alternatives=["V04"],
        )

    def flood(self, command: FloodRoadCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            self._require_interactive(state)
            graph = self._graph(state)
            requested = [command.edge, *(command.edges or [])]
            unique: list[EdgeRef] = []
            for edge in requested:
                if edge not in unique:
                    unique.append(edge)
            for edge in unique:
                if edge not in graph.edges:
                    raise ApiError("UNKNOWN_EDGE", f"Unknown edge {list(edge)}.", status=404)
                if edge in state.closed_edges:
                    raise ApiError("ROAD_ALREADY_BLOCKED", "That directed edge is already blocked.")
            if (
                state.run.graph_id == "hyderabad-musi-v1"
                and self.bound_closure_edges.intersection(unique)
            ):
                unique = sorted(self.bound_closure_edges | set(unique))
                for edge in unique:
                    if edge in state.closed_edges:
                        raise ApiError(
                            "ROAD_ALREADY_BLOCKED", "That directed edge is already blocked."
                        )
            pending: list[dict[str, Any]] = [
                self._event(
                    "FloodRoadRequested", {"edge": list(unique[0]), "source": "operator"}
                )
            ]
            self._block_edges(state, graph, pending, unique, source="operator")
            affected = self._route_invalidations(state, pending, set(unique))
            self._replan_affected(state, graph, pending, affected, trigger="hazard")
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def _block_edges(
        self,
        state: WorldState,
        graph: GraphSnapshot,
        pending: list[dict[str, Any]],
        edges: Iterable[EdgeRef],
        *,
        source: str,
    ) -> Hazard:
        state.graph_revision += 1
        hazard_id = str(uuid4())
        blocked = list(edges)
        hazard = Hazard(
            hazard_id=hazard_id,
            severity="blocked",
            source=source,  # type: ignore[arg-type]
            edges=blocked,
            sim_time_ms=state.sim_time_ms,
            simulated=True,
        )
        state.hazards[hazard_id] = hazard
        for edge in blocked:
            if edge not in state.closed_edges:
                state.closed_edges.append(edge)
            graph.set_edge_state(edge, "blocked")
            pending.append(
                self._event(
                    "RoadBlocked",
                    {
                        "edge": list(edge),
                        "graph_revision": state.graph_revision,
                        "hazard_id": hazard_id,
                    },
                )
            )
        pending.append(
            self._event(
                "HazardUpdated",
                {
                    "hazard_id": hazard_id,
                    "severity": "blocked",
                    "source": source,
                    "graph_revision": state.graph_revision,
                },
            )
        )
        self._narrated_decision(
            state,
            pending,
            self.agents.hazard,
            action="block_road",
            inputs_summary=f"directed edges {blocked}",
            fallback_summary=(
                f"Simulated closure blocked directed edges {blocked}; this is an injected "
                "hazard, not a forecast-derived road condition."
            ),
            facts={
                "blocked_edges": blocked,
                "source": source,
                "severity": "blocked",
                "simulated": True,
                "graph_revision": state.graph_revision,
            },
            outcome="Road blocked and hazard published",
        )
        return hazard

    def _remaining_edges(self, state: WorldState, route: Route, vehicle: Vehicle) -> list[EdgeRef]:
        progress = state.movement_progress.get(vehicle.vehicle_id, {"index": 0})
        return route.edges[int(progress.get("index", 0)) :]

    def _route_invalidations(
        self, state: WorldState, pending: list[dict[str, Any]], blocked: set[EdgeRef]
    ) -> list[tuple[Order, Route, Vehicle]]:
        affected: list[tuple[Order, Route, Vehicle]] = []
        for vehicle in state.vehicles.values():
            route = state.routes.get(vehicle.route_id or "")
            if not route or route.status != "active" or not vehicle.order_id:
                continue
            remaining = self._remaining_edges(state, route, vehicle)
            hit = next((edge for edge in remaining if edge in blocked), None)
            if hit is None:
                continue
            route.status = "invalidated"
            pending.append(
                self._event(
                    "RouteInvalidated",
                    {
                        "route_id": route.route_id,
                        "vehicle_id": vehicle.vehicle_id,
                        "blocked_edge": list(hit),
                        "graph_revision": state.graph_revision,
                    },
                )
            )
            order = state.orders[vehicle.order_id]
            state.previous_route_by_order[order.order_id] = list(remaining)
            affected.append((order, route, vehicle))
        return affected

    def _replan_affected(
        self,
        state: WorldState,
        graph: GraphSnapshot,
        pending: list[dict[str, Any]],
        affected: list[tuple[Order, Route, Vehicle]],
        *,
        trigger: str,
    ) -> None:
        if not affected:
            return
        before = comparison_side(
            state, projected=False, infeasible_orders=len(affected), graph=graph
        )
        for order, old_route, vehicle in affected:
            camp = state.camps[order.camp_id]
            start = vehicle.node_id or old_route.start_node
            path = graph.shortest_path(start, camp.node_id)
            request_id = stable_id(state.run_id, f"request:replan:{old_route.route_id}")
            pending.append(
                self._event(
                    "RouteRequested",
                    {
                        "request_id": request_id,
                        "vehicle_id": vehicle.vehicle_id,
                        "target_node": camp.node_id,
                    },
                )
            )
            if path is None:
                order.status = "held"
                order.hold_reason = "NO_SAFE_ROUTE"
                vehicle.status = "held"
                vehicle.route_id = None
                pending.append(
                    self._event(
                        "RoutePlanned",
                        {
                            "request_id": request_id,
                            "vehicle_id": vehicle.vehicle_id,
                            "route_id": None,
                            "reason": "NO_SAFE_ROUTE",
                            "graph_revision": state.graph_revision,
                        },
                    )
                )
                pending.append(
                    self._event(
                        "DeliveryHeld",
                        {
                            "order_id": order.order_id,
                            "vehicle_id": vehicle.vehicle_id,
                            "reason": "NO_SAFE_ROUTE",
                            "revision": order.revision,
                        },
                    )
                )
                self._narrated_decision(
                    state,
                    pending,
                    self.agents.route,
                    action="hold_delivery",
                    inputs_summary=f"closure revision {state.graph_revision}",
                    fallback_summary=(
                        f"No continuous permitted keyed path remains from node {start} to "
                        f"camp {camp.camp_id}; cargo stays with the held vehicle."
                    ),
                    facts={
                        "old_edges": old_route.edges,
                        "blocked_edges": state.closed_edges,
                        "start_node": start,
                        "target_node": camp.node_id,
                        "no_path_reason": "NO_SAFE_ROUTE",
                        "graph_revision": state.graph_revision,
                    },
                    outcome="Delivery held with cargo intact",
                )
                continue
            edges, distance, eta, risk = path
            route_id = stable_id(state.run_id, f"R:replan:{old_route.route_id}")
            route = Route(
                route_id=route_id,
                request_id=request_id,
                vehicle_id=vehicle.vehicle_id,
                start_node=start,
                end_node=camp.node_id,
                edges=list(edges),
                distance_m=distance,
                eta_ms=eta,
                risk_ms=risk,
                graph_revision=state.graph_revision,
            )
            state.routes[route_id] = route
            vehicle.route_id = route_id
            vehicle.status = "en_route"
            vehicle.revision += 1
            state.movement_progress[vehicle.vehicle_id] = {"index": 0, "elapsed_ms": 0}
            pending.append(
                self._event(
                    "RoutePlanned",
                    {
                        "request_id": request_id,
                        "vehicle_id": vehicle.vehicle_id,
                        "route_id": route_id,
                        "reason": None,
                        "graph_revision": state.graph_revision,
                    },
                )
            )
            plan_id = stable_id(state.run_id, "P01")
            plan = state.plans.get(plan_id) or Plan(
                plan_id=plan_id, revision=0, graph_revision=state.graph_revision
            )
            plan.revision += 1
            plan.graph_revision = state.graph_revision
            plan.assignments = [
                Assignment(
                    order_id=order.order_id,
                    vehicle_id=vehicle.vehicle_id,
                    route_id=route_id,
                )
            ]
            state.plans[plan_id] = plan
            state.replan_count += 1
            state.hazard_reroute_count += 1
            state.last_replan_sim_ms = 0
            state.max_replan_sim_ms = max(state.max_replan_sim_ms or 0, 0)
            pending.append(
                self._event(
                    "PlanRevised",
                    {
                        "plan_id": plan_id,
                        "revision": plan.revision,
                        "graph_revision": state.graph_revision,
                        "replaced_plan_id": plan_id,
                        "trigger": trigger,
                    },
                )
            )
            self._narrated_decision(
                state,
                pending,
                self.agents.route,
                action="commit_detour",
                inputs_summary=(
                    f"old {list(old_route.edges)}; blocked revision {state.graph_revision}"
                ),
                fallback_summary=(
                    f"Accepted keyed-edge route {list(edges)} from the current position; "
                    f"it excludes every closed edge and takes {eta} simulated ms."
                ),
                facts={
                    "old_edges": old_route.edges,
                    "blocked_edges": state.closed_edges,
                    "accepted_route_id": route_id,
                    "accepted_edges": edges,
                    "eta_sim_ms_by_route": {route_id: eta},
                    "graph_revision": state.graph_revision,
                },
                outcome=f"ETA {eta} ms",
                alternatives=["hold"],
            )
            self._narrated_decision(
                state,
                pending,
                self.agents.dispatcher,
                action="revise_plan",
                inputs_summary=f"order {order.order_id}",
                fallback_summary=(
                    "The replacement passed closure, stock, capacity, and order-state checks; "
                    "one plan revision was committed."
                ),
                facts={
                    "selected_plan_id": plan_id,
                    "order_id": order.order_id,
                    "revision": plan.revision,
                    "route_id": route_id,
                    "approval_state": order.status,
                    "unmet_by_item": {},
                },
                outcome="Plan revision committed",
            )
            self._narrated_decision(
                state,
                pending,
                self.agents.fleet,
                action="resume_route",
                inputs_summary=f"{vehicle.vehicle_id} at node {start}",
                fallback_summary=(
                    f"{vehicle.vehicle_id} may resume from node {start} because the replacement "
                    "route excludes the closed edge."
                ),
                facts={
                    "vehicle_id": vehicle.vehicle_id,
                    "node_id": start,
                    "route_id": route_id,
                    "cargo": vehicle.cargo,
                    "expected_progress": "resume at stored node or edge offset",
                },
                outcome="Vehicle may resume on the replacement",
            )
        after = comparison_side(state, projected=True, infeasible_orders=0, graph=graph)
        state.comparison = make_comparison(
            state,
            before=before,
            after=after,
            capture_sim_time_ms=state.sim_time_ms,
        )

    def stockout(self, command: StockoutCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            self._require_interactive(state)
            if command.available_quantity != 0:
                raise ApiError(
                    "INVALID_STOCKOUT", "Only available_quantity 0 is valid.", status=422
                )
            if command.supplier_id not in state.suppliers:
                raise ApiError("UNKNOWN_SUPPLIER", "Supplier not found.", status=404)
            pending = [
                self._event(
                    "SupplierStockoutRequested",
                    {
                        "supplier_id": command.supplier_id,
                        "sku": command.sku,
                        "available_quantity": 0,
                        "source": "operator",
                    },
                )
            ]
            self._stockout(state, pending, command.supplier_id, command.sku, 0)
            affected_orders = [
                state.orders[order_id]
                for order_id in {
                    reservation.order_id
                    for reservation in state.reservations.values()
                    if reservation.supplier_id == command.supplier_id
                    and reservation.status == "released"
                }
                if order_id in state.orders
            ]
            for order in affected_orders:
                if order.status in {"placed", "dispatched"}:
                    self._cancel_order(state, pending, order, "SUPPLIER_STOCKOUT")
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def breakdown(self, command: BreakdownCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            self._require_interactive(state)
            vehicle = state.vehicles.get(command.vehicle_id)
            if vehicle is None:
                raise ApiError("UNKNOWN_VEHICLE", "Vehicle not found.", status=404)
            if vehicle.status == "broken":
                raise ApiError("VEHICLE_ALREADY_BROKEN", "Vehicle is already broken.")
            vehicle.status = "broken"
            route_id = vehicle.route_id
            if route_id and route_id in state.routes:
                state.routes[route_id].status = "invalidated"
            vehicle.route_id = None
            vehicle.revision += 1
            pending = [
                self._event(
                    "VehicleBreakdownRequested",
                    {"vehicle_id": vehicle.vehicle_id, "source": "operator"},
                ),
                self._event(
                    "VehicleBreakdown",
                    {"vehicle_id": vehicle.vehicle_id, "route_id": route_id},
                ),
            ]
            self._decision(
                state,
                pending,
                agent="Fleet",
                action="record_breakdown",
                inputs_summary=f"{vehicle.vehicle_id} at {vehicle.node_id}",
                rationale="Movement is frozen and cargo custody is retained until reassignment.",
                outcome="Vehicle broken",
            )
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def repair(self, command: RepairCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            self._require_interactive(state)
            vehicle = state.vehicles.get(command.vehicle_id)
            if vehicle is None:
                raise ApiError("UNKNOWN_VEHICLE", "Vehicle not found.", status=404)
            vehicle.status = "available" if not vehicle.cargo else "reserved"
            vehicle.revision += 1
            pending = [
                self._event("VehicleRepairRequested", {"vehicle_id": vehicle.vehicle_id}),
                self._event("VehicleAvailable", {"vehicle_id": vehicle.vehicle_id}),
            ]
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def new_demand(self, command: DemandCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            self._require_interactive(state)
            camp = state.camps.get(command.camp_id)
            if camp is None:
                raise ApiError("UNKNOWN_CAMP", "Camp not found.", status=404)
            camp.demand[command.sku] = int(camp.demand.get(command.sku, 0)) + command.quantity
            camp.revision += 1
            graph = self._graph(state)
            pending = [
                self._event(
                    "DemandUpdated",
                    {
                        "camp_id": camp.camp_id,
                        "demand": camp.demand,
                        "priority": camp.priority,
                        "source": "operator",
                    },
                )
            ]
            self._create_demand_order(state, graph, pending, camp.camp_id, command.sku, command.quantity)
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def _create_demand_order(
        self,
        state: WorldState,
        graph: GraphSnapshot,
        pending: list[dict[str, Any]],
        camp_id: str,
        sku: str,
        quantity: int,
    ) -> None:
        supplier = next(
            (
                item
                for item in sorted(state.suppliers.values(), key=lambda s: s.supplier_id)
                if item.available(sku) > 0
            ),
            None,
        )
        if supplier is None:
            order = next(
                (item for item in state.orders.values() if item.camp_id == camp_id),
                None,
            )
            if order:
                order.status = "held"
                order.hold_reason = "NO_SUPPLIER"
                pending.append(
                    self._event(
                        "DeliveryHeld",
                        {
                            "order_id": order.order_id,
                            "vehicle_id": order.vehicle_id,
                            "reason": "NO_ELIGIBLE_SUPPLIER",
                            "revision": order.revision,
                        },
                    )
                )
            return
        qty = min(quantity, supplier.available(sku))
        vehicle = next(
            (
                item
                for item in sorted(state.vehicles.values(), key=lambda v: v.vehicle_id)
                if item.status == "available"
                and item.cargo.get(sku, 0) == 0
                and int(item.capacity.get(sku, 0)) >= qty
            ),
            None,
        )
        if vehicle is None:
            return
        self._resource_order(
            state,
            graph,
            pending,
            alias=f"OD:{camp_id}:{sku}:{len(state.orders)}",
            camp_id=camp_id,
            supplier_id=supplier.supplier_id,
            vehicle_id=vehicle.vehicle_id,
            items={sku: qty},
            trigger="demand",
        )

    def road_clear(self, command: RoadCommand) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(command.run_id), command.run_id)
            self._require_interactive(state)
            edge = command.edge
            if edge not in state.closed_edges:
                raise ApiError("ROAD_NOT_BLOCKED", "Directed edge is not blocked.")
            state.closed_edges.remove(edge)
            state.graph_revision += 1
            hazard_id = str(uuid4())
            pending = [
                self._event("RoadReopenRequested", {"edge": list(edge)}),
                self._event(
                    "RoadCleared",
                    {
                        "edge": list(edge),
                        "graph_revision": state.graph_revision,
                        "hazard_id": hazard_id,
                    },
                ),
                self._event(
                    "HazardUpdated",
                    {
                        "hazard_id": hazard_id,
                        "severity": "caution",
                        "source": "operator",
                        "graph_revision": state.graph_revision,
                    },
                ),
            ]
            for order in state.orders.values():
                if order.status == "held":
                    order.status = "placed"
                    order.hold_reason = None
                    if order.vehicle_id:
                        state.vehicles[order.vehicle_id].status = "reserved"
            self._decision(
                state,
                pending,
                agent="Route",
                action="clear_road",
                inputs_summary=f"directed edge {list(edge)} reopened",
                rationale="Future route evaluation includes the reopened edge; accepted safe routes remain unchanged.",
                outcome="Road reopened",
            )
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def approve_order(self, run_id: str, order_id: str) -> ActionResult:
        return self._order_decision(run_id, order_id, approve=True)

    def reject_order(self, run_id: str, order_id: str) -> ActionResult:
        return self._order_decision(run_id, order_id, approve=False)

    def _order_decision(self, run_id: str, order_id: str, *, approve: bool) -> ActionResult:
        with self.store.locked():
            state = self._require_run(self.store.load_state(run_id), run_id)
            self._require_interactive(state)
            order = state.orders.get(order_id)
            if order is None:
                raise ApiError("UNKNOWN_ORDER", "Order not found.", status=404)
            if order.status != "pending_approval":
                raise ApiError("ORDER_NOT_PENDING", "Order is not pending approval.")
            graph = self._graph(state)
            if approve:
                if self._order_infeasible(state, graph, order):
                    raise ApiError("ORDER_NOT_FEASIBLE", "The order no longer satisfies hard constraints.")
                order.status = "placed"
                order.revision += 1
                state.orders_approved += 1
                pending = [
                    self._event(
                        "OrderApproved",
                        {"order_id": order.order_id, "revision": order.revision},
                    ),
                    self._event(
                        "OrderPlaced",
                        {
                            "order_id": order.order_id,
                            "reservation_id": order.reservation_id,
                            "total_paise": order.total_paise,
                        },
                    ),
                ]
                reservation = state.reservations[order.reservation_id]
                reservation.status = "consumed"
                supplier = state.suppliers[order.supplier_id]
                vehicle = state.vehicles[order.vehicle_id or ""]
                for sku, qty in order.items.items():
                    supplier.reserved[sku] = max(
                        0, int(supplier.reserved.get(sku, 0)) - int(qty)
                    )
                    supplier.stock[sku] = max(0, int(supplier.stock.get(sku, 0)) - int(qty))
                    vehicle.cargo[sku] = int(qty)
                vehicle.status = "en_route"
                state.depart_at[vehicle.vehicle_id] = state.sim_time_ms
                state.movement_progress[vehicle.vehicle_id] = {"index": 0, "elapsed_ms": 0}
                pending.append(
                    self._event(
                        "OrderDispatched",
                        {
                            "order_id": order.order_id,
                            "vehicle_id": vehicle.vehicle_id,
                            "items": order.items,
                        },
                    )
                )
                self._decision(
                    state,
                    pending,
                    agent="Dispatcher",
                    action="approve_order",
                    inputs_summary=f"{order.total_paise} paise",
                    rationale="The coordinator approved the pending high-value order after feasibility was rechecked.",
                    outcome="Order placed and dispatched",
                )
            else:
                order.status = "rejected"
                order.revision += 1
                reservation = state.reservations[order.reservation_id]
                reservation.status = "released"
                supplier = state.suppliers[order.supplier_id]
                for sku, qty in reservation.items.items():
                    supplier.reserved[sku] = max(
                        0, int(supplier.reserved.get(sku, 0)) - int(qty)
                    )
                if order.vehicle_id:
                    vehicle = state.vehicles[order.vehicle_id]
                    vehicle.status = "available"
                    vehicle.order_id = None
                    vehicle.route_id = None
                pending = [
                    self._event(
                        "OrderRejected",
                        {"order_id": order.order_id, "revision": order.revision},
                    )
                ]
                self._decision(
                    state,
                    pending,
                    agent="Dispatcher",
                    action="reject_order",
                    inputs_summary=f"{order.total_paise} paise",
                    rationale="The coordinator rejected the order and the unpicked reservation was released.",
                    outcome="Order rejected",
                )
            envelopes = self._commit(state, pending)
            return self._result(envelopes, state)

    def _order_infeasible(self, state: WorldState, graph: GraphSnapshot, order: Order) -> bool:
        if not order.vehicle_id:
            return True
        vehicle = state.vehicles[order.vehicle_id]
        for sku, qty in order.items.items():
            if int(vehicle.capacity.get(sku, 0)) < int(qty):
                return True
        supplier = state.suppliers[order.supplier_id]
        for sku, qty in order.items.items():
            if int(supplier.stock.get(sku, 0)) < int(qty):
                return True
        route = state.routes.get(vehicle.route_id or "")
        if not route:
            return True
        return graph.shortest_path(route.start_node, route.end_node) is None

    def snapshot_projection(self, state: WorldState | None) -> dict[str, Any]:
        from app.models.domain import ProviderReadiness
        from app.models.responses import StateProjection

        if state is None:
            return StateProjection(
                provider_readiness=ProviderReadiness(
                    groq=self.settings.groq_api_key is not None,
                    command_code=self.settings.command_code_api_key is not None,
                    gemini=self.settings.google_api_key is not None,
                ),
                available_modes=self.available_modes(),
                approval_threshold_paise=self.settings.approval_threshold_paise,
            ).model_dump(mode="json")

        graph_label = (
            "cached OpenStreetMap snapshot"
            if state.run.graph_id == "hyderabad-musi-v1"
            else "synthetic scenario graph"
        )
        return StateProjection(
            run_id=state.run_id,
            last_seq=state.run.last_seq,
            scenario_id=state.run.scenario_id,
            mode=state.mode,
            seed=state.run.seed,
            graph_id=state.run.graph_id,
            sim_time_ms=state.sim_time_ms,
            status=state.status,
            speed=state.speed,
            vehicles=[v.model_dump(mode="json") for v in state.vehicles.values()],
            suppliers=[s.model_dump(mode="json") for s in state.suppliers.values()],
            camps=[c.model_dump(mode="json") for c in state.camps.values()],
            hazards=[h.model_dump(mode="json") for h in state.hazards.values()],
            routes=[r.model_dump(mode="json") for r in state.routes.values()],
            orders=[o.model_dump(mode="json") for o in state.orders.values()],
            reservations=[r.model_dump(mode="json") for r in state.reservations.values()],
            weather=state.weather.model_dump(mode="json") if state.weather else None,
            provenance={
                "graph": graph_label,
                "graph_id": state.run.graph_id,
                "weather": state.weather.source if state.weather else "unavailable",
                "hazards": "simulated",
                "entities": "simulated",
            },
            provider_readiness=ProviderReadiness(
                groq=self.settings.groq_api_key is not None,
                command_code=self.settings.command_code_api_key is not None,
                gemini=self.settings.google_api_key is not None,
            ),
            available_modes=self.available_modes(),
            approval_threshold_paise=self.settings.approval_threshold_paise,
        ).model_dump(mode="json")

    def metrics_payload(self, run_id: str) -> dict[str, Any]:
        state = self.get_state(run_id)
        if state is None:
            raise ApiError("UNKNOWN_RUN", "Run not found.", status=404)
        current = current_metrics(state)
        return {
            "run_id": state.run_id,
            "sim_time_ms": state.sim_time_ms,
            "current": current.model_dump(mode="json"),
            "comparison": (
                state.comparison.model_dump(mode="json") if state.comparison else None
            ),
        }


def utc_now() -> str:
    return datetime.now(UTC).isoformat()


def elapsed_ms(started: float) -> int:
    return round((monotonic() - started) * 1000)
