"""Initial schema for Advinha?

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("email_verify_code_hash", sa.String(length=255), nullable=True),
        sa.Column("email_verify_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("email_verify_last_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("phone_e164", sa.String(length=24), nullable=True),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("code", sa.String(length=4), nullable=False),
        sa.Column("organizer_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("category", sa.String(length=24), server_default="FAMILIA", nullable=False),
        sa.Column("price_min_cents", sa.Integer(), nullable=True),
        sa.Column("price_max_cents", sa.Integer(), nullable=True),
        sa.Column("currency", sa.String(length=8), server_default="BRL", nullable=False),
        sa.Column("timezone", sa.String(length=64), server_default="America/Sao_Paulo", nullable=False),
        sa.Column("event_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("public_reveal_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("registration_mode", sa.String(length=24), nullable=False),
        sa.Column("registration_closes_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("forced_draw_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("party_state", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("is_archived", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organizer_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.CheckConstraint(
            "registration_mode != 'OPEN_REGISTRATION' OR "
            "(registration_closes_at IS NOT NULL AND registration_closes_at < event_at)",
            name="ck_open_reg_deadline",
        ),
        sa.CheckConstraint(
            "price_min_cents IS NULL OR price_max_cents IS NULL OR price_min_cents <= price_max_cents",
            name="ck_price_range",
        ),
        sa.UniqueConstraint("code", name="uq_events_code"),
    )
    op.create_index("ix_events_code", "events", ["code"], unique=True)
    op.create_index("ix_events_organizer_user_id", "events", ["organizer_user_id"])
    op.create_index("ix_events_status", "events", ["status"])

    op.create_table(
        "participants",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("display_name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("phone_e164", sa.String(length=24), nullable=True),
        sa.Column("access_code", sa.String(length=4), nullable=False),
        sa.Column("gift_hints", sa.Text(), server_default="", nullable=False),
        sa.Column("wishlist_items", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=False),
        sa.Column("clothing_size", sa.String(length=40), nullable=True),
        sa.Column("shoe_size", sa.String(length=24), nullable=True),
        sa.Column("avoid_gifts", sa.Text(), server_default="", nullable=False),
        sa.Column("hints_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("hints_notified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("pin_hash", sa.String(length=255), nullable=True),
        sa.Column("pin_failed_attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("pin_locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_hash", sa.String(length=255), nullable=True),
        sa.Column("otp_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("otp_last_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("code_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("event_id", "access_code", name="uq_event_access_code"),
        sa.CheckConstraint("email IS NOT NULL OR phone_e164 IS NOT NULL", name="ck_participant_contact"),
    )
    op.create_index("ix_participants_event_id", "participants", ["event_id"])
    op.create_index("ix_participants_user_id", "participants", ["user_id"])
    op.create_index(
        "uq_participant_event_email",
        "participants",
        ["event_id", sa.text("lower(email)")],
        unique=True,
        postgresql_where=sa.text("email IS NOT NULL"),
    )
    op.create_index(
        "uq_participant_event_phone",
        "participants",
        ["event_id", "phone_e164"],
        unique=True,
        postgresql_where=sa.text("phone_e164 IS NOT NULL"),
    )

    op.create_table(
        "draws",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("giver_participant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("receiver_participant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("drawn_by_mode", sa.String(length=24), nullable=False),
        sa.Column("drawn_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["giver_participant_id"], ["participants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["receiver_participant_id"], ["participants.id"], ondelete="CASCADE"),
        sa.CheckConstraint("giver_participant_id <> receiver_participant_id", name="ck_no_self_draw"),
        sa.UniqueConstraint("giver_participant_id", name="uq_draws_giver"),
        sa.UniqueConstraint("receiver_participant_id", name="uq_draws_receiver"),
    )
    op.create_index("ix_draws_event_id", "draws", ["event_id"])

    # Imutabilidade garantida em nível de banco de dados
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_draw_mutation() RETURNS trigger AS $$
        BEGIN
          RAISE EXCEPTION 'Sorteios são imutáveis após realizados.';
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_draws_immutable
        BEFORE UPDATE OR DELETE ON draws
        FOR EACH ROW EXECUTE FUNCTION prevent_draw_mutation();
        """
    )

    op.create_table(
        "secret_questions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("draw_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question_text", sa.String(length=500), nullable=False),
        sa.Column("answer_text", sa.String(length=500), nullable=True),
        sa.Column("asked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["draw_id"], ["draws.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_secret_questions_event_id", "secret_questions", ["event_id"])
    op.create_index("ix_secret_questions_draw_id", "secret_questions", ["draw_id"])

    op.create_table(
        "event_alerts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column("channels", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_event_alerts_event_id", "event_alerts", ["event_id"])
    op.create_index("ix_event_alerts_scheduled_for", "event_alerts", ["scheduled_for"])
    op.create_index("ix_event_alerts_status", "event_alerts", ["status"])

    op.create_table(
        "notification_outbox",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("participant_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("alert_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("priority", sa.SmallInteger(), server_default=sa.text("2"), nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("channel", sa.String(length=16), nullable=False),
        sa.Column("recipient", sa.String(length=255), nullable=False),
        sa.Column("subject", sa.String(length=255), nullable=True),
        sa.Column("body_text", sa.Text(), nullable=False),
        sa.Column("body_html", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["participant_id"], ["participants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["alert_id"], ["event_alerts.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("idempotency_key", name="uq_outbox_idempotency"),
    )
    op.create_index("ix_notification_outbox_event_id", "notification_outbox", ["event_id"])
    op.create_index("ix_notification_outbox_participant_id", "notification_outbox", ["participant_id"])
    op.create_index("ix_notification_outbox_status", "notification_outbox", ["status"])
    op.create_index("ix_notification_outbox_sent_at", "notification_outbox", ["sent_at"])
    op.create_index(
        "ix_outbox_pending_poll",
        "notification_outbox",
        ["status", "next_attempt_at", "priority", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_outbox_pending_poll", table_name="notification_outbox")
    op.drop_table("notification_outbox")
    op.drop_table("event_alerts")
    op.drop_table("secret_questions")
    op.execute("DROP TRIGGER IF EXISTS trg_draws_immutable ON draws;")
    op.execute("DROP FUNCTION IF EXISTS prevent_draw_mutation();")
    op.drop_table("draws")
    op.drop_table("participants")
    op.drop_table("events")
    op.drop_table("users")
