import time

import pyotp

from account_kit.config import get_config
from account_kit.models import TrustedDevice, User
from tests.test_auth import _register


async def _approved_headers(api, email="pw@example.com", username="pwuser", password="Secret1!a"):
    user = await _register(api, email=email, username=username)
    async with api["sessions"]() as db:
        row = await db.get(User, user["id"])
        row.approval_status = "approved"
        await db.commit()
    logged = await api["client"].post("/api/auth/login", data={"username": username, "password": password})
    assert logged.status_code == 200, logged.text
    return user, {"Authorization": f"Bearer {logged.json()['access_token']}"}


async def test_change_password_without_email_code(api):
    user, headers = await _approved_headers(api)
    client = api["client"]
    changed = await client.post(
        "/api/auth/change-password",
        json={"old_password": "Secret1!a", "new_password": "Secret2!b"},
        headers=headers,
    )
    assert changed.status_code == 200, changed.text
    assert changed.json() == {"status": "success", "detail": "密码修改成功"}

    stale = await client.get("/api/auth/me", headers=headers)
    assert stale.status_code == 401

    old = await client.post("/api/auth/login", data={"username": "pwuser", "password": "Secret1!a", "force": "true"})
    assert old.status_code == 401
    fresh = await client.post("/api/auth/login", data={"username": "pwuser", "password": "Secret2!b", "force": "true"})
    assert fresh.status_code == 200, fresh.text
    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {fresh.json()['access_token']}"})
    assert me.status_code == 200
    assert me.json()["id"] == user["id"]


async def test_change_password_rejects_wrong_old_password(api):
    _, headers = await _approved_headers(api, email="wrong@example.com", username="wrongpw")
    bad = await api["client"].post(
        "/api/auth/change-password",
        json={"old_password": "nope", "new_password": "Secret2!b"},
        headers=headers,
    )
    assert bad.status_code == 400
    assert bad.json()["detail"] == "旧密码错误"


async def test_change_password_revokes_trusted_devices(api):
    user = await _register(api, email="mfa-pw@example.com", username="mfapw")
    async with api["sessions"]() as db:
        row = await db.get(User, user["id"])
        row.approval_status = "approved"
        await db.commit()
    client = api["client"]
    logged = await client.post("/api/auth/login", data={"username": "mfapw", "password": "Secret1!a"})
    headers = {"Authorization": f"Bearer {logged.json()['access_token']}"}
    setup = await client.post("/api/auth/2fa/setup", json={"password": "Secret1!a"}, headers=headers)
    totp = pyotp.TOTP(setup.json()["secret"])
    enabled = await client.post("/api/auth/2fa/enable", json={"code": totp.at(time.time() - 30)}, headers=headers)
    assert enabled.status_code == 200, enabled.text

    challenged = await client.post("/api/auth/login", data={"username": "mfapw", "password": "Secret1!a"})
    detail = challenged.json()["detail"]
    done = await client.post(
        "/api/auth/login/2fa",
        data={
            "challenge_token": detail["challenge_token"],
            "code": totp.now(),
            "force": "true",
            "trust_device": "true",
            "device_name": "lab",
        },
    )
    assert done.status_code == 200, done.text
    session = {"Authorization": f"Bearer {done.json()['access_token']}"}
    devices = await client.get("/api/auth/trusted-devices", headers=session)
    assert len(devices.json()["devices"]) == 1

    changed = await client.post(
        "/api/auth/change-password",
        json={"old_password": "Secret1!a", "new_password": "Secret9!i"},
        headers=session,
    )
    assert changed.status_code == 200, changed.text

    async with api["sessions"]() as db:
        from sqlalchemy import select

        rows = (
            await db.execute(
                select(TrustedDevice).where(
                    TrustedDevice.user_id == user["id"],
                    TrustedDevice.revoked_at.is_(None),
                )
            )
        ).scalars().all()
        assert rows == []

    again = await client.post("/api/auth/login", data={"username": "mfapw", "password": "Secret9!i"})
    assert again.status_code == 401
    assert again.json()["detail"]["code"] == "MFA_REQUIRED"


async def test_change_password_email_code_optional_flag(api):
    _, headers = await _approved_headers(api, email="flag@example.com", username="flagpw")
    client = api["client"]
    get_config().change_password_require_email_code = True
    missing = await client.post(
        "/api/auth/change-password",
        json={"old_password": "Secret1!a", "new_password": "Secret2!b"},
        headers=headers,
    )
    assert missing.status_code == 400

    sent = await client.post(
        "/api/auth/send-code",
        json={"email": "flag@example.com", "purpose": "change_password", "language": "zh"},
        headers=headers,
    )
    assert sent.status_code == 200, sent.text
    assert sent.json()["cooldown"] == 120 and sent.json()["expires_in"] == 300
    code = api["sent"][-1]["code"]
    ok = await client.post(
        "/api/auth/change-password",
        json={"old_password": "Secret1!a", "new_password": "Secret2!b", "code": code},
        headers=headers,
    )
    assert ok.status_code == 200, ok.text


async def test_change_password_calls_hook(api):
    called = []

    async def hook(db, user):
        called.append(str(user.id))

    get_config().on_password_changed = hook
    user, headers = await _approved_headers(api, email="hook@example.com", username="hookpw")
    res = await api["client"].post(
        "/api/auth/change-password",
        json={"old_password": "Secret1!a", "new_password": "Secret2!b"},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    assert called == [user["id"]]


async def test_patch_me_still_requires_email_code(api):
    _, headers = await _approved_headers(api, email="patch@example.com", username="patchpw")
    client = api["client"]
    missing = await client.patch(
        "/api/auth/me",
        json={"current_password": "Secret1!a", "new_password": "Secret2!b"},
        headers=headers,
    )
    assert missing.status_code == 400
    sent = await client.post(
        "/api/auth/send-code",
        json={"email": "patch@example.com", "purpose": "change_password"},
        headers=headers,
    )
    assert sent.status_code == 200, sent.text
    code = api["sent"][-1]["code"]
    ok = await client.patch(
        "/api/auth/me",
        json={"current_password": "Secret1!a", "new_password": "Secret2!b", "code": code},
        headers=headers,
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["access_token"]


async def _passwordless_headers(api, email="sso@example.com", username="ssouser"):
    from account_kit.service import complete_login_tokens, create_user

    async with api["sessions"]() as db:
        user = await create_user(db, get_config(), username=username, email=email)
        assert user.password_set is False
        uid = user.id
        _, body = await complete_login_tokens(db, get_config(), user)
    token = body["access_token"]
    return uid, {"Authorization": f"Bearer {token}"}


async def test_me_reports_password_set(api):
    _, headers = await _approved_headers(api, email="ps@example.com", username="psuser")
    me = await api["client"].get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["password_set"] is True


async def test_set_password_requires_email_code_not_old_password(api):
    uid, headers = await _passwordless_headers(api)
    client = api["client"]
    me = await client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200, me.text
    assert me.json()["password_set"] is False

    missing = await client.post("/api/auth/change-password", json={"new_password": "Secret2!b"}, headers=headers)
    assert missing.status_code == 400
    assert missing.json()["detail"]["code"] == "EMAIL_CODE_REQUIRED"

    sent = await client.post(
        "/api/auth/send-code",
        json={"email": "sso@example.com", "purpose": "change_password", "language": "zh"},
        headers=headers,
    )
    assert sent.status_code == 200, sent.text
    code = api["sent"][-1]["code"]
    ok = await client.post(
        "/api/auth/change-password",
        json={"old_password": "whatever", "new_password": "Secret2!b", "code": code},
        headers=headers,
    )
    assert ok.status_code == 200, ok.text
    async with api["sessions"]() as db:
        row = await db.get(User, uid)
        assert row.password_set is True
    fresh = await client.post("/api/auth/login", data={"username": "ssouser", "password": "Secret2!b", "force": "true"})
    assert fresh.status_code == 200, fresh.text
    me2 = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {fresh.json()['access_token']}"})
    assert me2.json()["password_set"] is True

    # Once set, the old password is required again.
    bad = await client.post(
        "/api/auth/change-password",
        json={"old_password": "nope", "new_password": "Secret3!c"},
        headers={"Authorization": f"Bearer {fresh.json()['access_token']}"},
    )
    assert bad.status_code == 400


async def test_reset_password_marks_password_set(api):
    uid, _ = await _passwordless_headers(api, email="rs@example.com", username="rsuser")
    client = api["client"]
    sent = await client.post("/api/auth/send-code", json={"email": "rs@example.com", "purpose": "reset_password", "language": "zh"})
    assert sent.status_code == 200, sent.text
    code = api["sent"][-1]["code"]
    reset = await client.post(
        "/api/auth/reset-password", json={"email": "rs@example.com", "code": code, "new_password": "Secret5!e"}
    )
    assert reset.status_code == 200, reset.text
    async with api["sessions"]() as db:
        row = await db.get(User, uid)
        assert row.password_set is True


async def test_create_user_explicit_password_defaults_set(api):
    from account_kit.service import create_user

    async with api["sessions"]() as db:
        user = await create_user(db, get_config(), username="hostmade", email="hm@example.com", password="Secret1!a")
        assert user.password_set is True
        other = await create_user(
            db, get_config(), username="hostmade2", email="hm2@example.com", password="Secret1!a", password_set=False
        )
        assert other.password_set is False


def test_upgrade_sql_0_5_1():
    from account_kit.schema_setup import upgrade_sql

    sql = upgrade_sql("0.5.1")
    assert "ADD COLUMN IF NOT EXISTS password_set BOOLEAN NOT NULL DEFAULT true" in sql
