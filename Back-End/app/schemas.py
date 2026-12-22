from datetime import datetime
from typing import Optional

from pydantic import AnyHttpUrl, BaseModel, EmailStr, Field, field_validator, model_validator


class Token(BaseModel):
    access_token: str
    token_type: str


class TokenPayload(BaseModel):
    sub: Optional[str] = None
    exp: Optional[int] = None


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=255)
    password: str


class UserCreate(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str
    full_name: str
    couple_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    invite_token: Optional[str] = Field(default=None, min_length=32, max_length=128)

    @field_validator("username", mode="before")
    @classmethod
    def normalize_username(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_couple_setup(self) -> "UserCreate":
        if bool(self.couple_name) == bool(self.invite_token):
            raise ValueError("Provide either a couple name or an invitation token")
        return self


class UserUpdate(BaseModel):
    email: EmailStr = Field(max_length=255)
    username: Optional[str] = Field(default=None, min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")
    full_name: str = Field(min_length=1, max_length=255)

    @field_validator("username", mode="before")
    @classmethod
    def normalize_username(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class UserRead(BaseModel):
    id: int
    email: EmailStr
    username: Optional[str] = None
    full_name: str
    couple_id: int
    is_active: bool

    class Config:
        orm_mode = True


class CoupleRead(BaseModel):
    id: int
    name: str
    member_count: int


class InviteCreateRequest(BaseModel):
    frontend_url: AnyHttpUrl


class InviteCreated(BaseModel):
    invite_url: str
    qr_code_data_url: str
    expires_at: datetime


class InviteRead(BaseModel):
    couple_name: str
    expires_at: datetime


class MemoryCreate(BaseModel):
    title: str
    description: Optional[str] = None


class MemoryRead(BaseModel):
    id: int
    title: str
    description: Optional[str]
    created_at: datetime

    class Config:
        orm_mode = True


class GoalCreate(BaseModel):
    title: str
    description: Optional[str] = None
    due_date: Optional[datetime] = None


class GoalRead(BaseModel):
    id: int
    title: str
    description: Optional[str]
    completed: bool
    due_date: Optional[datetime]

    class Config:
        orm_mode = True


class ExpenseCreate(BaseModel):
    title: str
    amount: float
    category: Optional[str] = "general"
    note: Optional[str] = None


class ExpenseRead(BaseModel):
    id: int
    title: str
    amount: float
    category: str
    note: Optional[str]
    created_at: datetime

    class Config:
        orm_mode = True


class RoutineCreate(BaseModel):
    title: str
    description: Optional[str] = None
    schedule: Optional[str] = None


class RoutineRead(BaseModel):
    id: int
    title: str
    description: Optional[str]
    schedule: Optional[str]
    active: bool

    class Config:
        orm_mode = True
