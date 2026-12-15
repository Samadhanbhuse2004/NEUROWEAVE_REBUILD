from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


OrganizationRole = Literal["owner", "admin", "researcher", "technician", "reviewer"]
AssignableOrganizationRole = Literal["admin", "researcher", "technician", "reviewer"]


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Organization name must contain at least two characters")
        return value


class OrganizationMemberCreate(BaseModel):
    email: EmailStr
    role: AssignableOrganizationRole = "researcher"


class OrganizationMemberRead(BaseModel):
    user_id: int
    email: EmailStr
    role: OrganizationRole
    joined_at: datetime


class OrganizationRead(BaseModel):
    id: int
    name: str
    role: OrganizationRole
    member_count: int
    created_at: datetime


class WorkspaceMeRead(BaseModel):
    user_id: int
    email: EmailStr
    account_type: Literal["patient", "researcher"]
    organizations: list[OrganizationRead]


class AuditEventRead(BaseModel):
    id: int
    action: str
    resource_type: str
    resource_id: str | None
    details: dict
    created_at: datetime
