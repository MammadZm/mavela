from pydantic import BaseModel, EmailStr, Field, model_validator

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
    password: str = Field(min_length=8, max_length=128)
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
