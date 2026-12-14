"""Track completion of first-time workspace selection.

Revision ID: 2c7e9a1b4d60
Revises: 4b1a8f0c2d77
Create Date: 2026-12-14
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "2c7e9a1b4d60"
down_revision: Union[str, Sequence[str], None] = "4b1a8f0c2d77"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Existing accounts are considered onboarded; only newly created accounts
    # must complete the Patient / Researcher selection.
    op.add_column(
        "users",
        sa.Column(
            "onboarding_completed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )
    with op.batch_alter_table("users") as batch_op:
        batch_op.alter_column("onboarding_completed", server_default=sa.false())


def downgrade() -> None:
    op.drop_column("users", "onboarding_completed")
