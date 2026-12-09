import re
from pydantic import BaseModel, EmailStr, Field, model_validator, field_validator

class LoginRequest(BaseModel):
    # ایمیل برای سازگاری ورود مدیران قدیمی حفظ شده است.
    email: EmailStr | None = None
    phone_number: str | None = None
    password: str = Field(min_length=1, max_length=128)

    @model_validator(mode="after")
    def require_identifier(self):
        if not self.email and not self.phone_number:
            raise ValueError("شماره موبایل یا ایمیل الزامی است")
        return self

class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    phone_number: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def validate_password_policy(cls, value: str) -> str:
        if not re.search(r"[0-9]", value):
            raise ValueError("رمز عبور باید حداقل یک عدد انگلیسی داشته باشد")
        if not re.search(r"[!@#$%^&*()_+\-=]", value):
            raise ValueError("رمز عبور باید حداقل یک نماد داشته باشد")
        return value

    address: str = Field(min_length=8, max_length=500)
    province: str = Field(min_length=2, max_length=100)
    city: str = Field(min_length=2, max_length=100)
    postal_code: str = Field(min_length=10, max_length=10, pattern=r"^\d{10}$")

class OTPRequest(BaseModel):
    phone_number: str = Field(min_length=10, max_length=20)

class OTPVerifyRequest(BaseModel):
    phone_number: str = Field(min_length=10, max_length=20)
    code: str = Field(min_length=6, max_length=6)

class OTPRequestResponse(BaseModel):
    message: str

class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def validate_password_policy(cls, value: str) -> str:
        if not re.search(r"[0-9]", value):
            raise ValueError("رمز عبور باید حداقل یک عدد انگلیسی داشته باشد")
        if not re.search(r"[!@#$%^&*()_+\-=]", value):
            raise ValueError("رمز عبور باید حداقل یک نماد داشته باشد")
        return value
