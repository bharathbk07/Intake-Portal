"""Initial Alembic revision applying Veritas domain-owned PostgreSQL + pgvector schemas."""

from __future__ import annotations

from pathlib import Path

from alembic import op  # type: ignore[import-not-found]

revision = "0001_domain_schemas"
down_revision = None
branch_labels = None
depends_on = None

SQL_PATH = Path(__file__).resolve().parents[4] / "migrations" / "postgres" / "001_domain_schemas.sql"


def upgrade() -> None:
    sql_text = SQL_PATH.read_text(encoding="utf-8")
    op.execute(sql_text)


def downgrade() -> None:
    # Non-destructive by policy: manual approval required before dropping domain schemas.
    raise RuntimeError(
        "Downgrade blocked by migration safety policy. Restore from verified PostgreSQL backup."
    )
