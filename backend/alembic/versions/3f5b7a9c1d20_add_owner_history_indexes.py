"""Add per-user history indexes for file and analysis views.

Revision ID: 3f5b7a9c1d20
Revises: 2c7e9a1b4d60
Create Date: 2026-12-14
"""
from typing import Sequence, Union

from alembic import op


revision: str = "3f5b7a9c1d20"
down_revision: Union[str, Sequence[str], None] = "2c7e9a1b4d60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(
        "ix_file_assets_user_created",
        "file_assets",
        ["user_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_analyses_user_created",
        "analyses",
        ["user_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_analyses_user_created", table_name="analyses")
    op.drop_index("ix_file_assets_user_created", table_name="file_assets")
