from sqlalchemy import ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Snapshot(Base):
    __tablename__ = "snapshots"
    name: Mapped[str] = mapped_column(String(40), primary_key=True)
    asof: Mapped[str] = mapped_column(String(10))


class Sme(Base):
    __tablename__ = "smes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    snapshot_name: Mapped[str] = mapped_column(ForeignKey("snapshots.name"), default="portfolio")
    data: Mapped[dict] = mapped_column(JSON)


class Product(Base):
    __tablename__ = "products"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    snapshot_name: Mapped[str] = mapped_column(ForeignKey("snapshots.name"), default="portfolio")
    data: Mapped[dict] = mapped_column(JSON)


class Record(Base):
    __tablename__ = "records"
    kind: Mapped[str] = mapped_column(String(40), primary_key=True)
    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)


class StoreState(Base):
    __tablename__ = "store_states"
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    revision: Mapped[int] = mapped_column(Integer, default=0)
    data: Mapped[dict] = mapped_column(JSON)


class Credential(Base):
    __tablename__ = "credentials"
    email: Mapped[str] = mapped_column(String(255), primary_key=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    account_id: Mapped[str] = mapped_column(String(100))
