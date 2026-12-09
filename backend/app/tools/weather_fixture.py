"""Build the offline Musi weather cache from a saved Open-Meteo forecast."""

import argparse
import hashlib
import json
import math
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

FORECAST_URL = (
    "https://api.open-meteo.com/v1/forecast?latitude=17.375&longitude=78.47"
    "&hourly=precipitation%2Cprecipitation_probability%2Cwind_speed_10m"
    "&timezone=GMT&forecast_hours=24&precipitation_unit=mm&wind_speed_unit=kmh"
)
FIELDS = {
    "precipitation": ("precipitation_mm", "mm", math.inf),
    "precipitation_probability": ("precipitation_probability_pct", "%", 100),
    "wind_speed_10m": ("wind_kph", "km/h", math.inf),
}


def utc_text(value: datetime) -> str:
    if value.utcoffset() != timedelta(0):
        raise ValueError("expected a UTC timestamp")
    return value.replace(tzinfo=UTC).isoformat().replace("+00:00", "Z")


def normalize_forecast(raw: bytes, retrieved_at: datetime) -> dict[str, object]:
    payload = json.loads(raw)
    if payload["utc_offset_seconds"] != 0:
        raise ValueError("Open-Meteo forecast must be in UTC")
    lon, lat = payload["longitude"], payload["latitude"]
    if not (78.42 <= lon <= 78.52 and 17.33 <= lat <= 17.42):
        raise ValueError("forecast grid point is outside the Musi study bounds")

    hourly = payload["hourly"]
    times = hourly["time"]
    if not times or any(len(hourly[name]) != len(times) for name in FIELDS):
        raise ValueError("Open-Meteo hourly arrays must have equal nonzero lengths")
    valid_times = [datetime.fromisoformat(value + "Z") for value in times]
    if any(new - old != timedelta(hours=1) for old, new in pairwise(valid_times)):
        raise ValueError("Open-Meteo hours must be consecutive")
    for name, (_, unit, _) in FIELDS.items():
        if payload["hourly_units"][name] != unit:
            raise ValueError(f"unexpected unit for {name}")

    samples: list[dict[str, object]] = []
    digest = hashlib.sha256(raw).hexdigest()
    observed_at = utc_text(retrieved_at)
    for index, valid_time in enumerate(valid_times):
        valid_at = utc_text(valid_time)
        sample: dict[str, object] = {
            "sample_id": str(uuid5(NAMESPACE_URL, f"open-meteo:{digest}:{valid_at}")),
            "observed_at": observed_at,
            "valid_at": valid_at,
            "position": [lon, lat],
            "source": "cached",
        }
        for name, (target, _, maximum) in FIELDS.items():
            value = hourly[name][index]
            if (
                type(value) not in (float, int)
                or not math.isfinite(value)
                or not 0 <= value <= maximum
            ):
                raise ValueError(f"invalid {name} at {valid_at}")
            sample[target] = value
        samples.append(sample)

    return {"schema_version": 1, "samples": samples}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_forecast", type=Path)
    parser.add_argument("retrieved_at", type=datetime.fromisoformat)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    weather = normalize_forecast(args.raw_forecast.read_bytes(), args.retrieved_at)
    args.output.write_text(json.dumps(weather, indent=2) + "\n")


if __name__ == "__main__":
    main()
