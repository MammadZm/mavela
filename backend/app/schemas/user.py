import uuid
from datetime import datetime
import re
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from app.core.enums import UserRole

class UserBase(BaseModel):
    full_name: str
    email: EmailStr | None = None
    phone_number: str | None = None
    address: str | None = None
    province: str | None = None
    city: str | None = None
    postal_code: str | None = None

class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=128)

class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone_number: str | None = None
    address: str | None = Field(default=None, max_length=500)
    province: str | None = Field(default=None, max_length=100)
    city: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)

class UserRead(UserBase):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    role: UserRole
    is_active: bool
    phone_verified_at: datetime | None = None
    created_at: datetime


class AdminUserUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr | None = None
    phone_number: str | None = Field(default=None, max_length=20)
    address: str | None = Field(default=None, max_length=500)
    province: str | None = Field(default=None, max_length=100)
    city: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=10)
    role: UserRole
    is_active: bool
    password: str | None = Field(default=None, min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def validate_password_policy(cls, value: str | None) -> str | None:
        if value is not None:
            if not re.search(r"[0-9]", value):
                raise ValueError("رمز عبور باید حداقل یک عدد انگلیسی داشته باشد")
            if not re.search(r"[!@#$%^&*()_+\-=]", value):
                raise ValueError("رمز عبور باید حداقل یک نماد داشته باشد")
        return value
