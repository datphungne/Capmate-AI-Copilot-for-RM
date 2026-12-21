from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SmeIn(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: str = Field(pattern=r"^SME\d{4}$")
    sc: Literal["m", "v"]
    hkd: Literal[0, 1]
    cash: int = Field(ge=0)
    in26: list[int] = Field(min_length=26, max_length=26)
    out26: list[int] = Field(min_length=26, max_length=26)


class ProductIn(BaseModel):
    model_config = ConfigDict(extra="allow")
    ma_san_pham: str = Field(min_length=1)
    ten_san_pham: str = Field(min_length=1)


class RecordIn(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    data: dict[str, Any]


class StoreIn(BaseModel):
    data: dict[str, Any]
    revision: int | None = Field(default=None, ge=0)


class StoreOut(BaseModel):
    key: str
    revision: int
    data: dict[str, Any]


class ConsentChange(BaseModel):
    scope: Literal["bank_statements", "e_invoices", "cic"] | None = None


class CaseMove(BaseModel):
    state: Literal["DETECTED", "INVESTIGATING", "WAITING_FOR_CUSTOMER", "EVALUATING", "PENDING_RM_REVIEW", "APPROVED", "RELEASED", "RETURNED", "CLOSED", "REVOKED"]


class IntakeIn(BaseModel):
    businessToken: str = Field(pattern=r"^BIZ_[0-9A-F]{4}$")
    scope: Literal["m", "v"]
    segment: Literal["sme", "hkd"]
    industry: str = Field(min_length=1)
    needEstimateVnd: int = Field(gt=0)
    dueDate: str
    note: str = ""

    @field_validator("dueDate")
    @classmethod
    def valid_date(cls, value: str) -> str:
        from datetime import date
        date.fromisoformat(value)
        return value


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("Invalid email")
        return value


class RegisterIn(LoginIn):
    name: str = Field(min_length=2)
    branch: str = ""
    role: Literal["rm", "credit", "risk", "sme_owner", "hkd_owner"]

    @field_validator("password")
    @classmethod
    def password_strength(cls, value: str) -> str:
        if len(value) < 8 or not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
            raise ValueError("Password needs 8 characters, a letter, and a digit")
        return value


class ChangePasswordIn(BaseModel):
    email: str
    currentPassword: str
    newPassword: str

    @field_validator("newPassword")
    @classmethod
    def password_strength(cls, value: str) -> str:
        if len(value) < 8 or not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
            raise ValueError("Password needs 8 characters, a letter, and a digit")
        return value


class ResetRequestIn(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("Invalid email")
        return value
