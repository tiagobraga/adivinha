"""Allow cascading delete on draws when parent event is deleted.

Revision ID: 0006_draws_event_del_cascade
Revises: 0005_event_location
Create Date: 2026-12-13
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0006_draws_event_del_cascade"
down_revision: Union[str, None] = "0005_event_location"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_draw_mutation() RETURNS trigger AS $$
        BEGIN
          IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM events WHERE id = OLD.event_id) THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION 'Sorteios são imutáveis após realizados.';
        END;
        $$ LANGUAGE plpgsql;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_draw_mutation() RETURNS trigger AS $$
        BEGIN
          RAISE EXCEPTION 'Sorteios são imutáveis após realizados.';
        END;
        $$ LANGUAGE plpgsql;
        """
    )
