from pydantic import BaseModel, ConfigDict, Field


class CardDestinationUpdate(BaseModel):
    card_number: str | None = Field(default=None, min_length=16, max_length=20)
    owner_name: str | None = None
    bank_name: str | None = None
    is_active: bool | None = None


class GatewaySettingsBase(BaseModel):
    gateway_name: str = "sandbox"
    merchant_id: str | None = None
    callback_url: str | None = None
    is_sandbox: bool = True
    is_active: bool = True


class GatewaySettingsUpdate(GatewaySettingsBase):
    pass


class GatewaySettingsRead(GatewaySettingsBase):
    model_config = ConfigDict(from_attributes=True)
