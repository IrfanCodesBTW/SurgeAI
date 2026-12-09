from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.models.events import EVENT_FIELDS, EventEnvelope


def test_event_registry_contains_all_required_types() -> None:
    assert len(EVENT_FIELDS) == 36
    assert "DecisionRecorded" in EVENT_FIELDS
    assert "OrderCancelled" in EVENT_FIELDS
    assert "CargoTransferred" in EVENT_FIELDS


def test_event_envelope_rejects_wrong_payload_shape() -> None:
    with pytest.raises(ValidationError):
        EventEnvelope(
            event_id=uuid4(),
            seq=1,
            run_id=uuid4(),
            sim_time_ms=1000,
            type="RoadBlocked",
            payload={"edge": [2, 3, 0]},
        )


def test_event_envelope_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        EventEnvelope(
            event_id=uuid4(),
            seq=1,
            run_id=uuid4(),
            sim_time_ms=1000,
            type="SimulationTick",
            payload={"delta_sim_ms": 1000, "unexpected": True},
        )


def test_event_envelope_accepts_registered_payload() -> None:
    envelope = EventEnvelope(
        event_id=uuid4(),
        seq=1,
        run_id=uuid4(),
        sim_time_ms=1000,
        type="SimulationTick",
        payload={"delta_sim_ms": 1000},
    )
    assert envelope.schema_version == 1
