from sqlalchemy import Boolean, Column, Date, DateTime, Float, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import relationship

from app.db.base import Base


class Couple(Base):
    __tablename__ = "couples"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(513), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    invite_token_hash = Column(String(64), unique=True, index=True, nullable=True)
    invite_expires_at = Column(DateTime(timezone=True), nullable=True)

    users = relationship("User", back_populates="couple", cascade="all, delete")
    memories = relationship("Memory", back_populates="couple", cascade="all, delete")
    goals = relationship("Goal", back_populates="couple", cascade="all, delete")
    expenses = relationship("Expense", back_populates="couple", cascade="all, delete")
    routines = relationship("RoutineItem", back_populates="couple", cascade="all, delete")
    todo_items = relationship("TaskItem", back_populates="couple", cascade="all, delete")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    username = Column(String(50), nullable=True)
    full_name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True)
    couple_id = Column(Integer, ForeignKey("couples.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    couple = relationship("Couple", back_populates="users")

    __table_args__ = (Index("ix_users_username", "username", unique=True),)


class Memory(Base):
    __tablename__ = "memories"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text)
    photo_data = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    couple_id = Column(Integer, ForeignKey("couples.id"), nullable=False)

    couple = relationship("Couple", back_populates="memories")


class Goal(Base):
    __tablename__ = "goals"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text)
    completed = Column(Boolean, default=False)
    due_date = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    couple_id = Column(Integer, ForeignKey("couples.id"), nullable=False)

    couple = relationship("Couple", back_populates="goals")


class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    amount = Column(Float, nullable=False)
    category = Column(String(120), default="general")
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    couple_id = Column(Integer, ForeignKey("couples.id"), nullable=False)

    couple = relationship("Couple", back_populates="expenses")


class RoutineItem(Base):
    __tablename__ = "routines"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    schedule = Column(String(120), nullable=True)
    active = Column(Boolean, default=True)
    couple_id = Column(Integer, ForeignKey("couples.id"), nullable=False)

    couple = relationship("Couple", back_populates="routines")


class TaskItem(Base):
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(120), nullable=False)
    completed = Column(Boolean, default=False, nullable=False)
    task_type = Column(String(16), default="once", nullable=False)
    completed_on = Column(Date, nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    expires_after_days = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    couple_id = Column(Integer, ForeignKey("couples.id"), nullable=False)

    couple = relationship("Couple", back_populates="todo_items")
