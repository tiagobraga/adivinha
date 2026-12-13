"""Allow participant without email or phone_e164.

Revision ID: 0004_optional_participant_contact
Revises: 0003_event_organizers
Create Date: 2026-12-13
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0004_optional_contact"
down_revision: Union[str, None] = "0003_event_organizers"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint("ck_participant_contact", "participants", type_="check")


def downgrade() -> None:
    op.create_check_constraint(
        "ck_participant_contact",
        "participants",
        "email IS NOT NULL OR phone_e164 IS NOT NULL",
    )
