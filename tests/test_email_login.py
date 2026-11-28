"""Login accepts username or email (same lookup as bind-existing)."""

import time
from datetime import datetime, timezone

import pyotp
import pytest

from account_kit.bind_target import lookup_bind_user, verify_bind_target
from account_kit.config import get_config
from account_kit.i18n import AccountError
from account_kit.models import User, UserTierAssignment
from account_kit.otp import normalize_email
from account_kit.security import hash_password, verify_password
from account_kit.seed import default_role, default_tier
from account_kit.service import _DUMMY_PASSWORD_HASH, get_user_by_email, login_user_tokens, resolve_login_user
from tests.helpers import TEST_PASSWORD, approved_user, make_admin
from tests.test_auth import _register

WEAK = "secret1"
OTHER = "Other9!x"


class _Req:
    def __init__(self, ip="127.0.0.1"):
        self.client = type("client", (), {"host": ip})()
        self.headers = {}


async def _insert_user(api, username, email, password=TEST_PASSWORD, **kwargs):
    async with api["sessions"]() as db:
        role = await default_role(db)
        now = datetime.now(timezone.utc)
        user = User(
            username=username,
            email=normalize_email(email),
            hashed_password=hash_password(password),
            role=role.code,
            is_admin=kwargs.get("is_admin", False),
            is_active=kwargs.get("is_active", True),
            password_set=kwargs.get("password_set", True),
            password_must_change=kwargs.get("password_must_change", False),
            approval_status=kwargs.get("approval_status", "approved"),
            approved_at=now,
        )
        db.add(user)
        await db.flush()
        tier = await default_tier(db)
        db.add(UserTierAssignment(user_id=user.id, tier_code=tier.code))
        await db.commit()
        await db.refresh(user)
        return user


async def _login(api, username, password=TEST_PASSWORD, headers=None, **extra):
    data = {"username": username, "password": password, "force": "true"}
    data.update(extra)
    return await api["client"].post("/api/auth/login", data=data, headers=headers or {})


def _assert_invalid_credentials(res, *, locale="zh"):
    assert res.status_code == 401, res.text
    body = res.json()
    assert body.get("code") == "INVALID_CREDENTIALS"
    detail = body.get("detail")
    text = f"{detail.get('message', '')} {detail}" if isinstance(detail, dict) else f"{detail} {body}"
    assert "邮箱" not in text
    assert "email" not in text.lower()
    expected = "Incorrect username or password" if locale == "en" else "用户名或密码错误"
    if isinstance(detail, str):
        assert detail == expected


async def test_username_exact_email_casefold(api):
    await approved_user(api, "alice", email="alice@example.com", login=False)
    ok = await _login(api, "alice")
    assert ok.status_code == 200, ok.text
    assert ok.json()["access_token"]
    _assert_invalid_credentials(await _login(api, "Alice"))
    assert (await _login(api, "alice@example.com")).status_code == 200
    assert (await _login(api, "Alice@Example.com")).status_code == 200


async def test_invalid_credentials_email_paths_keep_copy(api):
    await approved_user(api, "alice", email="alice@example.com", login=False)
    await _insert_user(api, "bob", "bob@example.com", OTHER)
    cases = (
        ("nobody@example.com", TEST_PASSWORD, "zh"),
        ("alice@example.com", "wrong-pass", "zh"),
        ("alice@example.com", OTHER, "zh"),
        ("not-alice@example.com", TEST_PASSWORD, "zh"),
        ("alice@example.com", "wrong-pass", "en"),
        ("nobody@example.com", TEST_PASSWORD, "en"),
    )
    for ident, password, locale in cases:
        headers = {"X-Locale": "en"} if locale == "en" else {}
        res = await _login(api, ident, password, headers=headers)
        _assert_invalid_credentials(res, locale=locale)


async def test_legacy_at_username_fallback(api):
    user = await _insert_user(api, "old@name", "legacy-old@example.com")
    async with api["sessions"]() as db:
        assert await get_user_by_email(db, "old@name") is None
        found = await resolve_login_user(db, "old@name")
        assert found is not None and found.id == user.id
    assert (await _login(api, "old@name")).status_code == 200
    assert (await _login(api, "legacy-old@example.com")).status_code == 200
    _assert_invalid_credentials(await _login(api, "old@name.example"))


async def test_email_wins_over_legacy_at_username(api):
    owner, _ = await approved_user(api, "alice", email="clash@example.com", login=False)
    other = await _insert_user(api, "clash@example.com", "other-clash@example.com")
    async with api["sessions"]() as db:
        found = await resolve_login_user(db, "clash@example.com")
        assert str(found.id) == str(owner["id"])
        assert found.username == "alice"
    logged = await _login(api, "clash@example.com")
    assert logged.status_code == 200, logged.text
    me = await api["client"].get(
        "/api/auth/me", headers={"Authorization": f"Bearer {logged.json()['access_token']}"}
    )
    assert me.json()["username"] == "alice"
    assert me.json()["id"] != str(other.id)


async def test_resolve_login_user_empty_and_bind_wrapper(api):
    await approved_user(api, "alice", email="alice@example.com", login=False)
    async with api["sessions"]() as db:
        assert await resolve_login_user(db, "") is None
        assert await resolve_login_user(db, "   ") is None
        assert await lookup_bind_user(db, "") is None
        by_email = await resolve_login_user(db, " alice@example.com ")
        by_bind = await lookup_bind_user(db, "Alice@Example.com")
        assert by_email.id == by_bind.id
        assert by_email.username == "alice"


async def test_email_login_pending_rejected_disabled_match_username(api):
    user = await _register(api, email="st@example.com", username="stuser")
    pending_name = await _login(api, "stuser")
    pending_email = await _login(api, "st@example.com")
    assert pending_name.status_code == pending_email.status_code == 403
    assert pending_name.json()["code"] == pending_email.json()["code"] == "ACCOUNT_PENDING"

    async with api["sessions"]() as db:
        row = await db.get(User, user["id"])
        row.approval_status = "rejected"
        row.approval_reason = "材料不全"
        await db.commit()
    rej_name = await _login(api, "stuser")
    rej_email = await _login(api, "st@example.com")
    assert rej_name.status_code == rej_email.status_code == 403
    assert rej_name.json()["code"] == rej_email.json()["code"] == "ACCOUNT_REJECTED"

    async with api["sessions"]() as db:
        row = await db.get(User, user["id"])
        row.approval_status = "approved"
        row.approval_reason = None
        row.is_active = False
        await db.commit()
    off_name = await _login(api, "stuser")
    off_email = await _login(api, "st@example.com")
    assert off_name.status_code == off_email.status_code == 403
    assert off_name.json()["code"] == off_email.json()["code"] == "USER_DISABLED"


async def test_email_login_marks_password_must_change(api):
    await _insert_user(api, "oldweak", "oldweak@example.com", WEAK)
    by_name = await _login(api, "oldweak", WEAK)
    assert by_name.status_code == 200, by_name.text
    me_name = await api["client"].get(
        "/api/auth/me", headers={"Authorization": f"Bearer {by_name.json()['access_token']}"}
    )
    assert me_name.json()["password_must_change"] is True

    await _insert_user(api, "oldweak2", "oldweak2@example.com", WEAK)
    by_email = await _login(api, "oldweak2@example.com", WEAK)
    assert by_email.status_code == 200, by_email.text
    me_email = await api["client"].get(
        "/api/auth/me", headers={"Authorization": f"Bearer {by_email.json()['access_token']}"}
    )
    assert me_email.json()["password_must_change"] is True


async def test_email_login_triggers_2fa(api):
    _user, body = await approved_user(api, "mfaemail", email="mfaemail@example.com")
    headers = {"Authorization": f"Bearer {body['access_token']}"}
    client = api["client"]
    setup = await client.post("/api/auth/2fa/setup", json={"password": TEST_PASSWORD}, headers=headers)
    assert setup.status_code == 200, setup.text
    totp = pyotp.TOTP(setup.json()["secret"])
    enabled = await client.post(
        "/api/auth/2fa/enable", json={"code": totp.at(time.time() - 30)}, headers=headers
    )
    assert enabled.status_code == 200, enabled.text

    by_name = await _login(api, "mfaemail")
    by_email = await _login(api, "mfaemail@example.com")
    assert by_name.status_code == by_email.status_code == 401
    assert by_name.json()["detail"]["code"] == by_email.json()["detail"]["code"] == "MFA_REQUIRED"
    done = await client.post(
        "/api/auth/login/2fa",
        data={
            "challenge_token": by_email.json()["detail"]["challenge_token"],
            "code": totp.now(),
            "force": "true",
        },
    )
    assert done.status_code == 200, done.text


async def test_admin_email_login_requires_captcha(api):
    await make_admin(api, "mailadmin")
    await approved_user(api, "plain", email="plain@example.com", login=False)
    cfg = get_config()
    cfg.captcha_verifier = lambda captcha_id, captcha_code: captcha_code == "OK"
    cfg.admin_login_captcha_always = True
    need = await _login(api, "mailadmin@example.com")
    assert need.status_code == 428, need.text
    assert need.json()["code"] == "CAPTCHA_REQUIRED"
    ok_plain = await _login(api, "plain@example.com")
    assert ok_plain.status_code == 200, ok_plain.text
    ok_admin = await _login(api, "mailadmin@example.com", captcha_id="a", captcha_code="OK")
    assert ok_admin.status_code == 200, ok_admin.text


async def test_admin_email_login_rate_limit(api):
    await make_admin(api, "mailadmin")
    await approved_user(api, "plain", email="plain@example.com", login=False)
    get_config().admin_login_rate_limit_user = 2
    first = await _login(api, "mailadmin@example.com", "wrong")
    assert first.status_code == 401
    second = await _login(api, "mailadmin@example.com", "wrong")
    assert second.status_code == 401
    third = await _login(api, "mailadmin@example.com", "wrong")
    assert third.status_code == 429, third.text
    assert third.json()["code"] == "RATE_LIMITED"
    for _ in range(4):
        res = await _login(api, "plain@example.com", "wrong")
        assert res.status_code == 401


async def test_lockout_accumulates_across_username_and_email(api):
    await approved_user(api, "lockme", email="lockme@example.com", login=False)
    api["config"].login_lockout_attempts = 3
    api["config"].login_lockout_seconds = 900
    assert (await _login(api, "lockme", "wrong")).status_code == 401
    assert (await _login(api, "lockme@example.com", "wrong")).status_code == 401
    third = await _login(api, "Lockme@Example.com", "wrong")
    assert third.status_code == 429, third.text
    assert third.json()["code"] == "ACCOUNT_LOCKED"
    still = await _login(api, "lockme", TEST_PASSWORD)
    assert still.status_code == 429
    assert still.json()["code"] == "ACCOUNT_LOCKED"


async def test_dummy_bcrypt_missing_user_and_wrong_password(api, monkeypatch):
    seen = []
    real = verify_password

    def wrapped(plain, hashed):
        seen.append(hashed)
        return real(plain, hashed)

    monkeypatch.setattr("account_kit.service.verify_password", wrapped)
    await approved_user(api, "alice", email="alice@example.com", login=False)
    await _login(api, "ghost")
    assert seen[-1] == _DUMMY_PASSWORD_HASH
    await _login(api, "nobody@example.com")
    assert seen[-1] == _DUMMY_PASSWORD_HASH
    await _login(api, "alice@example.com", "wrong")
    assert seen[-1] != _DUMMY_PASSWORD_HASH
    await _login(api, "alice", "wrong")
    assert seen[-1] != _DUMMY_PASSWORD_HASH


async def test_before_login_receives_raw_input(api):
    seen = []

    async def hook(_request, username):
        seen.append(username)

    api["config"].before_login = hook
    await approved_user(api, "alice", email="alice@example.com", login=False)
    res = await api["client"].post(
        "/api/auth/login",
        data={"username": " Alice@Example.com ", "password": TEST_PASSWORD, "force": "true"},
    )
    assert res.status_code == 200, res.text
    assert seen == [" Alice@Example.com "]


async def test_login_user_tokens_accepts_email(api):
    user, _ = await approved_user(api, "tokalice", email="tokalice@example.com", login=False)
    async with api["sessions"]() as db:
        found, body = await login_user_tokens(
            db, get_config(), username="TokAlice@Example.com", password=TEST_PASSWORD, force=True
        )
        assert str(found.id) == str(user["id"])
        assert body["access_token"]


async def test_bind_existing_email_and_legacy_at_username(api):
    user, _ = await approved_user(api, "btemail2", email="Bind.Me2@example.com", login=False)
    req = _Req()
    async with api["sessions"]() as db:
        found = await verify_bind_target(
            db, get_config(), req, username="bind.me2@example.com", password=TEST_PASSWORD
        )
        assert str(found.id) == str(user["id"])

    legacy = await _insert_user(api, "bind@old", "bind-old@example.com")
    async with api["sessions"]() as db:
        bound = await verify_bind_target(db, get_config(), req, username="bind@old", password=TEST_PASSWORD)
        assert str(bound.id) == str(legacy.id)
        with pytest.raises(AccountError) as missing:
            await verify_bind_target(db, get_config(), req, username="ghost@old", password=TEST_PASSWORD)
        assert missing.value.kit_code == "INVALID_CREDENTIALS"
