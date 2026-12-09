import re
import uuid
from pydantic import BaseModel, ConfigDict, field_validator

_PHONE_RE = re.compile(r"^[+0-9][0-9+() -]{5,19}$")


class SiteContactPhoneCreate(BaseModel):
    label: str = "تماس با ما"
    phone_number: str

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str) -> str:
        value = value.strip()
        if not value or len(value) > 80:
            raise ValueError("عنوان شماره تلفن باید بین ۱ تا ۸۰ نویسه باشد")
        return value

    @field_validator("phone_number")
    @classmethod
    def clean_phone(cls, value: str) -> str:
        value = value.strip()
        if not _PHONE_RE.fullmatch(value):
            raise ValueError("شماره تلفن معتبر نیست")
        digits = re.sub(r"\D", "", value)
        if len(digits) < 7 or len(digits) > 15:
            raise ValueError("شماره تلفن باید بین ۷ تا ۱۵ رقم داشته باشد")
        return value


class SiteContactPhoneRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    label: str
    phone_number: str
    sort_order: int
