"""Idempotent seed from the frontend snapshot and demo store fixtures."""
import ast
import json
import re
from pathlib import Path

from sqlalchemy import select

from app.core.database import Base, SessionLocal, engine
from app.models.entities import Product, Record, Sme, Snapshot, StoreState
from app.models.entities import Credential

ROOT = Path(__file__).resolve().parent
FRONT = ROOT.parent / "src"


def call_rows(path: Path, name: str):
    rows = []
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line.startswith(name + "("):
            continue
        text = line[len(name) + 1:].rstrip(",").removesuffix(")")
        text = re.sub(r"\bnull\b", "None", text)
        text = re.sub(r"\btrue\b", "True", text)
        text = re.sub(r"\bfalse\b", "False", text)
        for constant, value in {"SCHED": "system:scheduler-0600", "ORCH": "agent:orchestrator", "RM": "rm:RM_0412"}.items():
            text = text.replace(f", {constant}, ", f", {value!r}, ")
        try:
            rows.append(ast.literal_eval("(" + text + ",)"))
        except (SyntaxError, ValueError):
            pass
    return rows


def audit_seed():
    entries = []
    previous = "00000000"
    for time, actor, actor_kind, action, case_id, token, detail, trace, *consent in call_rows(FRONT / "data/audit.ts", "d"):
        seq = len(entries) + 1
        fields = [str(seq), previous, f"2026-12-03T{time}+07:00", actor, action, case_id or "", detail, trace]
        h = 0x811C9DC5
        for char in "|".join(fields):
            h = ((h ^ ord(char)) * 0x01000193) & 0xFFFFFFFF
        digest = f"{h:08x}"
        entries.append({"seq": seq, "ts": fields[2], "actor": actor, "actorKind": actor_kind, "action": action, "caseId": case_id, "businessToken": token, "detail": detail, "traceId": trace, "snapshotVersion": "snap-2026-12-03", "consentVersion": consent[0] if consent else "consent-v1", "prevHash": previous, "hash": digest})
        previous = digest
    return entries


def initial_states():
    cases = {}
    for id, status in [("SME0001", "PENDING_RM_REVIEW"), ("SME0009", "WAITING_FOR_CUSTOMER"), ("SME1091", "EVALUATING"), ("SME0007", "PENDING_RM_REVIEW")]:
        cases[id] = {"caseId": id, "state": status, "ticks": {}, "draftText": None, "edited": False, "rationale": "", "draftValid": True, "assignee": "Trần Minh Khoa", "notes": [], "history": [{"state": status, "at": "2026-12-03T06:00:00+07:00", "by": "system:scheduler-0600"}]}
    active = lambda id: {"caseId": id, "scopes": {"bank_statements": "ACTIVE", "e_invoices": "ACTIVE", "cic": "ACTIVE"}, "version": 1, "updatedAt": "2026-12-03T08:00:00+07:00"}
    consent = {id: active(id) for id in ("SME0009", "SME1091", "SME0007", "SME0001")}
    consent["SME0412"] = {"caseId": "SME0412", "scopes": {"bank_statements": "ACTIVE", "e_invoices": "ACTIVE", "cic": "REVOKED"}, "version": 2, "updatedAt": "2026-12-03T11:02:14+07:00"}
    notifications = []
    for row in call_rows(FRONT / "store/notificationStore.ts", "n"):
        if len(row) < 6:
            continue
        id, kind, case_id, title, body, at, *rest = row
        notifications.append({"id": id, "kind": kind, "caseId": case_id, "title": title, "body": body, "at": at, "read": rest[0] if rest else False, "href": f"/app/cases/{case_id}" if case_id in cases else "/app/audit" if case_id else None})
    return {
        "cases": {"byCase": cases, "intakes": {}},
        "consent": {"byCase": consent, "revocations": []},
        "advice-requests": {"byCase": {"SME0964": {"caseId": "SME0964", "token": "", "slot": "tomorrow_am", "topics": ["Cách không cần vay"], "note": "Tiền đang dư, muốn hỏi nên để thế nào cho hợp lý.", "at": "2026-12-17T07:40:00+07:00", "seen": False}}},
        "notifications": {"items": notifications},
        "audit": {"entries": audit_seed()},
        "auth": {"user": None, "role": None, "registered": [], "lastReset": None},
        "profile": {"overrides": {}, "sessions": [{"id": "sess-current", "device": "Trình duyệt này", "place": "Hà Nội, Việt Nam", "lastActive": "Đang hoạt động", "current": True}, {"id": "sess-laptop", "device": "Laptop công ty · Windows", "place": "Hà Nội, Việt Nam", "lastActive": "02/12/2026 17:48", "current": False}, {"id": "sess-phone", "device": "Điện thoại · Android", "place": "Hà Nội, Việt Nam", "lastActive": "01/12/2026 21:05", "current": False}], "passwordChangedAt": None},
        "prefs": {"sidebarCollapsed": False, "density": "comfortable", "landingRoute": None, "language": "vi", "notifications": {"dueSoon": True, "draftPending": True, "consentChange": True, "documentUploaded": True, "emailDigest": False}, "queuePresets": []},
    }


def seed():
    Base.metadata.create_all(bind=engine)
    portfolio = json.loads((ROOT / "app/portfolio.json").read_text())
    with SessionLocal.begin() as db:
        if not db.get(Snapshot, "portfolio"):
            db.add(Snapshot(name="portfolio", asof=portfolio["asof"]))
            db.flush()
        for sme in portfolio["smes"]:
            if not db.get(Sme, sme["id"]):
                db.add(Sme(id=sme["id"], snapshot_name="portfolio", data=sme))
        for product in portfolio["prods"]:
            id = product["ma_san_pham"]
            if not db.get(Product, id):
                db.add(Product(id=id, snapshot_name="portfolio", data=product))
        states = json.loads((ROOT / "app/seed_states.json").read_text())
        states["whatif"] = {"byCase": {}}
        for key, data in states.items():
            if not db.get(StoreState, key):
                db.add(StoreState(key=key, data=data, revision=0))
        for kind, values in [("cases", states["cases"]["byCase"]), ("consents", states["consent"]["byCase"]), ("advice-requests", states["advice-requests"]["byCase"]), ("notifications", {n["id"]: n for n in states["notifications"]["items"]}), ("audit", {str(a["seq"]): a for a in states["audit"]["entries"]})]:
            for id, data in values.items():
                if not db.get(Record, (kind, id)):
                    db.add(Record(kind=kind, id=id, data=data))
        demo_hashes = {row["email"]: row["password_hash"] for row in json.loads((ROOT / "app/demo_credentials.json").read_text())}
        for account in json.loads((ROOT / "app/demo_accounts.json").read_text()):
            if not db.get(Record, ("accounts", account["id"])):
                db.add(Record(kind="accounts", id=account["id"], data=account))
            if not db.get(Credential, account["email"]):
                db.add(Credential(email=account["email"], account_id=account["id"], password_hash=demo_hashes[account["email"]]))
        for case in json.loads((ROOT / "app/demo_case_metadata.json").read_text()):
            if not db.get(Record, ("demo-case-metadata", case["id"])):
                db.add(Record(kind="demo-case-metadata", id=case["id"], data=case))


if __name__ == "__main__":
    seed()
