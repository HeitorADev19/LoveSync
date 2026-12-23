from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db_session
from app.core.security import create_access_token, hash_invite_token, verify_password
from app.crud import (
    count_couple_members,
    create_couple,
    create_user,
    get_couple_by_invite_hash,
    get_couple_display_name,
    get_user_by_email,
    get_user_by_login_identifier,
    get_user_by_username,
    is_invite_expired,
)
from app.db.models import Couple
from app.schemas import InviteRead, LoginRequest, Token, UserCreate

router = APIRouter()


@router.post("/signup", response_model=Token)
async def signup(data: UserCreate, db: AsyncSession = Depends(get_db_session)):
    full_name = data.full_name.strip()
    if not full_name:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Name cannot be empty")

    existing_user = await get_user_by_email(db, email=data.email)
    if existing_user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered")
    existing_username = await get_user_by_username(db, username=data.username)
    if existing_username:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already registered")

    invite_hash = None
    if data.invite_token:
        invite_hash = hash_invite_token(data.invite_token)
        couple = await get_couple_by_invite_hash(db, invite_hash)
        if not couple or is_invite_expired(couple.invite_expires_at):
            raise HTTPException(status_code=status.HTTP_410_GONE, detail="This invitation is invalid or expired")
        if await count_couple_members(db, couple.id) >= 2:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This shared space is full")

        claimed_invite = await db.execute(
            update(Couple)
            .where(Couple.id == couple.id, Couple.invite_token_hash == invite_hash)
            .values(invite_token_hash=None, invite_expires_at=None)
        )
        if claimed_invite.rowcount != 1:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This invitation has already been used")
    else:
        couple = await create_couple(db, name=full_name)

    user = await create_user(
        db,
        email=data.email,
        username=data.username,
        password=data.password,
        full_name=full_name,
        couple_id=couple.id,
        commit=invite_hash is None,
    )
    if invite_hash is not None:
        couple.name = await get_couple_display_name(db, couple.id)
        await db.commit()
    access_token = create_access_token(subject=str(user.id), expires_delta=timedelta(minutes=60))
    return {"access_token": access_token, "token_type": "bearer"}


@router.get("/invites/{token}", response_model=InviteRead)
async def read_invite(token: str, db: AsyncSession = Depends(get_db_session)):
    couple = await get_couple_by_invite_hash(db, hash_invite_token(token))
    if (
        not couple
        or is_invite_expired(couple.invite_expires_at)
        or await count_couple_members(db, couple.id) >= 2
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This invitation is invalid or expired")
    expires_at = couple.invite_expires_at
    if expires_at is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This invitation is invalid or expired")
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return {
        "couple_name": await get_couple_display_name(db, couple.id) or couple.name,
        "expires_at": expires_at,
    }


@router.post("/login", response_model=Token)
async def login(data: LoginRequest, db: AsyncSession = Depends(get_db_session)):
    user = await get_user_by_login_identifier(db, identifier=data.username)
    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = create_access_token(subject=str(user.id), expires_delta=timedelta(minutes=60))
    return {"access_token": access_token, "token_type": "bearer"}
