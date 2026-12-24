from datetime import date, datetime, timedelta, timezone
from typing import List, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select

from app.db.models import Couple, User, Memory, Goal, Expense, RoutineItem, TaskItem
from app.core.security import get_password_hash


async def get_user_by_email(db: AsyncSession, email: str) -> Optional[User]:
    result = await db.execute(select(User).where(User.email == email))
    return result.scalars().first()


async def get_user_by_username(db: AsyncSession, username: str) -> Optional[User]:
    result = await db.execute(select(User).where(User.username == username))
    return result.scalars().first()


async def get_user_by_login_identifier(db: AsyncSession, identifier: str) -> Optional[User]:
    user = await get_user_by_username(db, identifier.lower())
    if user:
        return user
    return await get_user_by_email(db, identifier)


async def get_couple_by_invite_hash(db: AsyncSession, token_hash: str) -> Optional[Couple]:
    result = await db.execute(select(Couple).where(Couple.invite_token_hash == token_hash))
    return result.scalars().first()


async def count_couple_members(db: AsyncSession, couple_id: int) -> int:
    result = await db.execute(select(func.count(User.id)).where(User.couple_id == couple_id))
    return result.scalar_one()


async def get_couple_display_name(db: AsyncSession, couple_id: int) -> str:
    result = await db.execute(
        select(User.full_name).where(User.couple_id == couple_id).order_by(User.id)
    )
    return " & ".join(name.strip() for name in result.scalars().all() if name.strip())


def is_invite_expired(expires_at: Optional[datetime]) -> bool:
    if expires_at is None:
        return True
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at <= datetime.now(timezone.utc)


async def get_user(db: AsyncSession, user_id: int) -> Optional[User]:
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalars().first()


async def create_couple(db: AsyncSession, name: str) -> Couple:
    couple = Couple(name=name)
    db.add(couple)
    await db.commit()
    await db.refresh(couple)
    return couple


async def create_user(
    db: AsyncSession,
    email: str,
    username: str,
    password: str,
    full_name: str,
    couple_id: int,
    commit: bool = True,
) -> User:
    user = User(
        email=email,
        username=username,
        full_name=full_name,
        hashed_password=get_password_hash(password),
        couple_id=couple_id,
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)
    if commit:
        await db.commit()
    return user


async def create_memory(
    db: AsyncSession,
    title: str,
    description: str,
    couple_id: int,
    photo_data: Optional[str] = None,
) -> Memory:
    memory = Memory(title=title, description=description, photo_data=photo_data, couple_id=couple_id)
    db.add(memory)
    await db.commit()
    await db.refresh(memory)
    return memory


async def create_goal(db: AsyncSession, title: str, description: str, due_date: Optional[datetime], couple_id: int) -> Goal:
    goal = Goal(title=title, description=description, due_date=due_date, couple_id=couple_id)
    db.add(goal)
    await db.commit()
    await db.refresh(goal)
    return goal


async def create_expense(db: AsyncSession, title: str, amount: float, category: str, note: Optional[str], couple_id: int) -> Expense:
    expense = Expense(title=title, amount=amount, category=category, note=note, couple_id=couple_id)
    db.add(expense)
    await db.commit()
    await db.refresh(expense)
    return expense


async def create_routine(db: AsyncSession, title: str, description: Optional[str], schedule: Optional[str], couple_id: int) -> RoutineItem:
    routine = RoutineItem(title=title, description=description, schedule=schedule, couple_id=couple_id)
    db.add(routine)
    await db.commit()
    await db.refresh(routine)
    return routine


async def list_memories(db: AsyncSession, couple_id: int) -> List[Memory]:
    result = await db.execute(select(Memory).where(Memory.couple_id == couple_id).order_by(Memory.created_at.desc()))
    return result.scalars().all()


async def list_goals(db: AsyncSession, couple_id: int) -> List[Goal]:
    result = await db.execute(select(Goal).where(Goal.couple_id == couple_id).order_by(Goal.id.desc()))
    return result.scalars().all()


async def list_expenses(db: AsyncSession, couple_id: int) -> List[Expense]:
    result = await db.execute(select(Expense).where(Expense.couple_id == couple_id).order_by(Expense.created_at.desc()))
    return result.scalars().all()


async def list_routines(db: AsyncSession, couple_id: int) -> List[RoutineItem]:
    result = await db.execute(select(RoutineItem).where(RoutineItem.couple_id == couple_id).order_by(RoutineItem.id.desc()))
    return result.scalars().all()


async def delete_memory(db: AsyncSession, memory_id: int, couple_id: int) -> bool:
    result = await db.execute(select(Memory).where(Memory.id == memory_id, Memory.couple_id == couple_id))
    memory = result.scalars().first()
    if not memory:
        return False
    await db.delete(memory)
    await db.commit()
    return True


async def delete_goal(db: AsyncSession, goal_id: int, couple_id: int) -> bool:
    result = await db.execute(select(Goal).where(Goal.id == goal_id, Goal.couple_id == couple_id))
    goal = result.scalars().first()
    if not goal:
        return False
    await db.delete(goal)
    await db.commit()
    return True


async def delete_expense(db: AsyncSession, expense_id: int, couple_id: int) -> bool:
    result = await db.execute(select(Expense).where(Expense.id == expense_id, Expense.couple_id == couple_id))
    expense = result.scalars().first()
    if not expense:
        return False
    await db.delete(expense)
    await db.commit()
    return True


async def delete_routine(db: AsyncSession, routine_id: int, couple_id: int) -> bool:
    result = await db.execute(select(RoutineItem).where(RoutineItem.id == routine_id, RoutineItem.couple_id == couple_id))
    routine = result.scalars().first()
    if not routine:
        return False
    await db.delete(routine)
    await db.commit()
    return True


async def create_task(
    db: AsyncSession,
    title: str,
    couple_id: int,
    task_type: str,
    expires_after_days: Optional[int],
) -> TaskItem:
    task = TaskItem(
        title=title,
        couple_id=couple_id,
        task_type=task_type,
        expires_after_days=expires_after_days,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)
    return task


async def list_tasks(db: AsyncSession, couple_id: int) -> List[TaskItem]:
    result = await db.execute(
        select(TaskItem)
        .where(TaskItem.couple_id == couple_id)
        .order_by(TaskItem.completed, TaskItem.created_at.desc())
    )
    tasks = result.scalars().all()
    now = datetime.now(timezone.utc)
    expired_ids = set()
    for task in tasks:
        if task.task_type != "temporary" or not task.completed or not task.completed_at or not task.expires_after_days:
            continue
        completed_at = task.completed_at
        if completed_at.tzinfo is None:
            completed_at = completed_at.replace(tzinfo=timezone.utc)
        if completed_at + timedelta(days=task.expires_after_days) <= now:
            await db.delete(task)
            expired_ids.add(task.id)
    if expired_ids:
        await db.commit()
    return [task for task in tasks if task.id not in expired_ids]


async def update_task(
    db: AsyncSession,
    task_id: int,
    couple_id: int,
    completed: bool,
    today: date,
) -> Optional[TaskItem]:
    result = await db.execute(select(TaskItem).where(TaskItem.id == task_id, TaskItem.couple_id == couple_id))
    task = result.scalars().first()
    if not task:
        return None
    task.completed = completed
    if task.task_type == "daily":
        task.completed_on = today if completed else None
    elif task.task_type == "temporary":
        task.completed_at = datetime.now(timezone.utc) if completed else None
    await db.commit()
    await db.refresh(task)
    return task


async def delete_task(db: AsyncSession, task_id: int, couple_id: int) -> bool:
    result = await db.execute(select(TaskItem).where(TaskItem.id == task_id, TaskItem.couple_id == couple_id))
    task = result.scalars().first()
    if not task:
        return False
    await db.delete(task)
    await db.commit()
    return True
