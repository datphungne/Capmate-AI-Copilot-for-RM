from datetime import datetime, timezone
import json
from pathlib import Path
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import Credential, Product, Record, Sme, Snapshot, StoreState
from app.schemas.entities import CaseMove, ChangePasswordIn, ConsentChange, IntakeIn, LoginIn, ProductIn, RecordIn, RegisterIn, ResetRequestIn, SmeIn, StoreIn, StoreOut
from app.core.security import hash_password, verify_password
from app.services.logic import SCOPES, can_move

router = APIRouter(prefix="/api")
KINDS = {"cases", "intakes", "consents", "advice-requests", "notifications", "audit", "profiles", "preferences"}
STORES = {"cases", "consent", "advice-requests", "notifications", "audit", "profile", "prefs", "whatif"}
PRODUCT_ORDER = {p["ma_san_pham"]: i for i, p in enumerate(json.loads((Path(__file__).parents[1] / "portfolio.json").read_text())["prods"])}


def ordered_products(db: Session):
    return [r.data for r in sorted(db.scalars(select(Product)).all(), key=lambda r: PRODUCT_ORDER.get(r.id, 999))]


def must_get(db: Session, model, key):
    item = db.get(model, key)
    if item is None:
        raise HTTPException(404, "Record not found")
    return item


def sync_record(db: Session, kind: str, id: str, data: dict | None):
    mapping = {"cases": ("cases", "byCase"), "intakes": ("cases", "intakes"), "consents": ("consent", "byCase"), "advice-requests": ("advice-requests", "byCase"), "notifications": ("notifications", "items"), "audit": ("audit", "entries"), "profiles": ("profile", "overrides")}
    if kind not in mapping:
        return
    key, field = mapping[kind]
    state = db.get(StoreState, key)
    if not state:
        return
    current = dict(state.data)
    if isinstance(current.get(field), list):
        values = [v for v in current[field] if str(v.get("id", v.get("seq"))) != id]
        if data is not None:
            values.append(data)
        current[field] = values
    else:
        values = dict(current.get(field, {}))
        if data is None:
            values.pop(id, None)
        else:
            values[id] = data
        current[field] = values
    state.data = current
    state.revision += 1


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(Snapshot.name).limit(1))
    return {"status": "ok"}


@router.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    credential = db.get(Credential, body.email)
    if not credential or not verify_password(body.password, credential.password_hash):
        raise HTTPException(401, "Email hoặc mật khẩu không đúng")
    account = db.get(Record, ("accounts", credential.account_id))
    if not account:
        raise HTTPException(401, "Email hoặc mật khẩu không đúng")
    return {"user": account.data}


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if db.get(Credential, body.email):
        raise HTTPException(409, "Email này đã có tài khoản")
    account_id = f"U_{uuid.uuid4().hex[:8].upper()}"
    account = {"id": account_id, "role": body.role, "name": body.name.strip(), "email": body.email, "title": body.branch.strip() or "Thành viên mới", "branch": body.branch.strip(), "businessCaseId": None, "businessToken": None, "demo": False}
    db.add(Record(kind="accounts", id=account_id, data=account))
    db.add(Credential(email=body.email, account_id=account_id, password_hash=hash_password(body.password)))
    db.commit()
    return {"user": account}


@router.post("/auth/change-password")
def change_password(body: ChangePasswordIn, db: Session = Depends(get_db)):
    credential = db.get(Credential, body.email.strip().lower())
    if not credential or not verify_password(body.currentPassword, credential.password_hash):
        raise HTTPException(401, "Mật khẩu hiện tại không đúng")
    if body.currentPassword == body.newPassword:
        raise HTTPException(422, "Mật khẩu mới cần khác mật khẩu hiện tại")
    credential.password_hash = hash_password(body.newPassword)
    db.commit()
    return {"status": "ok"}


@router.post("/auth/password-reset-request", status_code=202)
def password_reset_request(body: ResetRequestIn, db: Session = Depends(get_db)):
    db.add(Record(kind="password-reset-requests", id=uuid.uuid4().hex, data={"email": body.email, "at": datetime.now(timezone.utc).isoformat()}))
    db.commit()
    return {"status": "recorded"}


@router.get("/portfolio")
def portfolio(db: Session = Depends(get_db)):
    snapshot = must_get(db, Snapshot, "portfolio")
    return {"asof": snapshot.asof, "smes": [r.data for r in db.scalars(select(Sme).order_by(Sme.id))], "prods": ordered_products(db)}


@router.get("/demo-snapshot")
def demo_snapshot(db: Session = Depends(get_db)):
    portfolio = must_get(db, Snapshot, "portfolio")
    ids = ("SME0009", "SME1091", "SME0007", "SME0001")
    return {"asof": portfolio.asof, "smes": [db.get(Sme, id).data for id in ids], "prods": ordered_products(db)}


@router.get("/smes")
def list_smes(limit: int = Query(100, ge=1, le=1350), offset: int = Query(0, ge=0), db: Session = Depends(get_db)):
    return [r.data for r in db.scalars(select(Sme).order_by(Sme.id).offset(offset).limit(limit))]


@router.get("/smes/{id}")
def get_sme(id: str, db: Session = Depends(get_db)):
    return must_get(db, Sme, id).data


@router.put("/smes/{id}")
def put_sme(id: str, body: SmeIn, db: Session = Depends(get_db)):
    if id != body.id:
        raise HTTPException(422, "ID mismatch")
    item = must_get(db, Sme, id)
    item.data = body.model_dump()
    db.commit()
    return item.data


@router.get("/products")
def products(db: Session = Depends(get_db)):
    return ordered_products(db)


@router.get("/demo-accounts")
def demo_accounts(db: Session = Depends(get_db)):
    return [r.data for r in db.scalars(select(Record).where(Record.kind == "accounts")) if r.data.get("demo")]


@router.get("/demo-case-metadata")
def demo_case_metadata(db: Session = Depends(get_db)):
    ids = ("SME0009", "SME1091", "SME0007", "SME0001")
    return [must_get(db, Record, ("demo-case-metadata", id)).data for id in ids]


@router.get("/products/{id}")
def product(id: str, db: Session = Depends(get_db)):
    return must_get(db, Product, id).data


@router.put("/products/{id}")
def put_product(id: str, body: ProductIn, db: Session = Depends(get_db)):
    if id != body.ma_san_pham:
        raise HTTPException(422, "ID mismatch")
    item = must_get(db, Product, id)
    item.data = body.model_dump()
    db.commit()
    return item.data


@router.get("/records/{kind}")
def list_records(kind: str, db: Session = Depends(get_db)):
    if kind not in KINDS:
        raise HTTPException(404, "Unknown resource")
    return [{"id": r.id, "data": r.data} for r in db.scalars(select(Record).where(Record.kind == kind).order_by(Record.id))]


@router.get("/records/{kind}/{id}")
def get_record(kind: str, id: str, db: Session = Depends(get_db)):
    if kind not in KINDS:
        raise HTTPException(404, "Unknown resource")
    return must_get(db, Record, (kind, id)).data


@router.post("/records/{kind}", status_code=201)
def create_record(kind: str, body: RecordIn, db: Session = Depends(get_db)):
    if kind not in KINDS:
        raise HTTPException(404, "Unknown resource")
    if db.get(Record, (kind, body.id)):
        raise HTTPException(409, "Record already exists")
    db.add(Record(kind=kind, id=body.id, data=body.data))
    sync_record(db, kind, body.id, body.data)
    db.commit()
    return body.data


@router.put("/records/{kind}/{id}")
def put_record(kind: str, id: str, body: RecordIn, db: Session = Depends(get_db)):
    if kind not in KINDS:
        raise HTTPException(404, "Unknown resource")
    if id != body.id:
        raise HTTPException(422, "ID mismatch")
    item = must_get(db, Record, (kind, id))
    item.data = body.data
    sync_record(db, kind, id, body.data)
    db.commit()
    return item.data


@router.delete("/records/{kind}/{id}", status_code=204)
def delete_record(kind: str, id: str, db: Session = Depends(get_db)):
    if kind not in KINDS:
        raise HTTPException(404, "Unknown resource")
    item = must_get(db, Record, (kind, id))
    db.delete(item)
    sync_record(db, kind, id, None)
    db.commit()
    return Response(status_code=204)


@router.get("/state/{key}", response_model=StoreOut)
def get_state(key: str, db: Session = Depends(get_db)):
    if key not in STORES:
        raise HTTPException(404, "Unknown state")
    return must_get(db, StoreState, key)


@router.put("/state/{key}", response_model=StoreOut)
def put_state(key: str, body: StoreIn, db: Session = Depends(get_db)):
    if key not in STORES:
        raise HTTPException(404, "Unknown state")
    item = must_get(db, StoreState, key)
    if body.revision is not None and body.revision != item.revision:
        raise HTTPException(409, "State revision conflict")
    item.data = body.data
    item.revision += 1
    projection = {"cases": [("cases", "byCase"), ("intakes", "intakes")], "consent": [("consents", "byCase")], "advice-requests": [("advice-requests", "byCase")], "notifications": [("notifications", "items")], "audit": [("audit", "entries")], "profile": [("profiles", "overrides")]}
    for kind, field in projection.get(key, []):
        values = body.data.get(field, {})
        pairs = [(str(v.get("id", v.get("seq", v.get("user", {}).get("id", i)))), v) for i, v in enumerate(values)] if isinstance(values, list) else list(values.items())
        for existing in db.scalars(select(Record).where(Record.kind == kind)):
            db.delete(existing)
        db.flush()
        db.add_all(Record(kind=kind, id=id, data=value) for id, value in pairs)
    db.commit()
    return item


@router.post("/cases/{id}/move")
def move_case(id: str, body: CaseMove, db: Session = Depends(get_db)):
    item = must_get(db, Record, ("cases", id))
    consent = db.get(Record, ("consents", id))
    if not can_move(item.data["state"], body.state, consent.data if consent else None):
        raise HTTPException(409, "Transition is not allowed or consent is inactive")
    item.data = {**item.data, "state": body.state, "history": [*item.data.get("history", []), {"state": body.state, "at": datetime.now(timezone.utc).isoformat(), "by": "api"}]}
    sync_record(db, "cases", id, item.data)
    db.commit()
    return item.data


def _change_consent(id: str, body: ConsentChange, value: str, db: Session):
    item = db.get(Record, ("consents", id))
    if item is None:
        item = Record(kind="consents", id=id, data={"caseId": id, "scopes": {scope: "NONE" for scope in SCOPES}, "version": 0, "updatedAt": ""})
        db.add(item)
    scopes = dict(item.data["scopes"])
    for scope in (body.scope,) if body.scope else SCOPES:
        scopes[scope] = value
    item.data = {**item.data, "scopes": scopes, "version": item.data["version"] + 1, "updatedAt": datetime.now(timezone.utc).isoformat()}
    sync_record(db, "consents", id, item.data)
    if value == "REVOKED":
        case = db.get(Record, ("cases", id))
        if case and case.data.get("state") != "RELEASED":
            case.data = {**case.data, "state": "REVOKED", "draftValid": False}
            sync_record(db, "cases", id, case.data)
    db.commit()
    return item.data


@router.post("/consents/{id}/grant")
def grant_consent(id: str, body: ConsentChange, db: Session = Depends(get_db)):
    return _change_consent(id, body, "ACTIVE", db)


@router.post("/consents/{id}/revoke")
def revoke_consent(id: str, body: ConsentChange, db: Session = Depends(get_db)):
    return _change_consent(id, body, "REVOKED", db)


@router.post("/intakes", status_code=201)
def create_intake(body: IntakeIn, db: Session = Depends(get_db)):
    existing = [int(r.id.removeprefix("INT-")) for r in db.scalars(select(Record).where(Record.kind == "intakes")) if r.id.startswith("INT-")]
    id = f"INT-{max(existing, default=0) + 1:04d}"
    data = {**body.model_dump(), "caseId": id, "createdAt": datetime.now(timezone.utc).isoformat(), "createdBy": "api"}
    db.add(Record(kind="intakes", id=id, data=data))
    case = {"caseId": id, "state": "DETECTED", "ticks": {}, "draftText": None, "edited": False, "rationale": "", "draftValid": True, "assignee": None, "notes": [], "history": []}
    db.add(Record(kind="cases", id=id, data=case))
    sync_record(db, "intakes", id, data)
    sync_record(db, "cases", id, case)
    db.commit()
    return data
