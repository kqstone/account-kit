"""0.8.0 username charset, password complexity, and password_must_change."""

from datetime import datetime, timezone

import pytest
from jose import jwt

from account_kit.admin_setup import AdminSetupError, ensure_admin
from account_kit.config import AccountKitConfig, get_config
from account_kit.i18n import AccountError
from account_kit.models import User, UserTierAssignment
from account_kit.security import hash_password
from account_kit.seed import default_role, default_tier
from account_kit.service import (
    assert_password,
    assert_username,
    complete_login_tokens,
    create_user,
    password_meets_policy,
)
from tests.helpers import TEST_PASSWORD, approved_user, bearer
from tests.test_auth import _register

WEAK = "secret1"
OK = TEST_PASSWORD  # Secret1!a
OK2 = "Abcd123!"


def _cfg(**kwargs) -> AccountKitConfig:
    base = dict(jwt_secret="test-secret")
    base.update(kwargs)
    return AccountKitConfig(**base)


def _code(exc: AccountError) -> str:
    return exc.kit_code


def test_assert_username_charset_and_length():
    cfg = _cfg()
    assert assert_username(cfg, "alice_01") == "alice_01"
    assert assert_username(cfg, "A.b-c_9") == "A.b-c_9"
    assert assert_username(cfg, "abc") == "abc"
    assert assert_username(cfg, "a" * 50) == "a" * 50
    for raw in ("", "  ", "ab", "a" * 51, "用户", "a b", ".abc", "_abc", "-abc", "ab!", "ab@c", "😀abc"):
        with pytest.raises(AccountError) as caught:
            assert_username(cfg, raw)
        assert _code(caught.value) == "USERNAME_INVALID"


def test_assert_username_reserved_whole_word_case_insensitive():
    cfg = _cfg(reserved_usernames=("system", "Admin"))
    with pytest.raises(AccountError) as caught:
        assert_username(cfg, "SYSTEM")
    assert _code(caught.value) == "USERNAME_RESERVED"
    with pytest.raises(AccountError) as caught:
        assert_username(cfg, "admin")
    assert _code(caught.value) == "USERNAME_RESERVED"
    assert assert_username(cfg, "systemuser") == "systemuser"


def test_assert_username_admin_like_compact_and_root():
    cfg = _cfg(forbid_admin_like_usernames=True)
    for raw in ("admin", "Admin", "admin123", "my_admin", "ad-min", "root", "Root", "root123", "r-oot", "xxroot", "groot", "rooter", "chadmin"):
        with pytest.raises(AccountError) as caught:
            assert_username(cfg, raw)
        assert _code(caught.value) == "USERNAME_ADMIN_LIKE", raw
    assert assert_username(cfg, "admiral") == "admiral"
    assert assert_username(cfg, "systemic") == "systemic"
    assert assert_username(cfg, "systemuser") == "systemuser"
    assert assert_username(cfg, "alice_01") == "alice_01"
    off = _cfg(forbid_admin_like_usernames=False)
    assert assert_username(off, "admin") == "admin"
    assert assert_username(off, "root") == "root"


def test_assert_password_length_before_complexity():
    cfg = _cfg()
    with pytest.raises(AccountError) as short:
        assert_password(cfg, WEAK)
    assert _code(short.value) == "PASSWORD_TOO_SHORT"
    assert short.value.kit_params["min"] == 8
    assert "8" in short.value.detail
    with pytest.raises(AccountError) as letters:
        assert_password(cfg, "abcdefgh")
    assert _code(letters.value) == "PASSWORD_TOO_WEAK"
    with pytest.raises(AccountError) as digits:
        assert_password(cfg, "abcd1234")
    assert _code(digits.value) == "PASSWORD_TOO_WEAK"
    assert_password(cfg, "abcd123!")
    assert_password(cfg, OK2)
    assert_password(cfg, OK)
    with pytest.raises(AccountError) as long:
        assert_password(cfg, ("A1!" * 25))  # 75 bytes
    assert _code(long.value) == "PASSWORD_TOO_LONG"
    mixed_long = "A1!" + ("x" * 70)  # 73 bytes, has all classes
    with pytest.raises(AccountError) as long2:
        assert_password(cfg, mixed_long)
    assert _code(long2.value) == "PASSWORD_TOO_LONG"
    assert password_meets_policy(cfg, OK) is True
    assert password_meets_policy(cfg, WEAK) is False


def test_assert_password_complexity_flags_and_admin_min():
    cfg = _cfg(password_require_letter=False, password_require_digit=False, password_require_special=False)
    assert_password(cfg, "abcdefgh")
    cfg2 = _cfg(password_require_special=False)
    assert_password(cfg2, "abcd1234")
    admin_cfg = _cfg(admin_password_min_length=12)
    with pytest.raises(AccountError) as caught:
        assert_password(admin_cfg, OK, admin=True)  # 9 chars
    assert _code(caught.value) == "PASSWORD_TOO_SHORT"
    assert caught.value.kit_params["min"] == 12
    assert_password(admin_cfg, "Secret12!abc", admin=True)


async def _register_attempt(api, username, password, email=None):
    email = email or f"{username.replace('.', '_')}@example.com"
    sent = await api["client"].post(
        "/api/auth/send-code", json={"email": email, "purpose": "register", "language": "zh"}
    )
    assert sent.status_code == 200, sent.text
    code = api["sent"][-1]["code"]
    return await api["client"].post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": password, "code": code},
    )


async def test_register_username_and_password_policy(api):
    api["config"].forbid_admin_like_usernames = True
    api["config"].send_code_rate_limit_ip = 0
    api["config"].send_code_rate_limit_email = 0
    for name in ("ab", "用户", "a b"):
        res = await _register_attempt(api, name, OK, email=f"{abs(hash(name))}a@example.com")
        assert res.status_code == 400, name
        assert res.json()["code"] == "USERNAME_INVALID"
    for name in ("admin", "root", "root123", "ad-min"):
        res = await _register_attempt(api, name, OK, email=f"{name.replace('-', '_')}@example.com")
        assert res.status_code == 400, name
        assert res.json()["code"] == "USERNAME_ADMIN_LIKE"
    ok = await _register_attempt(api, "alice_01", OK)
    assert ok.status_code == 200, ok.text
    assert ok.json()["username"] == "alice_01"
    assert ok.json()["password_must_change"] is False

    weak = await _register_attempt(api, "weakpw1", WEAK)
    assert weak.status_code == 400
    assert weak.json()["code"] == "PASSWORD_TOO_SHORT"
    assert weak.json()["params"]["min"] == 8
    no_class = await _register_attempt(api, "weakpw2", "abcdefgh")
    assert no_class.status_code == 400
    assert no_class.json()["code"] == "PASSWORD_TOO_WEAK"
    good = await _register_attempt(api, "goodpw1", OK2)
    assert good.status_code == 200, good.text


async def _insert_user(api, username, email, password, **kwargs):
    async with api["sessions"]() as db:
        role = await default_role(db)
        now = datetime.now(timezone.utc)
        user = User(
            username=username,
            email=email,
            hashed_password=hash_password(password),
            role=role.code,
            is_admin=kwargs.get("is_admin", False),
            is_active=True,
            password_set=kwargs.get("password_set", True),
            password_must_change=kwargs.get("password_must_change", False),
            approval_status="approved",
            approved_at=now,
        )
        db.add(user)
        await db.flush()
        tier = await default_tier(db)
        db.add(UserTierAssignment(user_id=user.id, tier_code=tier.code))
        await db.commit()
        await db.refresh(user)
        return user


async def test_legacy_weak_password_login_marks_must_change_then_clears(api):
    await _insert_user(api, "oldweak", "oldweak@example.com", WEAK)
    client = api["client"]
    logged = await client.post("/api/auth/login", data={"username": "oldweak", "password": WEAK, "force": "true"})
    assert logged.status_code == 200, logged.text
    token = logged.json()["access_token"]
    claims = jwt.get_unverified_claims(token)
    assert "password_must_change" not in claims
    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["password_must_change"] is True
    assert me.json()["password_set"] is True

    changed = await client.post(
        "/api/auth/change-password",
        json={"old_password": WEAK, "new_password": OK2},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert changed.status_code == 200, changed.text
    fresh = await client.post("/api/auth/login", data={"username": "oldweak", "password": OK2, "force": "true"})
    assert fresh.status_code == 200, fresh.text
    me2 = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {fresh.json()['access_token']}"})
    assert me2.json()["password_must_change"] is False


async def test_password_set_false_and_sso_login_do_not_mark_must_change(api):
    await _insert_user(api, "noset", "noset@example.com", WEAK, password_set=False)
    client = api["client"]
    logged = await client.post("/api/auth/login", data={"username": "noset", "password": WEAK, "force": "true"})
    assert logged.status_code == 200, logged.text
    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {logged.json()['access_token']}"})
    assert me.json()["password_set"] is False
    assert me.json()["password_must_change"] is False

    async with api["sessions"]() as db:
        user = await create_user(db, get_config(), username="ssoflag", email="ssoflag@example.com")
        assert user.password_set is False
        _, body = await complete_login_tokens(db, get_config(), user, force=True)
    me_sso = await api["client"].get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me_sso.json()["password_set"] is False
    assert me_sso.json()["password_must_change"] is False

    sent = await api["client"].post(
        "/api/auth/send-code",
        json={"email": "ssoflag@example.com", "purpose": "change_password", "language": "zh"},
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert sent.status_code == 200, sent.text
    code = api["sent"][-1]["code"]
    weak_set = await api["client"].post(
        "/api/auth/change-password",
        json={"new_password": WEAK, "code": code},
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert weak_set.status_code == 400
    assert weak_set.json()["code"] == "PASSWORD_TOO_SHORT"


async def test_existing_admin_login_and_cannot_reregister(api):
    await _insert_user(api, "admin", "admin@example.com", OK, is_admin=True)
    logged = await api["client"].post("/api/auth/login", data={"username": "admin", "password": OK, "force": "true"})
    assert logged.status_code == 200, logged.text
    me = await api["client"].get("/api/auth/me", headers={"Authorization": f"Bearer {logged.json()['access_token']}"})
    assert me.json()["is_admin"] is True
    assert me.json()["password_must_change"] is False

    taken = await _register_attempt(api, "admin", OK, email="other-admin@example.com")
    assert taken.status_code == 400
    assert taken.json()["code"] == "USERNAME_TAKEN"

    api["config"].reserved_usernames = ("admin",)
    reserved = await _register_attempt(api, "Admin", OK, email="admin2@example.com")
    assert reserved.status_code == 400
    assert reserved.json()["code"] == "USERNAME_RESERVED"


async def test_admin_weak_password_login_marks_must_change(api):
    await _insert_user(api, "ops", "ops@example.com", WEAK, is_admin=True)
    logged = await api["client"].post("/api/auth/login", data={"username": "ops", "password": WEAK, "force": "true"})
    assert logged.status_code == 200, logged.text
    me = await api["client"].get("/api/auth/me", headers={"Authorization": f"Bearer {logged.json()['access_token']}"})
    assert me.json()["is_admin"] is True
    assert me.json()["password_must_change"] is True


async def test_ensure_admin_weak_new_fails_existing_starts_ok(api):
    cfg = get_config()
    async with api["sessions"]() as db:
        with pytest.raises(AdminSetupError) as caught:
            await ensure_admin(db, "boss", "boss@example.com", WEAK, config=cfg)
        assert caught.value.code == "PASSWORD_TOO_SHORT"
        created = await ensure_admin(db, "boss", "boss@example.com", OK, config=cfg)
        assert created.username == "boss"
        again = await ensure_admin(db, "boss", "boss@example.com", WEAK, config=cfg)
        assert again.id == created.id
        assert again.hashed_password == created.hashed_password


async def test_rename_invalid_username_rejected_same_name_profile_ok(api):
    user = await _register(api, email="rename@example.com", username="keepname")
    async with api["sessions"]() as db:
        row = await db.get(User, user["id"])
        row.approval_status = "approved"
        await db.commit()
    logged = await api["client"].post(
        "/api/auth/login", data={"username": "keepname", "password": OK, "force": "true"}
    )
    headers = {"Authorization": f"Bearer {logged.json()['access_token']}"}
    bad = await api["client"].patch("/api/auth/me", json={"username": "ab"}, headers=headers)
    assert bad.status_code == 400
    assert bad.json()["code"] == "USERNAME_INVALID"
    chinese = await api["client"].patch("/api/auth/me", json={"username": "用户名"}, headers=headers)
    assert chinese.status_code == 400
    assert chinese.json()["code"] == "USERNAME_INVALID"
    ok = await api["client"].patch("/api/auth/me", json={"full_name": "Keep"}, headers=headers)
    assert ok.status_code == 200, ok.text
    assert ok.json()["user"]["username"] == "keepname"
    assert ok.json()["user"]["full_name"] == "Keep"

    await _insert_user(api, "ab", "shortname@example.com", OK)
    logged2 = await api["client"].post("/api/auth/login", data={"username": "ab", "password": OK, "force": "true"})
    assert logged2.status_code == 200, logged2.text
    headers2 = {"Authorization": f"Bearer {logged2.json()['access_token']}"}
    still = await api["client"].patch("/api/auth/me", json={"full_name": "Legacy"}, headers=headers2)
    assert still.status_code == 200, still.text
    assert still.json()["user"]["username"] == "ab"


async def test_create_user_checks_password_only_when_set(api):
    cfg = get_config()
    async with api["sessions"]() as db:
        with pytest.raises(AccountError) as caught:
            await create_user(db, cfg, username="hostweak", email="hw@example.com", password=WEAK)
        assert _code(caught.value) == "PASSWORD_TOO_SHORT"
        ok = await create_user(db, cfg, username="hostok", email="ho@example.com", password=OK)
        assert ok.password_set is True
        placeholder = await create_user(
            db, cfg, username="hostns", email="hn@example.com", password=WEAK, password_set=False
        )
        assert placeholder.password_set is False
        unset = await create_user(db, cfg, username="hostnone", email="hnone@example.com")
        assert unset.password_set is False


async def test_reset_password_clears_must_change(api):
    user = await _insert_user(api, "rst", "rst@example.com", WEAK)
    client = api["client"]
    logged = await client.post("/api/auth/login", data={"username": "rst", "password": WEAK, "force": "true"})
    assert logged.json()
    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {logged.json()['access_token']}"})
    assert me.json()["password_must_change"] is True
    sent = await client.post("/api/auth/send-code", json={"email": "rst@example.com", "purpose": "reset_password"})
    assert sent.status_code == 200, sent.text
    code = api["sent"][-1]["code"]
    reset = await client.post(
        "/api/auth/reset-password", json={"email": "rst@example.com", "code": code, "new_password": OK2}
    )
    assert reset.status_code == 200, reset.text
    fresh = await client.post("/api/auth/login", data={"username": "rst", "password": OK2, "force": "true"})
    me2 = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {fresh.json()['access_token']}"})
    assert me2.json()["password_must_change"] is False
    assert user.id


def test_upgrade_sql_0_8_0():
    from account_kit.schema_setup import upgrade_sql

    sql = upgrade_sql("0.8.0")
    assert "ADD COLUMN IF NOT EXISTS password_must_change BOOLEAN NOT NULL DEFAULT false" in sql


async def test_compliant_login_does_not_set_must_change(api):
    _user, body = await approved_user(api, "freshok")
    me = await api["client"].get("/api/auth/me", headers=bearer(body))
    assert me.json()["password_must_change"] is False
