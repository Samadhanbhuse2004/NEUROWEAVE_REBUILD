"""Persist role-specific assistant conversations.

Revision ID: 9bd7a4c1e2f0
Revises: 8c4f2d9a1b70
Create Date: 2026-12-13
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9bd7a4c1e2f0"
down_revision: Union[str, Sequence[str], None] = "8c4f2d9a1b70"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assistant_chat_messages",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("account_type", sa.String(length=20), nullable=False),
        sa.Column("speaker", sa.String(length=16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=True),
        sa.Column("model_status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_assistant_chat_messages_user_id",
        "assistant_chat_messages",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_assistant_chat_user_created",
        "assistant_chat_messages",
        ["user_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_assistant_chat_user_created", table_name="assistant_chat_messages")
    op.drop_index("ix_assistant_chat_messages_user_id", table_name="assistant_chat_messages")
    op.drop_table("assistant_chat_messages")
