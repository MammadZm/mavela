from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_admin
from app.models.site_setting import SiteSetting
from app.schemas.site_settings import SiteSettingsRead, SiteSettingsUpdate

router = APIRouter(tags=["site-settings"])


async def _get_row(db: AsyncSession) -> SiteSetting | None:
    return (await db.execute(select(SiteSetting).limit(1))).scalar_one_or_none()


@router.get("/site-settings", response_model=SiteSettingsRead)
async def public_site_settings(db: AsyncSession = Depends(get_db)):
    """اطلاعات تماس برای فوتر؛ عمومی است و فقط همین سه مقدار را برمی‌گرداند."""
    row = await _get_row(db)
    return row if row else SiteSettingsRead()


@router.get("/admin/site-settings", response_model=SiteSettingsRead)
async def admin_get_site_settings(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    row = await _get_row(db)
    return row if row else SiteSettingsRead()


@router.put("/admin/site-settings", response_model=SiteSettingsRead)
async def admin_update_site_settings(
    payload: SiteSettingsUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    row = await _get_row(db)
    if row is None:
        row = SiteSetting()
        db.add(row)
    row.contact_email = str(payload.contact_email).lower() if payload.contact_email else None
    row.instagram = payload.instagram
    row.telegram = payload.telegram
    await db.commit()
    await db.refresh(row)
    return row
