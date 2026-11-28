import { AccountApiError } from "./client"
import { defaultErrorLabels } from "./errors"

export type KitLocale = "zh-CN" | "en"

export function interpolate(template: string, params?: Record<string, string | number | undefined>) {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = params[key]
    return value == null ? `{${key}}` : String(value)
  })
}

export function resolveLocale(language?: string | null): KitLocale {
  const text = String(language || "zh-CN").trim().replace(/_/g, "-")
  const low = text.toLowerCase()
  if (low === "en" || low.startsWith("en-")) return "en"
  return "zh-CN"
}

export function messageOf(error: unknown, fallback?: string) {
  const text = fallback ?? defaultErrorLabels[resolveLocale()].REQUEST_FAILED
  if (error instanceof AccountApiError) return error.message || text
  if (error instanceof Error) return error.message
  return text
}

export function errorCodeOf(error: unknown): string | undefined {
  return error instanceof AccountApiError ? error.code : undefined
}

export function errorParamsOf(error: unknown): Record<string, string | number> {
  if (!(error instanceof AccountApiError) || !error.body || typeof error.body !== "object") return {}
  const body = error.body as { params?: unknown; detail?: unknown }
  const out: Record<string, string | number> = {}
  if (body.params && typeof body.params === "object") {
    for (const [key, value] of Object.entries(body.params as Record<string, unknown>)) {
      if (typeof value === "string" || typeof value === "number") out[key] = value
    }
  }
  const detail = body.detail
  if (detail && typeof detail === "object") {
    for (const key of ["attempts_left", "retry_after", "device_name", "allowed", "reason", "orphan_username", "min"]) {
      const value = (detail as Record<string, unknown>)[key]
      if (typeof value === "string" || typeof value === "number") out[key] = value
    }
  }
  return out
}

/** Map host transitional codes (dedd ``USER_*``) onto kit 0.7.0 codes. */
export function canonicalErrorCode(code?: string | null): string | undefined {
  if (!code) return undefined
  if (code === "USER_PENDING") return "ACCOUNT_PENDING"
  if (code === "USER_REJECTED" || code === "USER_REJECTED_WITH_REASON") return "ACCOUNT_REJECTED"
  return code
}

export function formatError(
  error: unknown,
  labels?: { errors?: Record<string, string>; error?: string } | null,
  locale?: string,
): string {
  const loc = resolveLocale(locale)
  const fallback = labels?.error || labels?.errors?.REQUEST_FAILED || defaultErrorLabels[loc].REQUEST_FAILED
  let code = canonicalErrorCode(errorCodeOf(error))
  const params = errorParamsOf(error)
  if (code === "ACCOUNT_REJECTED" && params.reason) code = "ACCOUNT_REJECTED_WITH_REASON"
  const table: Record<string, string> = { ...defaultErrorLabels[loc], ...(labels?.errors || {}) }
  if (code && table[code]) return interpolate(table[code], params)
  return messageOf(error, fallback)
}

/** Default kit 0.8.0 ``password_min_length``. */
export const DEFAULT_PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72
export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 50
/** ASCII punctuation except space; same as Python ``string.punctuation``. */
export const PASSWORD_SPECIAL_CHARS = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"
export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

export type UsernamePasswordPolicyCode = "USERNAME_INVALID" | "PASSWORD_TOO_SHORT" | "PASSWORD_TOO_LONG" | "PASSWORD_TOO_WEAK"

export type PolicyIssue = {
  code: UsernamePasswordPolicyCode
  params?: Record<string, string | number>
}

/** Charset and length only; reserved / admin-like names are host-configurable and left to the server. */
export function usernamePolicyIssue(username: string): PolicyIssue | null {
  const name = String(username ?? "").trim()
  if (!name || name.length < USERNAME_MIN_LENGTH || name.length > USERNAME_MAX_LENGTH || !USERNAME_RE.test(name)) {
    return { code: "USERNAME_INVALID" }
  }
  return null
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

/** Matches server default complexity: min length, then 72-byte cap, then letter + digit + ASCII special. */
export function passwordPolicyIssue(password: string, options?: { minLength?: number }): PolicyIssue | null {
  const minLength = options?.minLength ?? DEFAULT_PASSWORD_MIN_LENGTH
  if (password == null || password.length < minLength) {
    return { code: "PASSWORD_TOO_SHORT", params: { min: minLength } }
  }
  if (utf8ByteLength(password) > PASSWORD_MAX_BYTES) {
    return { code: "PASSWORD_TOO_LONG" }
  }
  const special = PASSWORD_SPECIAL_CHARS
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password) || ![...password].some((ch) => special.includes(ch))) {
    return { code: "PASSWORD_TOO_WEAK" }
  }
  return null
}

export function formatPolicyIssue(
  issue: PolicyIssue,
  labels?: { errors?: Record<string, string>; error?: string } | null,
  locale?: string,
): string {
  const loc = resolveLocale(locale)
  const table: Record<string, string> = { ...defaultErrorLabels[loc], ...(labels?.errors || {}) }
  if (table[issue.code]) return interpolate(table[issue.code], issue.params)
  return issue.code
}

/** Default / fallback resend wait, matching server ``otp_resend_window_seconds``. */
export const DEFAULT_SEND_CODE_COOLDOWN = 120

const SEND_CODE_RATE_LIMIT_CODES = new Set(["EMAIL_CODE_TOO_FREQUENT", "RATE_LIMITED", "SEND_CODE_RATE_LIMITED"])

/** Simple front-end check: local-part, ``@``, domain containing a dot. */
export function isSimpleEmail(value: string): boolean {
  const email = String(value || "").trim()
  const at = email.indexOf("@")
  if (at <= 0 || /\s/.test(email)) return false
  const domain = email.slice(at + 1)
  return domain.includes(".")
}

export function isSendCodeRateLimited(code?: string | null): boolean {
  const resolved = canonicalErrorCode(code) || code || ""
  return SEND_CODE_RATE_LIMIT_CODES.has(resolved)
}

export function cooldownFromResult(result?: { cooldown?: number } | null): number {
  const n = Number(result?.cooldown)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_SEND_CODE_COOLDOWN
}

export function retryAfterFromError(error: unknown): number {
  const n = Number(errorParamsOf(error).retry_after)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_SEND_CODE_COOLDOWN
}

export function textOf(event: Event) {
  return (event.target as HTMLInputElement).value
}

export function formatDateTime(iso?: string | null, locale?: string) {
  if (!iso) return "—"
  const stamped = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`
  const date = new Date(stamped)
  const tag = resolveLocale(locale) === "en" ? "en" : "zh-CN"
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(tag)
}

export function initialsOf(user?: { full_name?: string | null; username?: string | null } | null) {
  const name = (user?.full_name || user?.username || "").trim()
  return name ? name.slice(0, 1).toUpperCase() : "?"
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

export function mergeLabels<T extends object>(base: T, override?: DeepPartial<T> | null): T {
  if (!override) return base
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const key of Object.keys(override)) {
    const next = (override as Record<string, unknown>)[key]
    const prev = out[key]
    if (isRecord(prev) && isRecord(next)) out[key] = mergeLabels(prev, next)
    else if (next !== undefined) out[key] = next
  }
  return out as T
}
