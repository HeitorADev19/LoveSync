import base64
import binascii
import re
from datetime import date, datetime
from typing import Literal, Optional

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
    full_name: str = Field(min_length=1, max_length=255)
    invite_token: Optional[str] = Field(default=None, min_length=32, max_length=128)

    @field_validator("username", mode="before")
    @classmethod
    def normalize_username(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("full_name", mode="before")
    @classmethod
    def normalize_full_name(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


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
    photo_data: Optional[str] = Field(default=None, max_length=4_194_400)

    @field_validator("photo_data")
    @classmethod
    def validate_photo_data(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        match = re.fullmatch(r"data:image/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})", value)
        if not match:
            raise ValueError("A foto precisa ser JPEG, PNG ou WebP válida.")
        try:
            base64.b64decode(match.group(1), validate=True)
        except binascii.Error as error:
            raise ValueError("A foto enviada está inválida.") from error
        return value


class MemoryRead(BaseModel):
    id: int
    title: str
    description: Optional[str]
    photo_data: Optional[str] = None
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
    created_at: Optional[datetime] = None

    class Config:
        orm_mode = True


class ExpenseCreate(BaseModel):
    title: str
    amount: float
    category: Optional[str] = Field(default="general", max_length=120)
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


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    task_type: Literal["once", "daily", "temporary"] = "once"
    expires_after_days: Optional[int] = Field(default=None, ge=1, le=3650)

    @field_validator("title", mode="before")
    @classmethod
    def normalize_title(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_expiration(self) -> "TaskCreate":
        if self.task_type == "temporary" and self.expires_after_days is None:
            raise ValueError("Temporary tasks need an expiration period.")
        if self.task_type != "temporary" and self.expires_after_days is not None:
            raise ValueError("Only temporary tasks can have an expiration period.")
        return self


class TaskUpdate(BaseModel):
    completed: bool
    today: Optional[date] = None


class TaskRead(BaseModel):
    id: int
    title: str
    completed: bool
    task_type: Literal["once", "daily", "temporary"]
    expires_after_days: Optional[int] = None
    expires_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        orm_mode = True
