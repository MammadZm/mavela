import re
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator

_HANDLE_RE = re.compile(r"^[A-Za-z0-9._]{1,64}$")


def _clean_handle(value):
    if value is None:
        return None
    value = str(value).strip()
    if not value:
        return None
    if value.lower().startswith(("http://", "https://")) or "/" in value:
        raw = value if "://" in value else "https://" + value
        value = urlparse(raw).path.strip("/").split("/")[0]
    value = value.lstrip("@").strip()
    if not value:
        return None
    if not _HANDLE_RE.fullmatch(value):
        raise ValueError("آیدی فقط می‌تواند شامل حروف انگلیسی، عدد، نقطه و _ باشد")
    return value


class SiteSettingsRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    contact_email: str | None = None
    instagram: str | None = None
    telegram: str | None = None


class SiteSettingsUpdate(BaseModel):
    contact_email: EmailStr | None = None
    instagram: str | None = None
    telegram: str | None = None

    @field_validator("contact_email", mode="before")
    @classmethod
    def _empty_email(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("instagram", "telegram", mode="before")
    @classmethod
    def _handles(cls, value):
        return _clean_handle(value)
