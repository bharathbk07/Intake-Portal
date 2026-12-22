"""Veritas Architecture 4.0 — PostgreSQL 16 + pgvector Async Engine (SQLAlchemy 2.x + asyncpg).

Defines domain-owned schemas and lifecycle-managed connection pooling for
indepedently deployable FastAPI microservices:
- core         : intake, tracks, questions, requests, users, auth, audit
- integration  : MCP connections, sync checkpoints, source documents & permissions
- intelligence : applications, aliases, facts, citations, conflicts, gaps, profiles
- ai           : LiteLLM settings, model executions, token/cost logs, evaluations
- demo         : isolated Experience Lab sandboxes (never joined with enterprise schemas)
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Final

DOMAIN_SCHEMAS: Final[dict[str, str]] = {
    "core-business": "core",
    "integration-ingestion": "integration",
    "application-intelligence": "intelligence",
    "ai-processing": "ai",
    "experience-lab": "demo",
}


@dataclass(frozen=True, slots=True)
class PoolConfig:
    database_url: str
    service_name: str
    pool_size: int = 10
    max_overflow: int = 10
    pool_timeout_seconds: int = 10
    statement_timeout_ms: int = 15000
    pool_recycle_seconds: int = 1800


def create_async_session_factory(config: PoolConfig):
    """Initialize SQLAlchemy 2.x async engine with service-scoped `search_path`.

    Requires `sqlalchemy[asyncio]` and `asyncpg` installed (production/container profile).
    """
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

    schema = DOMAIN_SCHEMAS.get(config.service_name, "core")
    url = config.database_url
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)

    engine = create_async_engine(
        url,
        pool_size=config.pool_size,
        max_overflow=config.max_overflow,
        pool_timeout=config.pool_timeout_seconds,
        pool_recycle=config.pool_recycle_seconds,
        pool_pre_ping=True,
        connect_args={
            "server_settings": {
                "application_name": config.service_name,
                "search_path": f"{schema},public",
                "statement_timeout": str(config.statement_timeout_ms),
            }
        },
    )
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    return engine, factory


@asynccontextmanager
async def session_scope(factory) -> AsyncIterator[object]:
    """Transactional session scope with explicit rollback on exception."""
    async with factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
