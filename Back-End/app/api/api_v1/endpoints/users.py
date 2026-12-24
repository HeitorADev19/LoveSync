import base64
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import qrcode
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db_session
from app.core.security import generate_invite_token, hash_invite_token
from app.crud import (
    count_couple_members,
    get_couple_display_name,
    create_expense,
    create_goal,
    create_memory,
    create_routine,
    create_task,
    delete_expense,
    delete_goal,
    delete_memory,
    delete_routine,
    delete_task,
    list_expenses,
    list_goals,
    list_memories,
    list_routines,
    list_tasks,
    update_task,
    get_user_by_email,
    get_user_by_username,
)
from app.db.models import Couple, TaskItem, User
from app.schemas import (
    CoupleRead,
    ExpenseCreate,
    ExpenseRead,
    GoalCreate,
    GoalRead,
    InviteCreateRequest,
    InviteCreated,
    MemoryCreate,
    MemoryRead,
    RoutineCreate,
    RoutineRead,
    TaskCreate,
    TaskRead,
    TaskUpdate,
    UserRead,
    UserUpdate,
)

router = APIRouter()


def task_read_data(task: TaskItem, today: date) -> TaskRead:
    completed = task.completed
    if task.task_type == "daily":
        completed = task.completed_on == today

    expires_at = None
    if task.task_type == "temporary" and task.completed_at and task.expires_after_days:
        completed_at = task.completed_at
        if completed_at.tzinfo is None:
            completed_at = completed_at.replace(tzinfo=timezone.utc)
        expires_at = completed_at + timedelta(days=task.expires_after_days)

    return TaskRead(
        id=task.id,
        title=task.title,
        completed=completed,
        task_type=task.task_type,
        expires_after_days=task.expires_after_days,
        expires_at=expires_at,
        created_at=task.created_at,
    )


@router.get("/me", response_model=UserRead)
async def read_current_user(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserRead)
async def update_current_user(
    payload: UserUpdate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    full_name = payload.full_name.strip()
    if not full_name:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Name cannot be empty")

    existing_user = await get_user_by_email(db, email=payload.email)
    if existing_user and existing_user.id != current_user.id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    if payload.username is not None:
        existing_username = await get_user_by_username(db, username=payload.username)
        if existing_username and existing_username.id != current_user.id:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already registered")
        current_user.username = payload.username

    current_user.full_name = full_name
    current_user.email = str(payload.email)
    couple = await db.get(Couple, current_user.couple_id)
    if couple:
        couple.name = await get_couple_display_name(db, couple.id) or full_name
    await db.commit()
    await db.refresh(current_user)
    return current_user


@router.get("/couple", response_model=CoupleRead)
async def read_couple(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    couple = await db.get(Couple, current_user.couple_id)
    if not couple:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared space not found")
    return {
        "id": couple.id,
        "name": await get_couple_display_name(db, couple.id) or couple.name,
        "member_count": await count_couple_members(db, couple.id),
    }


@router.post("/invite", response_model=InviteCreated)
async def create_invite(
    payload: InviteCreateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    couple = await db.get(Couple, current_user.couple_id)
    if not couple:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared space not found")
    if await count_couple_members(db, couple.id) >= 2:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This shared space already has two people")

    token = generate_invite_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
    frontend_parts = urlsplit(str(payload.frontend_url))
    origin = request.headers.get("origin")
    if origin:
        origin_parts = urlsplit(origin)
        if (frontend_parts.scheme, frontend_parts.netloc) != (origin_parts.scheme, origin_parts.netloc):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The invite link must use this app's address")
    query = dict(parse_qsl(frontend_parts.query, keep_blank_values=True))
    query["invite"] = token
    invite_url = urlunsplit(
        (frontend_parts.scheme, frontend_parts.netloc, frontend_parts.path or "/", urlencode(query), "")
    )
    qr_image = qrcode.make(invite_url)
    qr_buffer = BytesIO()
    qr_image.save(qr_buffer, format="PNG")
    qr_data = base64.b64encode(qr_buffer.getvalue()).decode("ascii")

    couple.invite_token_hash = hash_invite_token(token)
    couple.invite_expires_at = expires_at
    await db.commit()

    return {
        "invite_url": invite_url,
        "qr_code_data_url": f"data:image/png;base64,{qr_data}",
        "expires_at": expires_at,
    }


@router.post("/memories", response_model=MemoryRead)
async def add_memory(
    payload: MemoryCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    return await create_memory(
        db,
        title=payload.title,
        description=payload.description or "",
        couple_id=current_user.couple_id,
        photo_data=payload.photo_data,
    )


@router.get("/memories", response_model=list[MemoryRead])
async def get_memories(db: AsyncSession = Depends(get_db_session), current_user: User = Depends(get_current_user)):
    return await list_memories(db, couple_id=current_user.couple_id)


@router.delete("/memories/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_memory(
    memory_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    if not await delete_memory(db, memory_id=memory_id, couple_id=current_user.couple_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Memory not found")


@router.post("/goals", response_model=GoalRead)
async def add_goal(
    payload: GoalCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    return await create_goal(
        db,
        title=payload.title,
        description=payload.description or "",
        due_date=payload.due_date,
        couple_id=current_user.couple_id,
    )


@router.get("/goals", response_model=list[GoalRead])
async def get_goals(db: AsyncSession = Depends(get_db_session), current_user: User = Depends(get_current_user)):
    return await list_goals(db, couple_id=current_user.couple_id)


@router.delete("/goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_goal(
    goal_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    if not await delete_goal(db, goal_id=goal_id, couple_id=current_user.couple_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")


@router.post("/expenses", response_model=ExpenseRead)
async def add_expense(
    payload: ExpenseCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    return await create_expense(
        db,
        title=payload.title,
        amount=payload.amount,
        category=payload.category or "general",
        note=payload.note,
        couple_id=current_user.couple_id,
    )


@router.get("/expenses", response_model=list[ExpenseRead])
async def get_expenses(db: AsyncSession = Depends(get_db_session), current_user: User = Depends(get_current_user)):
    return await list_expenses(db, couple_id=current_user.couple_id)


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_expense(
    expense_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    if not await delete_expense(db, expense_id=expense_id, couple_id=current_user.couple_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")


@router.post("/routines", response_model=RoutineRead)
async def add_routine(
    payload: RoutineCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    return await create_routine(
        db,
        title=payload.title,
        description=payload.description,
        schedule=payload.schedule,
        couple_id=current_user.couple_id,
    )


@router.get("/routines", response_model=list[RoutineRead])
async def get_routines(db: AsyncSession = Depends(get_db_session), current_user: User = Depends(get_current_user)):
    return await list_routines(db, couple_id=current_user.couple_id)


@router.delete("/routines/{routine_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_routine(
    routine_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    if not await delete_routine(db, routine_id=routine_id, couple_id=current_user.couple_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routine not found")


@router.post("/tasks", response_model=TaskRead)
async def add_task(
    payload: TaskCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    task = await create_task(
        db,
        title=payload.title,
        couple_id=current_user.couple_id,
        task_type=payload.task_type,
        expires_after_days=payload.expires_after_days,
    )
    return task_read_data(task, datetime.now(timezone.utc).date())


@router.get("/tasks", response_model=list[TaskRead])
async def get_tasks(
    today: date | None = None,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    task_date = today or datetime.now(timezone.utc).date()
    tasks = await list_tasks(db, couple_id=current_user.couple_id)
    return [task_read_data(task, task_date) for task in tasks]


@router.patch("/tasks/{task_id}", response_model=TaskRead)
async def update_task_status(
    task_id: int,
    payload: TaskUpdate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    task_date = payload.today or datetime.now(timezone.utc).date()
    task = await update_task(
        db,
        task_id=task_id,
        couple_id=current_user.couple_id,
        completed=payload.completed,
        today=task_date,
    )
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return task_read_data(task, task_date)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_task(
    task_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    if not await delete_task(db, task_id=task_id, couple_id=current_user.couple_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
