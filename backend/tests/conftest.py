from collections.abc import Iterator
from pathlib import Path

import pytest

from app.config import Settings
from app.db.store import Store
from app.runtime.engine import Engine


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        database_path=tmp_path / "reliefswarm.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=False,
    )


@pytest.fixture
def store(settings: Settings) -> Store:
    return Store(settings.database_path)


@pytest.fixture
def engine(settings: Settings, store: Store) -> Iterator[Engine]:
    yield Engine(settings, store)
