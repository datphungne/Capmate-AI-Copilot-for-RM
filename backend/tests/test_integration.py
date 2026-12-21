def test_health_and_portfolio(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    response = client.get("/api/portfolio")
    assert response.status_code == 200
    assert len(response.json()["smes"]) == 1


def test_sme_get_and_404(client):
    assert client.get("/api/smes/SME0001").status_code == 200
    assert client.get("/api/smes/MISSING").status_code == 404


def test_records_crud_persists(client):
    body = {"id": "n-1", "data": {"title": "Created"}}
    assert client.post("/api/records/notifications", json=body).status_code == 201
    assert client.get("/api/records/notifications/n-1").json()["title"] == "Created"
    assert client.post("/api/records/notifications", json=body).status_code == 409
    assert client.put("/api/records/notifications/n-1", json={"id": "n-1", "data": {"title": "Updated"}}).status_code == 200
    assert client.get("/api/records/notifications/n-1").json()["title"] == "Updated"
    assert client.delete("/api/records/notifications/n-1").status_code == 204
    assert client.get("/api/records/notifications/n-1").status_code == 404


def test_case_move_and_consent_revocation(client):
    assert client.post("/api/cases/SME0001/move", json={"state": "RELEASED"}).status_code == 409
    assert client.post("/api/cases/SME0001/move", json={"state": "INVESTIGATING"}).status_code == 200
    assert client.post("/api/consents/SME0001/revoke", json={"scope": "cic"}).status_code == 200
    assert client.get("/api/records/cases/SME0001").json()["state"] == "REVOKED"
    assert client.get("/api/state/cases").json()["data"]["byCase"]["SME0001"]["state"] == "REVOKED"


def test_intake_validation_and_creation(client):
    body = {"businessToken": "BIZ_7F3A", "scope": "m", "segment": "sme", "industry": "food", "needEstimateVnd": 1000000, "dueDate": "2026-12-30", "note": "Test"}
    assert client.post("/api/intakes", json={**body, "dueDate": "2026-99-99"}).status_code == 422
    response = client.post("/api/intakes", json=body)
    assert response.status_code == 201
    assert response.json()["caseId"] == "INT-0001"
    assert client.get("/api/records/intakes/INT-0001").status_code == 200


def test_state_revision_and_projection(client):
    data = {"byCase": {"SME0001": {"caseId": "SME0001", "state": "CLOSED"}}, "intakes": {}}
    assert client.put("/api/state/cases", json={"revision": 0, "data": data}).status_code == 200
    assert client.put("/api/state/cases", json={"revision": 0, "data": data}).status_code == 409
    assert client.get("/api/records/cases/SME0001").json()["state"] == "CLOSED"


def test_demo_login_is_verified_by_database(client):
    assert client.post("/api/auth/login", json={"email": "khoa.tran@capmate.vn", "password": "wrong"}).status_code == 401
    response = client.post("/api/auth/login", json={"email": "KHOA.TRAN@capmate.vn", "password": "TestOnly123"})
    assert response.status_code == 200
    assert response.json()["user"]["id"] == "RM_0412"
    accounts = client.get("/api/demo-accounts")
    assert accounts.status_code == 200
    assert accounts.json()[0]["email"] == "khoa.tran@capmate.vn"
    assert len(client.get("/api/demo-case-metadata").json()) == 4


def test_register_login_and_change_password(client):
    body = {"name": "New User", "email": "new@example.com", "branch": "Hà Nội", "role": "rm", "password": "Strong123"}
    response = client.post("/api/auth/register", json=body)
    assert response.status_code == 201
    assert client.post("/api/auth/register", json=body).status_code == 409
    assert client.post("/api/auth/login", json={"email": body["email"], "password": body["password"]}).status_code == 200
    assert client.post("/api/auth/change-password", json={"email": body["email"], "currentPassword": "wrong", "newPassword": "Better456"}).status_code == 401
    assert client.post("/api/auth/change-password", json={"email": body["email"], "currentPassword": "Strong123", "newPassword": "Better456"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": body["email"], "password": "Strong123"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": body["email"], "password": "Better456"}).status_code == 200


def test_password_reset_request_is_recorded(client):
    assert client.post("/api/auth/password-reset-request", json={"email": "bad"}).status_code == 422
    assert client.post("/api/auth/password-reset-request", json={"email": "khoa.tran@capmate.vn"}).status_code == 202
