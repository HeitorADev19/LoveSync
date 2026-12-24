from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection

from app.api.api_v1.api import api_router
from app.core.config import settings
from app.db.base import Base
from app.db.session import engine

app = FastAPI(title=settings.PROJECT_NAME, version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup_event() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(ensure_auth_columns)
        await conn.run_sync(ensure_memory_photo_column)
        await conn.run_sync(ensure_task_columns)
        await conn.run_sync(ensure_goal_created_at_column)


def ensure_auth_columns(connection: Connection) -> None:
    user_columns = {column["name"] for column in inspect(connection).get_columns("users")}
    if "username" not in user_columns:
        connection.execute(text("ALTER TABLE users ADD COLUMN username VARCHAR(50)"))
    connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username)"))

    couple_info = inspect(connection).get_columns("couples")
    couple_columns = {column["name"] for column in couple_info}
    name_column = next((column for column in couple_info if column["name"] == "name"), None)
    if (
        connection.dialect.name == "postgresql"
        and name_column
        and name_column["type"].length
        and name_column["type"].length < 513
    ):
        connection.execute(text("ALTER TABLE couples ALTER COLUMN name TYPE VARCHAR(513)"))
    if "invite_token_hash" not in couple_columns:
        connection.execute(text("ALTER TABLE couples ADD COLUMN invite_token_hash VARCHAR(64)"))
    if "invite_expires_at" not in couple_columns:
        connection.execute(text("ALTER TABLE couples ADD COLUMN invite_expires_at TIMESTAMP WITH TIME ZONE"))
    connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_couples_invite_token_hash ON couples (invite_token_hash)"))


def ensure_memory_photo_column(connection: Connection) -> None:
    memory_columns = {column["name"] for column in inspect(connection).get_columns("memories")}
    if "photo_data" not in memory_columns:
        connection.execute(text("ALTER TABLE memories ADD COLUMN photo_data TEXT"))


def ensure_task_columns(connection: Connection) -> None:
    task_columns = {column["name"] for column in inspect(connection).get_columns("tasks")}
    if "task_type" not in task_columns:
        connection.execute(text("ALTER TABLE tasks ADD COLUMN task_type VARCHAR(16) NOT NULL DEFAULT 'once'"))
    if "completed_on" not in task_columns:
        connection.execute(text("ALTER TABLE tasks ADD COLUMN completed_on DATE"))
    if "completed_at" not in task_columns:
        connection.execute(text("ALTER TABLE tasks ADD COLUMN completed_at TIMESTAMP WITH TIME ZONE"))
    if "expires_after_days" not in task_columns:
        connection.execute(text("ALTER TABLE tasks ADD COLUMN expires_after_days INTEGER"))


def ensure_goal_created_at_column(connection: Connection) -> None:
    goal_columns = {column["name"] for column in inspect(connection).get_columns("goals")}
    if "created_at" not in goal_columns:
        connection.execute(text("ALTER TABLE goals ADD COLUMN created_at TIMESTAMP"))
        connection.execute(text("UPDATE goals SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL"))


app.include_router(api_router, prefix="/api/v1")

@app.get("/")
async def root() -> dict:
    return {"message": "Couples planner backend is running"}
