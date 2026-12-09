"""Background simulation clock that advances only running runs."""

from __future__ import annotations

import threading
import time

from app.runtime.engine import Engine


class SimulationWorker(threading.Thread):
    def __init__(self, engine: Engine) -> None:
        super().__init__(name="reliefswarm-simulation", daemon=True)
        self.engine = engine
        self._stop_event = threading.Event()
        self._last_tick: dict[str, float] = {}

    def stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:
        while not self._stop_event.is_set():
            try:
                state = self.engine.get_state()
                if state is not None and state.status == "running":
                    interval = 1.0 / int(state.speed)
                    now = time.monotonic()
                    last = self._last_tick.get(state.run_id, 0.0)
                    if now - last >= interval:
                        self._last_tick[state.run_id] = now
                        self.engine.advance(state.run_id)
                else:
                    self._last_tick.clear()
            except Exception:
                # A background tick failure must not terminate the API process.
                time.sleep(0.2)
            time.sleep(0.05)
