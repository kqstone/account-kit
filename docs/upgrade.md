# 版本升级说明 (Upgrade Guide)

本文档整理了 `account-kit` 版本迭代过程中的架构变更、破坏性改动 (Breaking Changes) 及平滑迁移指南。

---

## 升级至 0.8.2（注册邮箱验证码可关）

**无数据库迁移。** pin `account-kit==0.8.2` 与 `@kqstone/account-ui-vue` / `-react` `0.8.2`（UI 包无行为变化，仅版本号同步）。

- 新配置 `register_email_code_required`，默认 `True`：注册仍强制 6 位邮箱验证码。唯一可感知变化：缺码 / 格式错误此前是 422，现与错码统一为 `400 CODE_INVALID`。
- 无 SMTP 的自部署可设 `register_email_code_required=False`：邮箱仍必填且校验格式，注册不验码，前端可不展示发码 / 填码。找回密码、换绑邮箱、2FA 邮箱码不受影响——没有发信能力时这些流程仍不可用，宿主自行决定是否暴露入口。

---

## 升级至 0.8.1（用户名或邮箱登录）

**无数据库迁移。** pin `account-kit==0.8.1` 与 `@kqstone/account-ui-vue` / `-react` `0.8.1`。密码登录同时接受用户名或邮箱；字段名仍是 `username`，`client.login` 签名不变。

### 标识规则

- 含 `@`：先按邮箱查找（已 `normalize_email` / lower）；未命中再按用户名精确匹配（兼容 0.8.0 前老号含 `@`）。
- 不含 `@`：仍只按用户名精确匹配（大小写敏感）。
- 邮箱优先，无「用户名与邮箱谁优先」配置开关。

### 失败与文案

- 用户不存在与密码错误仍是 `401 INVALID_CREDENTIALS`，文案保持「用户名或密码错误」/ `Incorrect username or password`。
- 套件 `LoginForm` 新键 `FormLabels.usernameOrEmail`：zh `用户名/邮箱`，en `Username / email`。不要改共用 `username`（注册仍用该键）。SSO 绑定的 `usernameOrEmail`（「用户名或邮箱」/ `Username or email`）一期不动。

### 宿主跟版

本仓库不改宿主代码。宿主侧：

| 宿主 | 说明 |
|---|---|
| **dental-case-pro**、**web-course** | 升 `account-kit` 与对应 UI 包到 0.8.1 即可。无自写 `/login`。 |
| **dedd-online** | 前端已用套件 `LoginForm`，升 UI 包即可。应**去掉**自写 `POST /login` 及 `_install_reapply_login_compat` 猴补丁，登录完全走套件的 `ACCOUNT_REJECTED`；**保留** `send-code` / `verify-code` / `register` 的重新申请包装。不要只改查找却留下自写 `/login`。 |

自写登录页、或自己 POST `/login` 且文案写死「用户名」的，自己改 label；打 kit 接口即可用邮箱，不必改字段名。

---

## 升级至 0.8.0（用户名字符集与密码复杂度）

默认密码最短 8 位并要求字母 + 数字 + ASCII 标点；用户名 3–50 且 `^[A-Za-z0-9][A-Za-z0-9._-]*$`。密码登录发现弱密时标记 `password_must_change`，不锁 API。pin `account-kit==0.8.0`。套件 UI 预检与横幅随 0.8.0 前端包。升包前必须跑迁移 / `ensure_schema`。

### 数据库

```sql
-- account_kit/sql/upgrade_0_8_0.sql（幂等）
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS password_must_change BOOLEAN NOT NULL DEFAULT false;
```

```python
from account_kit.schema_setup import upgrade_sql
from account_kit import ensure_schema

def upgrade():
    op.execute(upgrade_sql("0.8.0"))

await ensure_schema(engine)
```

老行全是 `false`。哈希不可逆，不能扫库找弱密；只在密码登录成功且 `password_set=true` 时用明文对照新规则置 `true`。改密 / 重置 / 设置密码成功置 `false`。不写入 JWT。

### 行为变化

| 变化 | 说明 |
|---|---|
| `password_min_length` 默认 6→8 | 管理员 `admin_password_min_length` 仍默认继承。建议宿主设 12 |
| 新密码默认要字母、数字、ASCII 标点（不含空格） | `password_require_letter` / `_digit` / `_special`，均可关。不强制大小写混合。缺类 `PASSWORD_TOO_WEAK`；过短 `PASSWORD_TOO_SHORT`（文案 `{min}`）。先检长度再检弱 |
| 用户名 3–50、字母或数字开头，仅 `.` `_` `-` | 空格、其它标点、emoji、中文 → `USERNAME_INVALID`。已有不合规用户名不改名、不踢登录；只有改成另一个用户名时才校验新值 |
| `forbid_admin_like_usernames` 仍默认 False | 开时：现有 `ADMIN_LIKE`（含 compact 去 `[^a-z0-9]`）+ `root` 去分隔符子串（会误伤 `groot` / `rooter`）。`system` 不做 kit 子串 |
| `create_user` / `provision_user` **始终**校验用户名字符集与长度 | `password_set=False` 只跳过密码复杂度（随机占位密码不检）。`password_set=True` 仍走 `assert_password` |
| `GET /me` 增加 `password_must_change` | 第一版软提示。SSO / 微信登录、`password_set=false` 不标。管理员密码登录同样可标 |
| 已有管理员 + 环境变量弱密 | 启动不改密、不退出。新建管理员 `ensure_admin` 失败（`admin123` 不能新建） |

宿主跟版：打开复杂度（跟默认即可）；登录后读 `/me.password_must_change` 做横幅（套件导出 `passwordMustChangeMessage` / `resolveProfileLabels().passwordMustChange`）；建议 `admin_password_min_length=12`。web-course 须补登录后改密页。使用套件 `RegisterForm` / `ResetPasswordForm` / `PasswordForm` 的宿主升包即可获得规则说明与提交前预检。

宿主若用邮箱 local-part 生成用户名（如 dental 的 `_username_seed`），须保证 3–50 位、字母或数字开头，不能以 `.` `_` `-` 开头；`a@` / `ab@` / `.foo@` 这类在 0.8.0 会直接 `USERNAME_INVALID`。

---

## 升级至 0.7.1（发码如实反馈）

无数据库迁移。pin `account-kit==0.7.1` 与 `@kqstone/account-ui-vue` / `-react` `0.7.1`。

**行为变化（公开 `/send-code`）**

- 注册：邮箱已注册改为返回 `400 EMAIL_TAKEN`，不再返回成功且不发信。
- 重置：邮箱未注册改为返回 `404 EMAIL_NOT_REGISTERED`，不再假装已发送。管理员账号仍不发码，返回 `400 PASSWORD_RESET_NOT_ALLOWED`。
- 同用途重发间隔默认 120 秒；成功响应带 `cooldown` / `expires_in`。次数限流与验证码有效期不变。

使用套件 `RegisterForm` / `ResetPasswordForm` / 新导出的 `PasswordForm` 的宿主，升包即可获得统一的发送中、已发送 / 错误提示与倒计时。自写发码 UI 的宿主需按新错误码与 `cooldown` 对齐。

---

## 升级至 0.7.0（审批 + SSO bind-ticket）

审批列、`bind_tickets` 表、拒绝码拆分、未知 SSO 身份不再静默建号。pin `account-kit==0.7.0` 与 `@kqstone/account-ui-vue` / `-react` `0.7.0`。升包前必须跑迁移 / `ensure_schema`。

### 数据库

```sql
-- account_kit/sql/upgrade_0_7_0.sql（幂等）
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS approval_reason TEXT;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS approval_decided_by VARCHAR(255);
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS approval_decided_at TIMESTAMPTZ;
-- 以及 auth.bind_tickets
```

```python
from account_kit.schema_setup import upgrade_sql
from account_kit import ensure_schema

def upgrade():
    op.execute(upgrade_sql("0.7.0"))

await ensure_schema(engine)
```

新列可空；老数据 `approval_status='approved'` 不变。`bind_tickets` 在 `auth` schema，宿主 alembic 若 stub kit 表则靠 `ensure_schema`。

### 破坏性变化

| 变化 | 迁移 |
|---|---|
| 被拒账号错误码 `ACCOUNT_PENDING` → `ACCOUNT_REJECTED`（可带 reason） | UI 0.7.0 认新码；过渡期仍认 `USER_*` |
| 未知 SSO 身份不再静默 `create_user` | RP `finish` 返回 `bind_required` + `bind_ticket`；前端 `SsoBindPanel` |
| 邮箱域名限制只拦 create-account / 邮箱注册 | bind-existing 不拦 |
| 默认 email 自动关联，但 `email_verified=false` 不自动 | `sso_email_auto_link=False` 可改成显式确认 |

### 宿主事务示例

```python
from account_kit.approval import provision_user, assert_login_allowed, notify_admins_pending
from account_kit.bind_ticket import issue_bind_ticket, consume_bind_ticket, discard_bind_mfa_challenge
from account_kit.bind_target import verify_bind_target

# finish 未知身份
raw, ttl = await issue_bind_ticket(db, get_config(), claims={
    "issuer": issuer, "subject": sub, "email": email, "name": name,
    "email_verified": email_verified,
}, ip=ip)
return {"status": "bind_required", "bind_ticket": raw, "expires_in": ttl, "identity": {...}}

# bind-existing：校验后写 sso_links，再消费票（同一事务）
# 2FA：把 challenge_token 与 load 出来的 ticket 行传入；409 冲突/orphan 不要 discard
user = await verify_bind_target(
    db, get_config(), request, username=..., password=...,
    challenge_token=challenge_token, bind_ticket=ticket, forbid_admin=True,
)
# 写 sso_links；409 SSO_IDENTITY_ALREADY_BOUND / SSO_TARGET_ALREADY_BOUND / reclaim
await consume_bind_ticket(db, raw, config=get_config(), commit=False)
await db.commit()
await discard_bind_mfa_challenge(db, ticket, challenge_token)  # 仅成功后

# create-account
user = await provision_user(db, get_config(), username=..., email=..., full_name=...,
                            source="sso", password_set=False, commit=False)
# 写 sso_links 后 commit。邮箱域名限制只在此处。
# commit=False 不发待审信；成功后再 notify_admins_pending(config, user, via="sso")
```

kit **不**注册 `/sso/bind-existing` 等 RP 路由。前端 `AccountClientOptions.ssoPaths` 指向宿主。

### 个人中心与 reclaim

- 解绑：`password_set===false` → `SSO_UNBIND_PASSWORD_REQUIRED`，必须先设密码。
- reclaim：仅当占用方 `approval_status=pending` 且 `password_set=false` 且 `approved_at is NULL`。请求带 `reclaim: true`。空号不自动 DROP。

### 部署 SQL：清点历史 pending 空号

`sso_links` 在宿主。升 0.7.0 后跑一次：

```sql
SELECT u.id, u.username, u.email, u.approval_status, u.password_set, u.approved_at, l.issuer, l.subject
FROM public.sso_links l
JOIN auth.users u ON u.id = l.user_id
WHERE u.approval_status = 'pending' AND u.password_set = false AND u.approved_at IS NULL;
```

### `_refresh_config()` 建议写入

`require_approval`、`sso_email_auto_link=True`、`sso_allow_create=True`、`admin_notify_emails`、`public_base_url`。开关热生效：helper 必须 `get_config()`。

一期不做：被拒重新申请（仍留宿主 / dedd `auth_reapply`）。

---

## 升级至 0.5.1（password_set）

`auth.users` 新增 `password_set BOOLEAN NOT NULL DEFAULT true`。老账号保持 `true`，行为不变。为 `false` 的账号（宿主 SSO 自动建号时写入）改密时不需要旧密码，改为强制邮箱验证码，成功后置 `true`；重置密码成功也置 `true`。`GET /me` 返回 `password_set`。

迁移（幂等，`ensure_schema` / `init_db` 也会自动补列）：

```sql
-- account_kit/sql/upgrade_0_5_1.sql
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS password_set BOOLEAN NOT NULL DEFAULT true;
```

Alembic 示例：

```python
from account_kit.schema_setup import upgrade_sql

def upgrade():
    op.execute(upgrade_sql("0.5.1"))
```

宿主 SSO 建号：

```python
from account_kit import create_user

user = await create_user(db, config, username=name, email=email)  # 不传 password → 随机密码，password_set=False
# 或自己构造 User(..., password_set=False)
```

pin `account-kit==0.5.1` 与 `@kqstone/account-ui-vue` / `-react` `0.5.1`。`ProfileFields` 收到 `user.password_set === false` 时自动切换成「设置密码」表单。

---

## 升级至 0.5.0（OIDC IdP）

新增默认关闭的 SSO IdP 模块，以及 LoginForm 记住登录字段。未打开 `sso_idp_enabled` 的宿主行为与 0.4.1 相同：不注册新路由。`wechat_enabled=False` 时改密 / 重置 / 删用户不再访问微信表（0.4.x 即使关模块也会打表）。

契约见 [sso.md](sso.md)。

### 数据库

新表（只加表，不加列）：`auth.oauth_authorization_codes`。

**用 Python（推荐，每次启动可跑）：**

```python
from account_kit import ensure_schema

await ensure_schema(engine)
```

**用手写 SQL：** 在已执行 `upgrade_0_4_0.sql` 的库上再跑包内

`account_kit/sql/upgrade_0_5_0.sql`

（`account_kit.schema_setup.upgrade_sql("0.5.0")` 可读到同一份。幂等。无参 `upgrade_sql()` 仍默认 `"0.4.0"`。）

关 SSO 的宿主可不建此表。关微信的宿主可不建 `auth.wechat_*`。

### 宿主迁移

1. pin `account-kit==0.5.0` 与 `@kqstone/account-ui-vue`（或 react）同版本。
2. 需要当 IdP 的宿主：`sso_idp_enabled=True`，`sso_issuer` 用 https（例 `https://gingiva.top:8443`），RS256 私钥与 client_secret 来自环境变量。可用 `SsoClientConfig.from_env("ACCOUNT_KIT_SSO_CLIENT_DEDD")`。
3. 授权页由宿主前端实现，登录后 POST `{api_prefix}/oauth/authorize`。nginx 需把 `/.well-known/` 转到后端。
4. RP 用 kit 的 `exchange_authorization_code` / `fetch_userinfo` / `verify_id_token`，`sso_links` 留在宿主。
5. 保持关闭：不设 `sso_idp_enabled` 即可。
6. dental 等记住登录：用 `LoginForm` 的 `defaultUsername` / `defaultPassword`、`beforeSubmit`（返回 `false` 中止）、`name`/`autocomplete`，以及成功回调里的用户名密码；可去掉 `HostLoginForm`。

### 行为说明

| 变化 | 兼容性 |
|---|---|
| 新路由仅 `sso_idp_enabled=True` 时挂载 | 兼容：默认关 |
| 关微信时不再 SQL `auth.wechat_*` | 兼容修复：无微信表的宿主改密不再 500 |
| Vue `initialUsername` 仍可用；新增 `defaultUsername` | 兼容扩展 |
| React `onSuccess` 增加可选第二参 | 兼容：旧单参回调仍可用 |
| `id_token` 不使用 `jwt_secret` | 无宿主影响 |

---

## 升级至 0.4.0（微信小程序码登录）

新增默认关闭的 wechat 模块：网页/App 展示小程序码，医生扫码确认后该端拿到与 `POST /login` 相同形状的 token。小程序 **不发 JWT**，**不占** `users.current_session_id`，**没有伴生会话**。宿主不必改 `get_current_user` 的 `sid` 规则。契约见 [wechat.md](wechat.md)。

未打开 `wechat_enabled` 的宿主（例如 dental-case-pro）行为与 0.3.0 相同：不注册新路由。

### 数据库

新表（只加表，不加列）：`auth.wechat_identities`、`auth.wechat_login_tickets`。

**用 Python（推荐，每次启动可跑）：**

```python
from account_kit import ensure_schema

await ensure_schema(engine)
```

**用手写 SQL：** 在已执行 `upgrade_0_2_3.sql` 的库上再跑包内

`account_kit/sql/upgrade_0_4_0.sql`

（`account_kit.schema_setup.upgrade_sql("0.4.0")` 可读到同一份。幂等。）

### 宿主迁移

1. pin `account-kit[captcha]==0.4.0` 与 `@kqstone/account-ui-vue`（或 react）同版本。
2. 需要扫码登录的宿主：`wechat_enabled=True`，AppID/Secret 来自环境变量，**不要**写进前端或 GET 配置接口。联调 `wechat_env_version=trial`（或 `develop`）且 `wechat_check_path=False`；生产 `release` + `check_path=True`。
3. 登录页挂 `WechatQrLogin`；账号安全挂 `WechatBindSettings`。
4. 原生小程序只做 `pages/login/confirm`，不进 kit。
5. 保持关闭：不设 `wechat_enabled` 即可。

### 行为说明

| 变化 | 兼容性 |
|---|---|
| 新路由仅 `wechat_enabled=True` 时挂载 | 兼容：默认关 |
| 登录成功复用 `complete_login_tokens`（主会话） | 兼容：409 / `force` / `SESSION_REPLACED` 与密码登录相同 |
| bind-existing 开了 2FA 时返回与 `/login` 同形的 401 `MFA_REQUIRED`，`detail` 额外带 `bind_ticket`；用现有 `POST /login/2fa` 完成后绑定 | 扩展 |
| 改密作废未消费 wechat ticket，保留绑定；删用户级联删 identity | 兼容扩展 |
| `wechat_app_secret` 不出现在任何 GET 配置接口；`session_key` 不落库 | — |

---

## 升级至 0.3.0（国际化）

无数据库迁移。默认语言改为纯中文 `zh-CN`；新增顶层错误 `code`。原先按英文或旧中文句子匹配的宿主必须改成按 `code` 匹配。

### 行为变化

| 变化 | 兼容性 |
|---|---|
| 默认登录失败文案由 `Incorrect username or password` 改为 `用户名或密码错误` | 破坏：按英文字符串判断的客户端/宿主 |
| 其它原英文 zh 路径（`Email already registered`、`User is disabled`、`Could not validate credentials`、`Not found`、`Admin required`、`Avatar not found`、`Invalid purpose`、`Username already registered` 等）改为中文 | 同上 |
| kit 错误响应增加顶层 `code`（及插值时的 `params`） | 兼容扩展：`detail` 类型与附加字段不变 |
| kit 内部按文案判断改为按错误码 | 无宿主影响 |
| 邮件请求体 `language` 默认 `None`，跟随请求语言；显式 `zh`/`en` 仍有效 | 未传 `language` 时随 `X-Locale` / 默认中文 |
| `mailer(..., language)` 仍接收 `"zh"` / `"en"` | 兼容 |
| UI labels 字典 key 由 `zh` 改为 `zh-CN`（`language="zh"` 仍映射到中文） | 覆盖 `labels` 时按新 key |
| UI 新增 Provider / `getLocale` / `formatError` | 可选接入 |
| UI Provider / 插件用 `messages` 覆盖文案（`labels` 仅为别名） | 可选；组件 `labels` prop 仍可用 |
| React `AccountKitProvider` 可传 `i18n`（订阅 `languageChanged`）；Vue 插件可传 `i18n` | 可选；`followI18next` / `followVueI18n` 仍可用 |

`SESSION_REPLACED` 的字符串 `detail` 在两种语言下都仍是字面量 `SESSION_REPLACED`。

### 宿主迁移

```python
# 旧：if detail == "Incorrect username or password"
# 新：
code = body.get("code") or (detail.get("code") if isinstance(detail, dict) else None)
if code == "INVALID_CREDENTIALS":
    ...
```

覆盖文案：

```python
AccountKitConfig(
    jwt_secret="...",
    messages_override={"zh-CN": {"INVALID_CREDENTIALS": "账号或密码不对"}},
)
```

前端：用 `AccountKitProvider` / `accountKitI18n` / `provideAccountI18n`。可传 `messages` 覆盖目录；React 可把 i18next 实例交给 `i18n` prop，Vue 插件同样接受 `i18n`。`createAccountClient({ getLocale: followVueI18n(i18n) })` 或 `{ getLocale: () => i18n.language }` 自动带 `X-Locale`。详见 [i18n.md](i18n.md)。

---

## 升级至 0.2.3（单一管理员与后台安全）

应用层改动随包升级即生效，**不必改宿主代码**即可获得：

- 管理员登录默认 5 次失败锁定 15 分钟（`admin_login_lockout_attempts=5`）
- `PATCH` / `DELETE` 不能再改 `is_admin`、不能删停管理员
- 登录审计 meta 含 `is_admin`
- 管理员 `POST /2fa/setup` 默认必须带当前密码
- 后台路由不再接受 `?token=`
- 撤审批后 access token 立刻失效

原先靠 `PATCH {admin}/users/{id}` 提权或贬谪管理员的脚本会收到 400 `ADMIN_FLAG_IMMUTABLE`。改为宿主侧 `ensure_admin` 或直接写库（仅用于引导）。

### 数据库

新增部分唯一索引：至多一行 `auth.users.is_admin = true`。

**用 Python（推荐，每次启动可跑）：**

```python
from account_kit import ensure_schema

await ensure_schema(engine)
```

`ensure_schema` / `init_db` / `ensure_schema_sync` 都会尝试创建 `uq_users_single_admin`。

**用手写 SQL（无 Alembic 的宿主）：** 在已执行 `upgrade_0_2_2.sql` 的库上再跑包内

`account_kit/sql/upgrade_0_2_3.sql`

（`account_kit.schema_setup.upgrade_sql("0.2.3")` 可读到同一份。）

### 库里已经有多名管理员

**不会破坏性失败。** `ensure_schema` 和 upgrade SQL 发现 `count(*) WHERE is_admin = true > 1` 时跳过建索引，并打 warning（Python logger `account_kit.schema`，SQL 为 `RAISE WARNING`）。

处理步骤：

```sql
SELECT id, username, email, is_active
FROM auth.users
WHERE is_admin = true;
```

只保留一名管理员，其余改为普通用户：

```sql
UPDATE auth.users
SET is_admin = false
WHERE id <> '<留下的管理员 UUID>';
```

然后建索引：

```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_single_admin
  ON auth.users (is_admin) WHERE is_admin = true;
```

或再跑一次 `ensure_schema` / `upgrade_0_2_3.sql`。

索引未建期间，应用层 API 仍然拒绝第二名管理员，但并发直写库可能插入第二行，请尽快收束。

### 行为变化清单

| 变化 | 兼容性 |
|---|---|
| `PATCH` 带 `is_admin` 400 | 破坏：宿主提权脚本需改为 `ensure_admin` / 写库 |
| 删除/停用管理员 400 | 破坏：清库脚本需跳过管理员 |
| 管理员 lockout 默认开 | 管理员连错 5 次会 429，普通用户默认不受影响 |
| `?token=` 后台 401 | 头像 GET 仍可用 query token |
| 撤审批后 `/me` 403 | 原先 access 仍可用直到过期 |
| `ensure_admin` 拒绝接管同名非管理员 | demo setup 对非空库不再劫持账号 |

---

## 升级至 0.2.2

### 1. 数据库结构升级 (必做)

0.2.2 版本新增了 4 张核心数据表，用于安全状态持久化与新特性支持，**已有数据表的列与约束完全未做更改**：
- `auth.rate_limit_counters`（分布式频控限流与登录失败计数）
- `auth.two_factor_challenges`（跨实例两步验证登录挑战）
- `auth.refresh_tokens`（刷新令牌家族与轮换记录）
- `auth.captcha_challenges`（内置图形验证码挑战）

#### 迁移执行方式：
- **无迁移框架宿主（推荐）**：在宿主应用启动事件（Lifespan）中调用 `await ensure_schema(engine)`（同步引擎可用 `ensure_schema_sync(engine)`）。该方法内部幂等执行 `CREATE SCHEMA IF NOT EXISTS auth` 及表结构补齐，可安全在每次服务启动时运行。
- **全新数据库**：直接调用 `await init_db(engine)` 或 SQLAlchemy 原生 `Base.metadata.create_all` 均会自动创建全部表结构。
- **使用 Alembic 的宿主**：执行或合并随包附带的 SQL 脚本：
  ```python
  from account_kit.schema_setup import upgrade_sql
  sql_script = upgrade_sql("0.2.2")  # 读取包内 sql/upgrade_0_2_2.sql 内容
  ```

---

### 2. `PATCH /me` 修改邮箱行为变动

在 0.2.1 及更早版本中，用户资料修改端点允许直接提交 `email` 字段进行更新。在 0.2.2 中：
- `profile_email_change` 默认值变更为 `"verify"`：若请求体包含 `email`，必须同时传入 `email_code`（通过 `/me/email/send-code` 预先发至新邮箱）以及当前密码 `current_password`，否则服务端直接返回 `400 EMAIL_VERIFICATION_REQUIRED`。
- **前端适配**：建议接入界面包的 `ChangeEmailForm` 组件或引导至独立换绑端点 `POST /me/email`。
- **兼容过渡方案**：若宿主旧版前端尚未适配验证码流程，可在 `AccountKitConfig` 中显式设置：
  ```python
  AccountKitConfig(..., profile_email_change="direct")
  ```
  设置为 `"direct"` 可暂时恢复为旧版不校验邮箱验证码的行为（不推荐长期使用）。

---

### 3. 短期安全状态存储后端变更

- **默认行为**：`state_backend="db"`。登录失败计数、各端点限流计数、2FA 挑战及图形验证码统一持久化在 PostgreSQL 数据库中，实现跨多工作进程、跨容器集群的状态共享，服务重启不丢失。
- **切回内存**：若项目为单进程且不希望产生数据库频控读写，可显式配置 `state_backend="memory"` 恢复为 0.2.1 的进程内内存存储。
- **单元测试注意**：在 `state_backend="db"` 模式下，旧代码调用 `login_fail_tracker.clear_all()` 不再会清空数据库中的计数表。测试环境建议在配置中指定 `state_backend="memory"`，或在测试夹具中主动清空 `auth.rate_limit_counters` 表。

---

### 4. 账号库内置注册 `/logout` 端点

- 0.2.2 在 `mount_account` 中默认自动挂载了注销端点（`logout_enabled=True`，路径默认为 `{api_prefix}/logout`）。
- 该端点支持无 Body、JSON 或 Form 提交，宽容处理过期 Token，并能自动吊销关联的会话及 Refresh Token。
- **注意**：如果宿主应用此前在 `mount_account` 之后自行定义了相同路径的注销路由，宿主路由可能会被覆盖。如需完全保留宿主自建路由，可在配置中设 `logout_enabled=False` 或修改 `logout_path`。

---

### 5. 内部底层 API 变更为异步 (async)

为了配合数据库存储后端，以下内部服务层函数调整为异步并要求传入 `db: AsyncSession`：
- `mfa_required(db, ...)`
- `captcha.*` 下的校验与清理逻辑
- 2FA 挑战管理：`create_challenge(db, ...)`、`load_challenge(db, ...)`、`save_challenge(db, ...)`、`discard_challenge(db, ...)`
- 旧版同步的 `challenge_store` 仍然保留可导入，调用不会报错但不再具有实际持久化效力。

---

### 6. 新增安全功能一览

- **验证码防爆破与限流**：单邮箱单用途输错达到 `verify_code_max_attempts`（默认 5 次）将自动作废并锁定；全站验证码发信 IP/邮箱频控上线。
- **刷新令牌 (Refresh Token)**：支持可选开启 `refresh_token_enabled=True`，具备轮换机制与令牌重用安全下线防御。
- **账号自助注销**：支持可选开启 `self_delete_enabled=True`，并提供物理删除 (`"hard"`) 与数据脱敏软删除 (`"soft"`) 两种模式。
- **安全审计日志**：自动记录密码修改、登录失败、2FA 变更、权限修改等敏感事件至 `auth.auth_audit_logs` 表，支持后台分页查询。
- **内置图形验证码**：支持通过 `captcha_builtin=True` 开箱即用生成图片验证码。

---

## 升级至 0.2.0

### 1. 邮件模板覆盖机制
- **内置模板体系**：两步验证相关邮件（`login_2fa` / `disable_2fa`）默认使用 `two_factor_login_{zh,en}.html` 和 `two_factor_disable_{zh,en}.html`；其他用途默认使用 `verification_{lang}.html`。
- **宿主自定义覆盖**：
  - 配置 `email_template_dir`：Jinja2 模板引擎将优先从该目录加载同名模板文件，找不到时自动回退到包内默认模板。
  - 配置 `email_template_map`：可将指定 `purpose` 映射至宿主指定的相对路径模板文件（支持 `{lang}` 语言占位符）。

### 2. 独立修改密码端点
- 新增 `POST {api_prefix}/change-password` 端点，请求体为 `{ "old_password", "new_password" }`。
- 默认直接通过校验旧密码完成修改，无需邮箱验证码；若宿主需要更严格的安全控制，可配置 `change_password_require_email_code=True` 强制要求附带验证码。
- 修改成功后会自动吊销全部受信任设备并销毁未完成的 2FA 挑战；在单设备模式下将清空会话。

### 3. 可选用户头像系统
- 新增用户头像支持（默认关闭，配置 `avatar_enabled=True` 开启）。
- 由宿主应用注入 `avatar_save`、`avatar_delete`、`avatar_open` 存储回调，kit 自身不强制依赖图像处理库（Pillow）。
- 提供端点：`POST /me/avatar`、`DELETE /me/avatar`、`GET /users/{id}/avatar`。

### 4. 角色变更申请查询
- 新增 `GET {api_prefix}/role-change-requests/me` 端点，允许当前登录用户查询自身待审核的角色变更申请。
