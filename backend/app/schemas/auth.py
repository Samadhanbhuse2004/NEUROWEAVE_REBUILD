from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=1024)
    account_type: Literal["patient", "researcher"] = "patient"


class AccountTypeUpdate(BaseModel):
    account_type: Literal["patient", "researcher"]


class UserRead(BaseModel):
    id: int
    email: EmailStr
    account_type: Literal["patient", "researcher"] = "patient"
    onboarding_completed: bool = True
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(max_length=1024)


class SessionResponse(BaseModel):
    user: UserRead
    csrf_token: str


class CsrfTokenResponse(BaseModel):
    csrf_token: str
