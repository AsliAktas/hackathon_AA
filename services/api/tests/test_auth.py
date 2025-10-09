import pytest
from fastapi.testclient import TestClient
from sqlitedict import SqliteDict

from app import main


@pytest.fixture(autouse=True)
def isolated_db(tmp_path):
    db_path = tmp_path / "demo.db"

    for table_name, attr in (
        ("users", "users"),
        ("user_email_index", "user_email_index"),
        ("xp_events", "xp_events"),
        ("scores", "scores"),
    ):
        store = getattr(main, attr)
        try:
            store.close()
        except Exception:
            pass
        setattr(main, attr, SqliteDict(str(db_path), tablename=table_name, autocommit=True))

    yield

    for attr in ("users", "user_email_index", "xp_events", "scores"):
        store = getattr(main, attr)
        try:
            store.close()
        except Exception:
            pass


def test_register_login_and_me_flow(isolated_db):
    client = TestClient(main.app)

    email = "user@example.com"
    password = "StrongPass123"

    register_resp = client.post(
        "/auth/register",
        json={"email": email, "password": password, "display_name": "Test Kullanıcı"},
    )
    assert register_resp.status_code == 201
    register_payload = register_resp.json()

    token = register_payload["access_token"]
    user_id = register_payload["user"]["user_id"]

    stored_user = main.users[user_id]
    assert stored_user["email"] == email.lower()
    assert stored_user["password_hash"] != password

    bad_login = client.post(
        "/auth/login",
        json={"email": email, "password": "WrongPass123"},
    )
    assert bad_login.status_code == 401

    login_resp = client.post(
        "/auth/login",
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200

    me_resp = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    me_payload = me_resp.json()
    assert me_payload["user"]["email"] == email.lower()
    assert me_payload["score"] == 0

    unauth_xp = client.post(
        "/xp",
        json={"user_id": user_id, "verb": "read", "amount": 10},
    )
    assert unauth_xp.status_code == 401

    xp_resp = client.post(
        "/xp",
        headers={"Authorization": f"Bearer {token}"},
        json={"user_id": user_id, "verb": "read", "amount": 10, "ref_id": "news:123"},
    )
    assert xp_resp.status_code == 200
    assert xp_resp.json()["new_score"] == 10

    dedup_resp = client.post(
        "/xp",
        headers={"Authorization": f"Bearer {token}"},
        json={"user_id": user_id, "verb": "read", "amount": 10, "ref_id": "news:123"},
    )
    assert dedup_resp.status_code == 200
    assert dedup_resp.json()["dedup"] is True

    leaderboard_resp = client.get("/leaderboard")
    assert leaderboard_resp.status_code == 200
    leaderboard = leaderboard_resp.json()["items"]
    assert leaderboard[0]["user_id"] == user_id
    assert leaderboard[0]["score"] == 10
