import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://capmate_test:capmate_test_only@localhost:5433/capmate_test",
)
url = make_url(TEST_DATABASE_URL)
if url.get_backend_name() != "postgresql":
    raise RuntimeError("Integration tests require PostgreSQL")
if not url.database or not url.database.endswith("_test"):
    raise RuntimeError("TEST_DATABASE_URL must target a dedicated *_test database")

# The app's startup table creation must point at the same isolated test database.
os.environ["DATABASE_URL"] = TEST_DATABASE_URL

from app.core.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.entities import Product, Record, Sme, Snapshot, StoreState  # noqa: E402
from app.models.entities import Credential  # noqa: E402
from app.core.security import hash_password  # noqa: E402


@pytest.fixture(scope="session")
def test_engine():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    Base.metadata.create_all(engine)
    yield engine
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def client(test_engine):
    # API requests may commit, but the outer transaction rolls back after each test.
    connection = test_engine.connect()
    transaction = connection.begin()
    session_factory = sessionmaker(bind=connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
    fixture = json.loads((Path(__file__).parents[1] / "app/portfolio.json").read_text())
    with session_factory.begin() as db:
        db.add(Snapshot(name="portfolio", asof=fixture["asof"]))
        db.flush()
        db.add(Sme(id=fixture["smes"][0]["id"], snapshot_name="portfolio", data=fixture["smes"][0]))
        db.add(Product(id=fixture["prods"][0]["ma_san_pham"], snapshot_name="portfolio", data=fixture["prods"][0]))
        db.add(StoreState(key="cases", data={"byCase": {}, "intakes": {}}, revision=0))
        db.add(Record(kind="cases", id="SME0001", data={"caseId": "SME0001", "state": "DETECTED", "history": []}))
        db.add(Record(kind="consents", id="SME0001", data={"caseId": "SME0001", "scopes": {"bank_statements": "ACTIVE", "e_invoices": "ACTIVE", "cic": "ACTIVE"}, "version": 1}))
        db.add(Record(kind="accounts", id="RM_0412", data={"id": "RM_0412", "role": "rm", "name": "Trần Minh Khoa", "email": "khoa.tran@capmate.vn", "title": "RM", "branch": "Hà Nội", "businessCaseId": None, "businessToken": None, "demo": True}))
        db.add(Credential(email="khoa.tran@capmate.vn", account_id="RM_0412", password_hash=hash_password("TestOnly123")))
        for metadata in json.loads((Path(__file__).parents[1] / "app/demo_case_metadata.json").read_text()):
            db.add(Record(kind="demo-case-metadata", id=metadata["id"], data=metadata))

    def override():
        with session_factory() as db:
            yield db

    app.dependency_overrides[get_db] = override
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        transaction.rollback()
        connection.close()
