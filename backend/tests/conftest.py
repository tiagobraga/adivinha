import os
import subprocess
import sys
from pathlib import Path

os.environ["IS_TESTING"] = "true"

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from app.config import get_settings
from app.database import get_engine, get_session_factory, reset_engine_cache
from app.main import app
from app.security import rate_limiter


@pytest.fixture(scope="session", autouse=True)
def migrate_test_database():
    get_settings.cache_clear()
    reset_engine_cache()
    backend_dir = Path(__file__).resolve().parents[1]
    res = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=str(backend_dir),
        capture_output=True,
        text=True,
    )
    if res.returncode != 0:
        raise RuntimeError(f"Alembic upgrade failed:\n{res.stdout}\n{res.stderr}")
    yield


@pytest_asyncio.fixture(autouse=True)
async def clean_state():
    rate_limiter.clear()
    engine = get_engine()
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "TRUNCATE TABLE notification_outbox, event_alerts, secret_questions, "
                "draws, participants, event_organizers, events, users RESTART IDENTITY CASCADE"
            )
        )
    yield


@pytest_asyncio.fixture
async def db_session():
    factory = get_session_factory()
    async with factory() as session:
        yield session


@pytest_asyncio.fixture
async def client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
