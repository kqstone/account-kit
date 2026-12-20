from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from account_kit.config import AccountKitConfig
from account_kit.i18n import AccountError, account_error, t
from account_kit.models import Role, RoleChangeRequest, User, UserTier, UserTierAssignment
from account_kit.otp import check_code, email_looks_valid, normalize_email
from account_kit.profile import birth_year_month_to_date, format_birth_year_month, normalize_gender
from account_kit.schemas import RegisterRequest, UserProfileUpdate, UserResponse
from account_kit.security import create_access_token, hash_password, verify_password
from account_kit.seed import default_role, default_tier

ADMIN_LIKE = re.compile(
    r"admin|administrator|sysadmin|system[_\-]?admin|管理员|管理",
    re.IGNORECASE,
)
USERNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
_NON_ALNUM = re.compile(r"[^a-z0-9]", re.IGNORECASE)
# ASCII punctuation except space; same as string.punctuation.
PASSWORD_SPECIAL_CHARS = set("!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~")
MAX_DEVICE_NAME = 64
EMAIL_CODE_REQUIRED = {"code": "EMAIL_CODE_REQUIRED", "email_code_required": True}


def assert_role_code(code: str) -> str:
    cleaned = (code or "").strip()
    if not cleaned or cleaned.lower() == "admin":
        raise account_error(400, "ROLE_RESERVED")
    if len(cleaned) > 50:
        raise account_error(400, "ROLE_CODE_TOO_LONG")
    return cleaned


def _compact_username(name: str) -> str:
    return _NON_ALNUM.sub("", name).lower()


def _username_admin_like(name: str) -> bool:
    if ADMIN_LIKE.search(name):
        return True
    compact = _compact_username(name)
    if not compact:
        return False
    if ADMIN_LIKE.search(compact):
        return True
    return "root" in compact


def assert_username(config: AccountKitConfig, username: str) -> str:
    name = (username or "").strip()
    if not name or len(name) < 3 or len(name) > 50 or USERNAME_RE.fullmatch(name) is None:
        raise account_error(400, "USERNAME_INVALID")
    reserved = {item.lower() for item in config.reserved_usernames}
    if name.lower() in reserved:
        raise account_error(400, "USERNAME_RESERVED")
    if config.forbid_admin_like_usernames and _username_admin_like(name):
        raise account_error(400, "USERNAME_ADMIN_LIKE")
    return name


# bcrypt of a random secret; used so missing-user logins still run checkpw.
_DUMMY_PASSWORD_HASH = "$2b$12$su2Z9bluPGqPCdgq/3EFVODXINcgZvBNMg1bAh9.j6yB9L0MuqoV2"


def _password_complexity_ok(config: AccountKitConfig, password: str) -> bool:
    if config.password_require_letter and re.search(r"[A-Za-z]", password) is None:
        return False
    if config.password_require_digit and re.search(r"[0-9]", password) is None:
        return False
    if config.password_require_special and not any(ch in PASSWORD_SPECIAL_CHARS for ch in password):
        return False
    return True


def assert_password(config: AccountKitConfig, password: str, *, admin: bool = False) -> None:
    minimum = config.effective_admin_password_min_length() if admin else int(config.password_min_length)
    if password is None or len(password) < minimum:
        raise account_error(400, "PASSWORD_TOO_SHORT", params={"min": minimum})
    if len(password.encode("utf-8")) > 72:
        raise account_error(400, "PASSWORD_TOO_LONG")
    if not _password_complexity_ok(config, password):
        raise account_error(400, "PASSWORD_TOO_WEAK")


def password_meets_policy(config: AccountKitConfig, password: str, *, admin: bool = False) -> bool:
    try:
        assert_password(config, password, admin=admin)
        return True
    except AccountError:
        return False


def sanitize_device_name(raw: Optional[str]) -> str:
    fallback = t("UNKNOWN_DEVICE")
    if not raw or not isinstance(raw, str):
        return fallback
    cleaned = re.sub(r"[\x00-\x1f\x7f]", "", raw).strip()
    return (cleaned or fallback)[:MAX_DEVICE_NAME]


def email_allowed(config: AccountKitConfig, email: str) -> bool:
    if not config.email_domain_restriction:
        return True
    domains = [item.strip().lower() for item in config.allowed_email_domains if item.strip()]
    if not domains:
        return True
    return normalize_email(email).split("@")[-1] in domains


async def get_user_by_username(db: AsyncSession, username: str) -> Optional[User]:
    result = await db.execute(select(User).where(User.username == username))
    return result.scalars().first()


async def get_user_by_email(db: AsyncSession, email: str) -> Optional[User]:
    result = await db.execute(select(User).where(User.email == normalize_email(email)))
    return result.scalars().first()


async def resolve_login_user(db: AsyncSession, username: str) -> Optional[User]:
    """Look up a user for password login or bind-existing.

    Strip; empty → None. If the input contains ``@``, try email (normalized /
    case-folded) then exact username (legacy names may contain ``@``). Otherwise
    username exact match only (case-sensitive). Email wins when both could match.
    """
    name = (username or "").strip()
    if not name:
        return None
    if "@" in name:
        user = await get_user_by_email(db, name)
        if user is not None:
            return user
        return await get_user_by_username(db, name)
    return await get_user_by_username(db, name)


async def get_user_by_id(db: AsyncSession, user_id) -> Optional[User]:
    if isinstance(user_id, str):
        try:
            user_id = uuid.UUID(user_id)
        except ValueError:
            return None
    return await db.get(User, user_id)


async def pending_role(db: AsyncSession, user_id) -> Optional[str]:
    result = await db.execute(
        select(RoleChangeRequest)
        .where(RoleChangeRequest.user_id == user_id, RoleChangeRequest.status == "pending")
        .order_by(RoleChangeRequest.created_at.desc())
        .limit(1)
    )
    row = result.scalars().first()
    return row.to_role if row else None


async def tier_of(db: AsyncSession, user_id) -> Optional[UserTier]:
    result = await db.execute(
        select(UserTier)
        .join(UserTierAssignment, UserTierAssignment.tier_code == UserTier.code)
        .where(UserTierAssignment.user_id == user_id)
    )
    found = result.scalars().first()
    if found:
        return found
    return await default_tier(db)


async def to_response(db: AsyncSession, user: User) -> UserResponse:
    tier = await tier_of(db, user.id)
    payload = UserResponse.model_validate(user)
    return payload.model_copy(
        update={
            "pending_role": await pending_role(db, user.id),
            "birth_year_month": format_birth_year_month(user.birth_year_month),
            "has_custom_avatar": bool(user.avatar_path),
            "password_set": _password_set(user),
            "password_must_change": bool(getattr(user, "password_must_change", False)),
            "tier": tier.code if tier else None,
            "tier_name": tier.name if tier else None,
            "tier_badge_color": tier.badge_color if tier else None,
        }
    )


def _session_active(config: AccountKitConfig, user: User) -> bool:
    if not user.current_session_id or not user.session_last_seen_at:
        return False
    last = user.session_last_seen_at
    if last.tzinfo is None:
        last = last.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - last <= timedelta(hours=config.session_active_hours)


def _clear_session(user: User) -> None:
    user.current_session_id = None
    user.session_last_seen_at = None
    user.session_device_name = None


async def revoke_credentials(
    db: AsyncSession,
    config: Optional[AccountKitConfig],
    user_id,
    reason: str,
    *,
    trusted_devices: bool = True,
) -> None:
    """Revoke refresh tokens, pending 2FA challenges and (optionally) trusted
    devices. Runs in the caller's transaction; the caller commits."""
    from account_kit.tokens import revoke_user_tokens
    from account_kit.two_factor.challenges import discard_user_challenges
    from account_kit.two_factor.service import revoke_trusted

    if trusted_devices:
        await revoke_trusted(db, user_id)
    await discard_user_challenges(db, config, user_id)
    await revoke_user_tokens(db, user_id, reason)


async def _invalidate_optional_modules(db: AsyncSession, config: AccountKitConfig, user_id, *, identities: bool = False) -> None:
    """Skip wechat/sso SQL when the module is off so hosts need not create those tables."""
    if config.wechat_enabled:
        from account_kit.wechat.service import delete_user_identities, invalidate_user_tickets

        if identities:
            await delete_user_identities(db, user_id)
        else:
            await invalidate_user_tickets(db, user_id)
    if config.sso_idp_enabled:
        from account_kit.sso.service import invalidate_user_codes

        await invalidate_user_codes(db, user_id)


async def _revoke_second_factor_memory(db: AsyncSession, user_id, config: Optional[AccountKitConfig] = None) -> None:
    await revoke_credentials(db, config, user_id, "password_changed")


def _password_set(user: User) -> bool:
    value = getattr(user, "password_set", True)
    return True if value is None else bool(value)


async def create_user(
    db: AsyncSession,
    config: AccountKitConfig,
    *,
    username: str,
    email: str,
    password: Optional[str] = None,
    password_set: Optional[bool] = None,
    role: Optional[str] = None,
    full_name: Optional[str] = None,
    institution: Optional[str] = None,
    approved: bool = True,
    commit: bool = True,
) -> User:
    """Host-side account creation (e.g. SSO auto-provisioning), no email code.

    Without ``password`` a random unusable password is stored and ``password_set``
    defaults to False, so the user later sets one via change-password + email code.
    """
    import secrets

    username = assert_username(config, username)
    if await get_user_by_username(db, username):
        raise account_error(400, "USERNAME_TAKEN")
    if await get_user_by_email(db, email):
        raise account_error(400, "EMAIL_TAKEN")
    if role:
        code = assert_role_code(role)
        role_row = await db.get(Role, code)
        if role_row is None:
            raise account_error(400, "ROLE_INVALID")
    else:
        role_row = await default_role(db)
    if password is None:
        password = secrets.token_urlsafe(32)
        if password_set is None:
            password_set = False
    if password_set is None:
        password_set = True
    if password_set:
        assert_password(config, password)
    now = datetime.now(timezone.utc)
    user = User(
        username=username,
        email=normalize_email(email),
        hashed_password=hash_password(password),
        full_name=full_name,
        institution=institution,
        role=role_row.code,
        is_admin=False,
        is_active=True,
        password_set=bool(password_set),
        approval_status="approved" if approved else "pending",
        approved_at=now if approved else None,
    )
    db.add(user)
    await db.flush()
    tier = await default_tier(db)
    db.add(UserTierAssignment(user_id=user.id, tier_code=tier.code))
    if commit:
        await db.commit()
        await db.refresh(user)
    return user


async def register_user(db: AsyncSession, config: AccountKitConfig, payload: RegisterRequest) -> User:
    if not email_allowed(config, payload.email):
        allowed = ", ".join(config.allowed_email_domains)
        raise account_error(400, "EMAIL_DOMAIN_NOT_ALLOWED", params={"allowed": allowed})
    assert_password(config, payload.password)
    username = assert_username(config, payload.username)
    if config.register_email_code_required:
        code = (payload.code or "").strip()
        if len(code) != 6 or not code.isdigit():
            raise account_error(400, "CODE_INVALID")
        await check_code(db, config, payload.email, "register", code)

    if await get_user_by_username(db, username):
        raise account_error(400, "USERNAME_TAKEN")
    if await get_user_by_email(db, payload.email):
        raise account_error(400, "EMAIL_TAKEN")

    if payload.role:
        code = assert_role_code(payload.role)
        role = await db.get(Role, code)
        if role is None or not role.allow_register:
            raise account_error(400, "ROLE_INVALID")
    else:
        role = await default_role(db)

    from account_kit.approval import notify_admins_pending, provision_user

    user = await provision_user(
        db,
        config,
        username=username,
        email=payload.email,
        password=payload.password,
        role=role.code,
        full_name=payload.full_name,
        institution=payload.institution,
        source="register",
        commit=False,
    )
    user.gender = normalize_gender(payload.gender)
    user.birth_year_month = birth_year_month_to_date(payload.birth_year_month)
    if config.on_registered is not None:
        await config.on_registered(db, user, payload)
    await db.commit()
    await db.refresh(user)
    if user.approval_status == "pending":
        await notify_admins_pending(config, user, via="register")
    return user


async def login_user(
    db: AsyncSession,
    config: AccountKitConfig,
    *,
    username: str,
    password: str,
    force: bool = False,
    device_name: str = "",
    trusted_device_token: str = "",
    mfa_satisfied: bool = False,
) -> tuple[User, str]:
    user, body = await login_user_tokens(
        db,
        config,
        username=username,
        password=password,
        force=force,
        device_name=device_name,
        trusted_device_token=trusted_device_token,
        mfa_satisfied=mfa_satisfied,
    )
    return user, body["access_token"]


async def login_user_tokens(
    db: AsyncSession,
    config: AccountKitConfig,
    *,
    username: str,
    password: str,
    force: bool = False,
    device_name: str = "",
    trusted_device_token: str = "",
    mfa_satisfied: bool = False,
    ip: str = "",
) -> tuple[User, dict]:
    """Password login. Returns the token body: ``access_token``, ``token_type`` and,
    with ``refresh_token_enabled``, ``refresh_token`` + ``refresh_expires_in``."""
    user = await resolve_login_user(db, username)
    hashed = user.hashed_password if user is not None else _DUMMY_PASSWORD_HASH
    password_ok = verify_password(password, hashed)
    if not user or not password_ok:
        raise account_error(401, "INVALID_CREDENTIALS", headers={"WWW-Authenticate": "Bearer"})
    from account_kit.approval import assert_login_allowed

    assert_login_allowed(user)

    marked_must_change = False
    if _password_set(user) and not password_meets_policy(config, password, admin=bool(user.is_admin)):
        if not bool(getattr(user, "password_must_change", False)):
            user.password_must_change = True
            marked_must_change = True

    if config.two_factor_enabled and not mfa_satisfied:
        from account_kit.two_factor.service import is_enabled, mfa_required, trusted_device_ok

        skip_trusted = bool(user.is_admin and config.admin_require_2fa)
        trusted_ok = False if skip_trusted else await trusted_device_ok(db, user.id, trusted_device_token)
        if await is_enabled(db, user.id) and not trusted_ok:
            if marked_must_change:
                await db.commit()
            raise await mfa_required(db, user, sanitize_device_name(device_name), config)

    return await complete_login_tokens(db, config, user, force=force, device_name=device_name, ip=ip)


async def complete_login(
    db: AsyncSession,
    config: AccountKitConfig,
    user: User,
    *,
    force: bool = False,
    device_name: str = "",
) -> tuple[User, str]:
    user, body = await complete_login_tokens(db, config, user, force=force, device_name=device_name)
    return user, body["access_token"]


async def complete_login_tokens(
    db: AsyncSession,
    config: AccountKitConfig,
    user: User,
    *,
    force: bool = False,
    device_name: str = "",
    ip: str = "",
) -> tuple[User, dict]:
    from account_kit.tokens import issue_refresh_token, refresh_expires_in, revoke_user_tokens

    session_id = None
    if config.session_mode == "single_device":
        if _session_active(config, user) and not force:
            raise account_error(
                409,
                "ALREADY_LOGGED_IN",
                extra={"device_name": user.session_device_name or t("UNKNOWN_DEVICE")},
            )
        session_id = str(uuid.uuid4())
        user.current_session_id = session_id
        user.session_last_seen_at = datetime.now(timezone.utc)
        user.session_device_name = sanitize_device_name(device_name)
        # The previous session is gone; so are its refresh tokens.
        await revoke_user_tokens(db, user.id, "session_replaced")

    if config.on_login is not None:
        await config.on_login(db, user)
    token = create_access_token(
        config,
        user_id=str(user.id),
        username=user.username,
        role=user.role,
        is_admin=bool(user.is_admin),
        session_id=session_id,
    )
    body = {"access_token": token, "token_type": "bearer"}
    if config.refresh_token_enabled and not (user.is_admin and config.admin_refresh_disabled):
        raw, _row = await issue_refresh_token(
            db, config, user, session_id=session_id, device_name=sanitize_device_name(device_name), ip=ip
        )
        body["refresh_token"] = raw
        body["refresh_expires_in"] = refresh_expires_in(config)
    await db.commit()
    return user, body


async def reset_password(db: AsyncSession, config: AccountKitConfig, email: str, code: str, new_password: str) -> Optional[User]:
    user = await get_user_by_email(db, email)
    assert_password(config, new_password, admin=bool(user and user.is_admin))
    await check_code(db, config, email, "reset_password", code)
    if not user:
        raise account_error(404, "EMAIL_NOT_REGISTERED")
    user.hashed_password = hash_password(new_password)
    user.password_set = True
    user.password_must_change = False
    if config.session_mode == "single_device":
        _clear_session(user)
    await revoke_credentials(db, config, user.id, "password_changed")
    await _invalidate_optional_modules(db, config, user.id)
    if config.on_password_changed is not None:
        await config.on_password_changed(db, user)
    await db.commit()
    return user


async def change_password(
    db: AsyncSession,
    config: AccountKitConfig,
    user: User,
    old_password: str,
    new_password: str,
    *,
    code: Optional[str] = None,
) -> None:
    initial = not _password_set(user)
    if initial:
        # No user-known password yet (e.g. SSO-provisioned): prove mailbox ownership instead.
        if not (user.email or "").strip():
            raise account_error(400, "PASSWORD_SET_EMAIL_REQUIRED")
    elif not verify_password(old_password or "", user.hashed_password):
        raise account_error(400, "OLD_PASSWORD_INCORRECT")
    assert_password(config, new_password, admin=bool(user.is_admin))
    if initial or config.change_password_require_email_code:
        await check_code(db, config, user.email, "change_password", code, missing_detail=dict(EMAIL_CODE_REQUIRED))
    user.hashed_password = hash_password(new_password)
    user.password_set = True
    user.password_must_change = False
    if config.session_mode == "single_device":
        _clear_session(user)
    await revoke_credentials(db, config, user.id, "password_changed")
    await _invalidate_optional_modules(db, config, user.id)
    if config.on_password_changed is not None:
        await config.on_password_changed(db, user)
    await db.commit()


async def update_profile(
    db: AsyncSession,
    config: AccountKitConfig,
    user: User,
    payload: UserProfileUpdate,
) -> tuple[User, bool]:
    username_changed = False
    if payload.username is not None and payload.username != user.username:
        username = assert_username(config, payload.username)
        existing = await get_user_by_username(db, username)
        if existing and existing.id != user.id:
            raise account_error(400, "USERNAME_TAKEN")
        user.username = username
        username_changed = True

    email_changed_from = None
    if payload.email is not None and normalize_email(payload.email) != user.email:
        nxt = normalize_email(payload.email)
        mode = (config.profile_email_change or "verify").lower()
        if mode == "reject":
            raise account_error(400, "EMAIL_CHANGE_VIA_ENDPOINT", as_dict=True)
        await assert_email_available(db, config, user, nxt)
        if mode != "direct":
            if not (payload.email_code or "").strip():
                raise account_error(
                    400,
                    "EMAIL_VERIFICATION_REQUIRED",
                    extra={"email_code_required": True},
                )
            if config.change_email_require_password and not verify_password(
                payload.current_password or "", user.hashed_password
            ):
                raise account_error(400, "PASSWORD_INCORRECT")
            await check_code(db, config, nxt, PURPOSE_CHANGE_EMAIL, payload.email_code, bind=user.id)
        email_changed_from = user.email
        user.email = nxt

    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.institution is not None:
        user.institution = payload.institution
    if "gender" in payload.model_fields_set:
        user.gender = normalize_gender(payload.gender)
    if "birth_year_month" in payload.model_fields_set:
        user.birth_year_month = birth_year_month_to_date(payload.birth_year_month)

    if payload.new_password:
        if _password_set(user) and (
            not payload.current_password or not verify_password(payload.current_password, user.hashed_password)
        ):
            raise account_error(400, "PASSWORD_INCORRECT")
        assert_password(config, payload.new_password, admin=bool(user.is_admin))
        code_email = email_changed_from or user.email
        await check_code(db, config, code_email, "change_password", payload.code, missing_detail=dict(EMAIL_CODE_REQUIRED))
        user.hashed_password = hash_password(payload.new_password)
        user.password_set = True
        user.password_must_change = False
        if config.session_mode == "single_device":
            _clear_session(user)
        await revoke_credentials(db, config, user.id, "password_changed")
        await _invalidate_optional_modules(db, config, user.id)
        if config.on_password_changed is not None:
            await config.on_password_changed(db, user)

    await db.commit()
    await db.refresh(user)
    if email_changed_from is not None:
        user._kit_email_changed_from = email_changed_from  # read by the router for auditing
    return user, username_changed


PURPOSE_CHANGE_EMAIL = "change_email"
PURPOSE_DELETE_ACCOUNT = "delete_account"


async def assert_email_available(db: AsyncSession, config: AccountKitConfig, user: User, email: str) -> str:
    nxt = normalize_email(email)
    if not email_looks_valid(nxt):
        raise account_error(400, "EMAIL_INVALID")
    if not email_allowed(config, nxt):
        allowed = ", ".join(config.allowed_email_domains)
        raise account_error(400, "EMAIL_DOMAIN_NOT_ALLOWED_CHANGE", params={"allowed": allowed})
    existing = await get_user_by_email(db, nxt)
    if existing and existing.id != user.id:
        raise account_error(400, "EMAIL_TAKEN")
    return nxt


async def change_email(
    db: AsyncSession,
    config: AccountKitConfig,
    user: User,
    new_email: str,
    code: Optional[str],
    password: Optional[str] = None,
) -> str:
    """Confirm an email change with the code sent to the new address. Returns the old email."""
    nxt = await assert_email_available(db, config, user, new_email)
    if nxt == user.email:
        raise account_error(400, "EMAIL_UNCHANGED")
    if config.change_email_require_password and not verify_password(password or "", user.hashed_password):
        raise account_error(400, "PASSWORD_INCORRECT")
    await check_code(db, config, nxt, PURPOSE_CHANGE_EMAIL, code, bind=user.id)
    old = user.email
    user.email = nxt
    await db.commit()
    await db.refresh(user)
    return old


def _tombstone(user: User) -> None:
    import secrets as _secrets

    short = uuid.uuid4().hex[:12]
    user.username = f"deleted_{short}"
    user.email = f"deleted+{user.id}@deleted.invalid"
    user.hashed_password = hash_password(_secrets.token_urlsafe(24))
    user.full_name = None
    user.institution = None
    user.gender = None
    user.birth_year_month = None
    user.is_active = False
    user.is_admin = False


async def delete_user_account(db: AsyncSession, config: AccountKitConfig, user: User) -> str:
    """Shared by admin DELETE /users/{id} and self-delete. Calls ``on_deleted``
    first (pre-0.2.2 behaviour), then hard-deletes or soft-deletes per
    ``config.user_delete_mode``. Returns the mode used."""
    from account_kit import avatar as avatar_mod

    if user.is_admin:
        raise account_error(400, "ADMIN_DELETE_FORBIDDEN", as_dict=True)
    mode = "soft" if (config.user_delete_mode or "hard").lower() == "soft" else "hard"
    if config.on_deleted is not None:
        await config.on_deleted(db, user)
    if mode == "hard":
        from account_kit.two_factor.challenges import challenge_store

        challenge_store.discard_user(user.id)
        await _invalidate_optional_modules(db, config, user.id, identities=True)
        await db.delete(user)
        await db.commit()
        return mode
    old_avatar = user.avatar_path
    await revoke_credentials(db, config, user.id, "deleted")
    from account_kit.two_factor.service import wipe_two_factor

    await wipe_two_factor(db, user.id)
    await _invalidate_optional_modules(db, config, user.id, identities=True)
    _clear_session(user)
    _tombstone(user)
    user.avatar_path = None
    await db.commit()
    if old_avatar and config.avatar_enabled:
        await avatar_mod.delete_avatar(config, old_avatar)
    return mode
