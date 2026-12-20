import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import { AccountApiError, ensureAccountStyle, type AccountClient, type AccountUser, type TokenPair } from "./client"
import { CodeInputRow } from "./authShell"
import { useAccountI18n, useKitLocale } from "./i18n"
import { resolveFormLabels, type FormLabels } from "./labels"
import { getMfaChallenge, type MfaChallenge } from "./mfa"
import { useSendCode } from "./sendCode"
import {
  DEFAULT_PASSWORD_MIN_LENGTH,
  formatError,
  formatPolicyIssue,
  interpolate,
  passwordPolicyIssue,
  usernamePolicyIssue,
  type DeepPartial,
} from "./utils"

export type LoginSuccessExtra = { username: string; password: string; tokens: TokenPair }

export function LoginForm({
  client,
  deviceName,
  defaultUsername,
  defaultPassword,
  trustedDeviceToken,
  beforeSubmit,
  onSuccess,
  onTokens,
  onMfa,
  language,
  labels,
  children,
}: {
  client: AccountClient
  deviceName?: string
  defaultUsername?: string
  defaultPassword?: string
  trustedDeviceToken?: string | ((username: string) => string)
  beforeSubmit?: (payload: { username: string; password: string }) => boolean | void | Promise<boolean | void>
  onSuccess: (token: string, extra?: LoginSuccessExtra) => void
  onTokens?: (tokens: TokenPair) => void
  onMfa?: (challenge: MfaChallenge & { username: string; password: string; force: boolean }) => void
  language?: string
  labels?: DeepPartial<FormLabels> | null
  children?: ReactNode
}) {
  ensureAccountStyle()
  const locale = useKitLocale(language)
  const { messages } = useAccountI18n()
  const L = useMemo(() => resolveFormLabels(locale, labels, messages), [locale, labels, messages])
  const [username, setUsername] = useState(defaultUsername || "")
  const [password, setPassword] = useState(defaultPassword || "")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [force, setForce] = useState(false)
  const [captchaNeeded, setCaptchaNeeded] = useState(false)
  const [captchaId, setCaptchaId] = useState("")
  const [captchaImage, setCaptchaImage] = useState("")
  const [captchaCode, setCaptchaCode] = useState("")

  async function loadCaptcha() {
    setCaptchaId("")
    setCaptchaImage("")
    setCaptchaCode("")
    if (typeof client.captcha !== "function") return
    try {
      const data = await client.captcha()
      setCaptchaId(data.captcha_id || "")
      setCaptchaImage(data.image_base64 ? `data:image/png;base64,${data.image_base64}` : "")
    } catch {
      setError(L.captchaLoadFailed)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError("")
    if (captchaNeeded && (!captchaId || !captchaCode.trim())) {
      setError(L.captchaEnter)
      return
    }
    setBusy(true)
    const usedCaptcha = captchaNeeded
    try {
      if (beforeSubmit) {
        const ok = await beforeSubmit({ username, password })
        if (ok === false) return
      }
      const name = username.trim()
      const trusted = typeof trustedDeviceToken === "function" ? trustedDeviceToken(name) : trustedDeviceToken
      const token = await client.login(name, password, {
        force,
        deviceName: deviceName || undefined,
        trustedDeviceToken: trusted || undefined,
        captchaId: usedCaptcha ? captchaId : undefined,
        captchaCode: usedCaptcha ? captchaCode.trim() : undefined,
      })
      setCaptchaNeeded(false)
      onTokens?.(token)
      onSuccess(token.access_token, { username, password, tokens: token })
    } catch (err) {
      const body = err instanceof AccountApiError ? err.body : null
      const detail =
        body && typeof body === "object" && "detail" in body
          ? (body as { detail?: { code?: string; device_name?: string; captcha_required?: boolean } | string }).detail
          : null
      const info = detail && typeof detail === "object" ? detail : null
      const status = err instanceof AccountApiError ? err.status : 0
      const code = info?.code
      if (usedCaptcha) setCaptchaNeeded(false)
      if (status === 428 || code === "CAPTCHA_REQUIRED" || code === "CAPTCHA_INVALID" || info?.captcha_required) {
        setCaptchaNeeded(true)
        await loadCaptcha()
        setError(
          code === "CAPTCHA_INVALID"
            ? L.captchaInvalid
            : status === 428 || code === "CAPTCHA_REQUIRED"
              ? L.captchaEnter
              : formatError(err, L, locale),
        )
      } else if (status === 409 && code === "ALREADY_LOGGED_IN") {
        setForce(true)
        setError(interpolate(L.alreadyLoggedIn, { device: info?.device_name || L.errors.UNKNOWN_DEVICE }))
      } else {
        const mfa = getMfaChallenge(err)
        if (mfa && onMfa) {
          onMfa({ ...mfa, username, password, force })
          return
        }
        setError(formatError(err, L, locale))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ak-form" onSubmit={submit}>
      <label>
        {L.usernameOrEmail}
        <input name="username" value={username} autoComplete="username" onChange={(event) => setUsername(event.target.value)} />
      </label>
      <label>
        {L.password}
        <input name="password" type="password" value={password} autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} />
      </label>
      {captchaNeeded ? (
        <CodeInputRow
          label={L.captcha}
          value={captchaCode}
          placeholder={L.captchaPlaceholder}
          onChange={setCaptchaCode}
          imageSrc={captchaImage || undefined}
          onImageClick={() => void loadCaptcha()}
          buttonText={L.captchaRefresh}
          onButtonClick={() => void loadCaptcha()}
        />
      ) : null}
      {children}
      {error ? <p className="ak-error">{error}</p> : null}
      <button type="submit" disabled={busy}>
        {busy ? L.loggingIn : force ? L.forceLogin : L.login}
      </button>
    </form>
  )
}

export function RegisterForm({
  client,
  language,
  labels,
  emailCodeRequired = true,
  onSuccess,
}: {
  client: AccountClient
  language?: string
  labels?: DeepPartial<FormLabels> | null
  /** False hides the email-code row (host register_email_code_required=false). */
  emailCodeRequired?: boolean
  onSuccess: (user: AccountUser) => void
}) {
  ensureAccountStyle()
  const locale = useKitLocale(language)
  const { messages } = useAccountI18n()
  const L = useMemo(() => resolveFormLabels(locale, labels, messages), [locale, labels, messages])
  const [username, setUsername] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [fullName, setFullName] = useState("")
  const [institution, setInstitution] = useState("")
  const [gender, setGender] = useState("")
  const [birth, setBirth] = useState("")
  const [code, setCode] = useState("")
  const [role, setRole] = useState("")
  const [roles, setRoles] = useState<Array<{ code: string; name: string }>>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(false)
  const send = useSendCode({ requireEmail: true })

  useEffect(() => {
    let alive = true
    client
      .roles()
      .then((items) => {
        if (alive) setRoles(items)
      })
      .catch(() => {
        if (alive) setRoles([])
      })
    return () => {
      alive = false
    }
  }, [client])

  async function sendCode() {
    setError("")
    await send.run(() => client.sendCode(email.trim(), "register", locale), {
      email,
      labels: L,
      locale,
      extraHints: { EMAIL_TAKEN: L.emailTakenHint },
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError("")
    const usernameIssue = usernamePolicyIssue(username)
    if (usernameIssue) {
      setError(formatPolicyIssue(usernameIssue, L, locale))
      return
    }
    const passwordIssue = passwordPolicyIssue(password)
    if (passwordIssue) {
      setError(formatPolicyIssue(passwordIssue, L, locale))
      return
    }
    setBusy(true)
    try {
      const user = await client.register({
        username: username.trim(),
        email: email.trim(),
        password,
        code: emailCodeRequired ? code.trim() : "",
        full_name: fullName.trim() || undefined,
        institution: institution.trim() || undefined,
        gender: gender || undefined,
        birth_year_month: birth || undefined,
        role: role || undefined,
      })
      setPending(user?.approval_status === "pending")
      onSuccess(user)
    } catch (err) {
      setError(formatError(err, L, locale))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ak-form" onSubmit={submit}>
      <label>
        {L.username}
        <input value={username} autoComplete="username" onChange={(event) => setUsername(event.target.value)} />
      </label>
      <label>
        {L.email}
        <input type="email" value={email} autoComplete="email" onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label>
        {L.password}
        <input type="password" value={password} autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} />
      </label>
      <p className="ak-hint">{interpolate(L.passwordRules, { min: DEFAULT_PASSWORD_MIN_LENGTH })}</p>
      <label>
        {L.fullNameOptional}
        <input value={fullName} autoComplete="name" onChange={(event) => setFullName(event.target.value)} />
      </label>
      <label>
        {L.institutionOptional}
        <input value={institution} onChange={(event) => setInstitution(event.target.value)} />
      </label>
      <label>
        {L.genderOptional}
        <select value={gender} onChange={(event) => setGender(event.target.value)}>
          <option value="">{L.genderUnspecified}</option>
          <option value="male">{L.genderMale}</option>
          <option value="female">{L.genderFemale}</option>
        </select>
      </label>
      <label>
        {L.birthOptional}
        <input type="month" value={birth} onChange={(event) => setBirth(event.target.value)} />
      </label>
      {emailCodeRequired ? (
        <CodeInputRow
          label={L.code}
          value={code}
          maxLength={6}
          inputMode="numeric"
          autoComplete="one-time-code"
          onChange={setCode}
          buttonText={send.buttonText(L, L.sendCode, email)}
          buttonDisabled={send.buttonDisabled(email)}
          onButtonClick={() => void sendCode()}
        />
      ) : null}
      {roles.length ? (
        <label>
          {L.role}
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">{L.roleDefault}</option>
            {roles.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {pending ? <p className="ak-success">{L.registerPending}</p> : null}
      {send.info ? <p className="ak-success">{send.info}</p> : null}
      {error || send.error ? <p className="ak-error">{error || send.error}</p> : null}
      <button type="submit" disabled={busy}>
        {busy ? L.submitting : L.register}
      </button>
    </form>
  )
}

export function ResetPasswordForm({
  client,
  language,
  labels,
  onSuccess,
}: {
  client: AccountClient
  language?: string
  labels?: DeepPartial<FormLabels> | null
  onSuccess: () => void
}) {
  ensureAccountStyle()
  const locale = useKitLocale(language)
  const { messages } = useAccountI18n()
  const L = useMemo(() => resolveFormLabels(locale, labels, messages), [locale, labels, messages])
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const send = useSendCode({ requireEmail: true })

  async function sendCode() {
    setError("")
    await send.run(() => client.sendCode(email.trim(), "reset_password", locale), {
      email,
      labels: L,
      locale,
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError("")
    const passwordIssue = passwordPolicyIssue(password)
    if (passwordIssue) {
      setError(formatPolicyIssue(passwordIssue, L, locale))
      return
    }
    setBusy(true)
    try {
      await client.resetPassword(email.trim(), code.trim(), password)
      onSuccess()
    } catch (err) {
      setError(formatError(err, L, locale))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ak-form" onSubmit={submit}>
      <label>
        {L.email}
        <input type="email" value={email} autoComplete="email" onChange={(event) => setEmail(event.target.value)} />
      </label>
      <CodeInputRow
        label={L.code}
        value={code}
        maxLength={6}
        inputMode="numeric"
        autoComplete="one-time-code"
        onChange={setCode}
        buttonText={send.buttonText(L, L.sendCode, email)}
        buttonDisabled={send.buttonDisabled(email)}
        onButtonClick={() => void sendCode()}
      />
      <label>
        {L.newPassword}
        <input type="password" value={password} autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} />
      </label>
      <p className="ak-hint">{interpolate(L.passwordRules, { min: DEFAULT_PASSWORD_MIN_LENGTH })}</p>
      {send.info ? <p className="ak-success">{send.info}</p> : null}
      {error || send.error ? <p className="ak-error">{error || send.error}</p> : null}
      <button type="submit" disabled={busy}>
        {busy ? L.submitting : L.resetPassword}
      </button>
    </form>
  )
}
