import { defaultErrorLabels } from "./errors"
import { mergeLabels, resolveLocale, type DeepPartial, type KitLocale } from "./utils"

export type TwoFactorLabels = {
  title: string
  description: string
  statusOn: string
  statusOff: string
  enable: string
  disable: string
  regenerate: string
  next: string
  done: string
  verify: string
  verifying: string
  copy: string
  copied: string
  download: string
  recoveryFileTitle: string
  recoveryFileAccount: string
  recoveryFileGenerated: string
  recoveryFileOnce: string
  currentPassword: string
  enterCode: string
  recoveryCode: string
  scanStep1: string
  scanStep2: string
  manualEntry: string
  recoveryTitle: string
  recoveryHint: string
  recoverySavedAck: string
  recoveryRemaining: string
  enabledOk: string
  disabledOk: string
  disableTitle: string
  regenerateTitle: string
  disableHint: string
  skipDisable: string
  emailCode: string
  emailCodePlaceholder: string
  sendEmailCode: string
  sending: string
  resendIn: string
  emailSentTo: string
  trustedDevices: string
  trustedDevicesHint: string
  noTrustedDevices: string
  revoke: string
  revokeAll: string
  lastUsed: string
  expires: string
  loading: string
  cancel: string
  error: string
  qrUnavailable: string
  login: {
    title: string
    hint: string
    recoveryHint: string
    trustDevice: string
    useRecovery: string
    useApp: string
    emailTitle: string
    emailHint: string
    skip: string
    alreadyLoggedInTitle: string
    alreadyLoggedInBody: string
    unsavedDataWarning: string
    forceLoginConfirm: string
    forceLoginCancel: string
    unknownDevice: string
  }
  errors: Record<string, string>
}

export type ProfileLabels = {
  fullName: string
  institution: string
  gender: string
  genderMale: string
  genderFemale: string
  genderUnspecified: string
  birth: string
  save: string
  saving: string
  saved: string
  changePassword: string
  /** 0.5.1: heading when the account has no password yet (``password_set=false``). */
  setPassword: string
  setPasswordHint: string
  oldPassword: string
  newPassword: string
  confirmPassword: string
  passwordMismatch: string
  passwordChanged: string
  /** 0.8.0: rule hint under the new-password field (default min 8 + letter/digit/special). */
  passwordRules: string
  /** 0.8.0: reusable banner/modal copy when ``/me.password_must_change`` is true. */
  passwordMustChange: string
  uploadAvatar: string
  deleteAvatar: string
  uploading: string
  avatarHint: string
  error: string
  // 0.2.2
  emailCode: string
  emailCodePlaceholder: string
  sendCode: string
  sending: string
  resendIn: string
  codeSent: string
  codeSentTo: string
  passwordEmailCodeHint: string
  changeEmail: string
  currentEmail: string
  newEmail: string
  confirmChangeEmail: string
  emailChanged: string
  deleteAccount: string
  deleteAccountHint: string
  deleteAccountConfirm: string
  deleteAccountTyped: string
  accountDeleted: string
  twoFactorCode: string
  logout: string
  logoutAll: string
  loggingOut: string
  captcha: string
  captchaPlaceholder: string
  captchaRefresh: string
  captchaLoadFailed: string
}

export type FormLabels = {
  username: string
  /** 0.8.1: LoginForm identifier; RegisterForm still uses ``username``. */
  usernameOrEmail: string
  password: string
  email: string
  fullNameOptional: string
  institutionOptional: string
  genderOptional: string
  genderUnspecified: string
  genderMale: string
  genderFemale: string
  birthOptional: string
  code: string
  sendCode: string
  sending: string
  resendIn: string
  codeSent: string
  codeSentTo: string
  emailTakenHint: string
  role: string
  roleDefault: string
  newPassword: string
  submit: string
  submitting: string
  register: string
  login: string
  loggingIn: string
  forceLogin: string
  resetPassword: string
  captcha: string
  captchaPlaceholder: string
  captchaRefresh: string
  captchaLoadFailed: string
  captchaEnter: string
  captchaInvalid: string
  alreadyLoggedIn: string
  /** Shown after register when ``approval_status === "pending"``. */
  registerPending: string
  /** 0.8.0: rule hint under the password field (default min 8 + letter/digit/special). */
  passwordRules: string
  error: string
  errors: Record<string, string>
}

export type ApprovalLabels = {
  pending: string
  approved: string
  rejected: string
}

export type SsoLabels = {
  bindTitle: string
  bindHint: string
  bindExisting: string
  createAccount: string
  createConfirm: string
  identityLabel: string
  identityEmail: string
  identityName: string
  ticketExpired: string
  ticketExpiresIn: string
  pendingTitle: string
  rejectedTitle: string
  section: string
  bound: string
  unbound: string
  bind: string
  unbind: string
  emailMasked: string
  unbindNeedPassword: string
  unbindHint: string
  unbindConfirm: string
  boundOk: string
  unboundOk: string
  loading: string
  error: string
  cancel: string
  currentPassword: string
  usernameOrEmail: string
  reclaimHint: string
  reclaimConfirm: string
  createDisabled: string
  backToLogin: string
}

export type WechatLabels = {
  title: string
  hint: string
  scanned: string
  refresh: string
  expired: string
  waiting: string
  expiresIn: string
  notConfigured: string
  unboundHint: string
  bindExisting: string
  registerTab: string
  bound: string
  unbound: string
  bind: string
  unbind: string
  openid: string
  unbindHint: string
  unbindConfirm: string
  boundOk: string
  unboundOk: string
  loading: string
  error: string
  cancel: string
  currentPassword: string
}

const twoFactorZh: TwoFactorLabels = {
  title: "两步验证",
  description: "开启后，登录时除密码外还需输入验证器应用（如谷歌身份验证器）生成的 6 位动态码。",
  statusOn: "已开启",
  statusOff: "未开启",
  enable: "启用两步验证",
  disable: "关闭两步验证",
  regenerate: "重新生成恢复码",
  next: "下一步",
  done: "完成",
  verify: "验证",
  verifying: "验证中…",
  copy: "复制",
  copied: "已复制到剪贴板",
  download: "下载文本文件",
  recoveryFileTitle: "{brand} - 两步验证恢复码",
  recoveryFileAccount: "账号: {username}",
  recoveryFileGenerated: "生成时间: {time}",
  recoveryFileOnce: "每个恢复码只能使用一次",
  currentPassword: "当前密码",
  enterCode: "验证器中的 6 位验证码",
  recoveryCode: "恢复码",
  scanStep1: "在手机上打开验证器应用，扫描下方二维码（或手动输入密钥）。",
  scanStep2: "输入应用显示的 6 位验证码完成绑定。",
  manualEntry: "无法扫码？手动输入密钥：",
  recoveryTitle: "请保存恢复码",
  recoveryHint: "手机丢失或无法使用验证器时，可用恢复码登录。每个恢复码只能使用一次，且仅显示这一次，请妥善保存。",
  recoverySavedAck: "我已妥善保存这些恢复码",
  recoveryRemaining: "剩余可用恢复码：{n} 个",
  enabledOk: "两步验证已开启",
  disabledOk: "两步验证已关闭",
  disableTitle: "关闭两步验证",
  regenerateTitle: "重新生成恢复码（旧恢复码将全部失效）",
  disableHint: "关闭需要验证当前密码，并输入验证器验证码或恢复码；无法使用验证器时可选择“跳过两步验证”，改用邮箱验证码。关闭后所有受信设备与恢复码将一并失效。",
  skipDisable: "跳过两步验证（改用邮箱验证码）",
  emailCode: "邮箱验证码",
  emailCodePlaceholder: "6 位邮箱验证码",
  sendEmailCode: "发送验证码",
  sending: "发送中…",
  resendIn: "{s} 秒后重发",
  emailSentTo: "验证码已发送至 {email}",
  trustedDevices: "受信设备",
  trustedDevicesHint: "勾选“这是我的私人设备”登录后，该设备 {days} 天内无需再输入验证码。修改密码或关闭两步验证会使所有受信设备失效。",
  noTrustedDevices: "暂无受信设备",
  revoke: "移除",
  revokeAll: "全部移除",
  lastUsed: "最近使用",
  expires: "到期",
  loading: "加载中…",
  cancel: "取消",
  error: "请求失败",
  qrUnavailable: "未能生成二维码，请使用下方密钥手动添加。",
  login: {
    title: "两步验证",
    hint: "请输入验证器应用 中显示的 6 位验证码。",
    recoveryHint: "请输入一个未使用过的恢复码（格式 xxxx-xxxx）。",
    trustDevice: "这是我的私人设备（{days} 天内免验证）",
    useRecovery: "使用恢复码",
    useApp: "使用验证器验证码",
    emailTitle: "邮箱验证码登录",
    emailHint: "验证码已发送到账号绑定的邮箱，输入后即可登录。两步验证仍保持开启。",
    skip: "跳过两步验证（发送邮箱验证码登录）",
    alreadyLoggedInTitle: "已在其他设备登录",
    alreadyLoggedInBody: "该账号已在设备「{device}」登录。强制登录将注销其他端。",
    unsavedDataWarning: "其他端未保存的数据可能丢失。",
    forceLoginConfirm: "强制登录",
    forceLoginCancel: "取消",
    unknownDevice: "未知设备",
  },
  errors: {
    PASSWORD_INCORRECT: "密码错误",
    MFA_CODE_REQUIRED: "请输入验证码",
    MFA_CODE_INVALID: "验证码错误，请重试",
    MFA_CHALLENGE_INVALID: "登录验证已过期，请重新输入密码登录",
    MFA_TOO_MANY_ATTEMPTS: "验证码错误次数过多，请重新登录",
    MFA_ALREADY_VERIFIED: "已完成验证，请继续登录",
    RATE_LIMITED: "尝试次数过多，请稍后再试",
    TWO_FACTOR_ALREADY_ENABLED: "两步验证已开启",
    TWO_FACTOR_NOT_ENABLED: "两步验证未开启",
    TWO_FACTOR_SETUP_REQUIRED: "请先生成二维码",
    TWO_FACTOR_SETUP_EXPIRED: "二维码已过期，请重新开始",
    TWO_FACTOR_CODE_INVALID: "验证码错误，请确认手机时间准确后重试",
    EMAIL_UNAVAILABLE: "账号未绑定邮箱",
    EMAIL_CODE_INVALID: "邮箱验证码错误或已失效",
    EMAIL_CODE_TOO_FREQUENT: "验证码发送过于频繁，请稍后再试",
    DEVICE_NOT_FOUND: "设备不存在或已移除",
  },
}

const twoFactorEn: TwoFactorLabels = {
  title: "Two-step verification (2FA)",
  description: "When on, signing in requires a 6-digit code from an authenticator app in addition to your password.",
  statusOn: "On",
  statusOff: "Off",
  enable: "Turn on 2FA",
  disable: "Turn off 2FA",
  regenerate: "Regenerate recovery codes",
  next: "Next",
  done: "Done",
  verify: "Verify",
  verifying: "Verifying…",
  copy: "Copy",
  copied: "Copied to clipboard",
  download: "Download .txt",
  recoveryFileTitle: "{brand} - 2FA recovery codes",
  recoveryFileAccount: "Account: {username}",
  recoveryFileGenerated: "Generated: {time}",
  recoveryFileOnce: "Each code can be used once.",
  currentPassword: "Current password",
  enterCode: "6-digit code from your authenticator",
  recoveryCode: "Recovery code",
  scanStep1: "Open your authenticator app and scan the QR code below (or enter the key manually).",
  scanStep2: "Enter the 6-digit code shown in the app to finish.",
  manualEntry: "Can't scan? Enter this key:",
  recoveryTitle: "Save your recovery codes",
  recoveryHint: "If you lose your phone, use a recovery code to sign in. Each code works once and is shown only now. Keep them safe.",
  recoverySavedAck: "I have saved these recovery codes",
  recoveryRemaining: "Recovery codes left: {n}",
  enabledOk: "Two-step verification is on",
  disabledOk: "Two-step verification is off",
  disableTitle: "Turn off two-step verification",
  regenerateTitle: "Regenerate recovery codes (old codes stop working)",
  disableHint: "Turning off requires your current password plus an authenticator or recovery code. If you can't use your authenticator, choose “Skip 2FA” to use an email code instead. All trusted devices and recovery codes will be removed.",
  skipDisable: "Skip 2FA (use an email code)",
  emailCode: "Email code",
  emailCodePlaceholder: "6-digit email code",
  sendEmailCode: "Send code",
  sending: "Sending…",
  resendIn: "Resend in {s}s",
  emailSentTo: "Code sent to {email}",
  trustedDevices: "Trusted devices",
  trustedDevicesHint: "Devices signed in with “This is my private device” skip the code for {days} days. Changing your password or turning off 2FA removes all trusted devices.",
  noTrustedDevices: "No trusted devices",
  revoke: "Remove",
  revokeAll: "Remove all",
  lastUsed: "Last used",
  expires: "Expires",
  loading: "Loading…",
  cancel: "Cancel",
  error: "Request failed",
  qrUnavailable: "Could not render a QR code. Enter the key below, or pass renderQr / install the qrcode peer.",
  login: {
    title: "Two-step verification",
    hint: "Enter the 6-digit code from your authenticator app.",
    recoveryHint: "Enter an unused recovery code (xxxx-xxxx).",
    trustDevice: "This is my private device (skip for {days} days)",
    useRecovery: "Use a recovery code",
    useApp: "Use authenticator code",
    emailTitle: "Sign in with an email code",
    emailHint: "We sent a code to your account email. Enter it to sign in. Two-step verification stays on.",
    skip: "Skip 2FA (sign in with an email code)",
    alreadyLoggedInTitle: "Already signed in elsewhere",
    alreadyLoggedInBody: "This account is signed in on “{device}”. Force login will sign out the other session.",
    unsavedDataWarning: "Unsaved data on the other device may be lost.",
    forceLoginConfirm: "Force login",
    forceLoginCancel: "Cancel",
    unknownDevice: "unknown device",
  },
  errors: {
    PASSWORD_INCORRECT: "Incorrect password",
    MFA_CODE_REQUIRED: "Please enter the code",
    MFA_CODE_INVALID: "Incorrect code, please try again",
    MFA_CHALLENGE_INVALID: "Verification expired. Please sign in again",
    MFA_TOO_MANY_ATTEMPTS: "Too many wrong codes. Please sign in again",
    MFA_ALREADY_VERIFIED: "Already verified, please continue",
    RATE_LIMITED: "Too many attempts. Please try again later",
    TWO_FACTOR_ALREADY_ENABLED: "Two-step verification is already on",
    TWO_FACTOR_NOT_ENABLED: "Two-step verification is not on",
    TWO_FACTOR_SETUP_REQUIRED: "Please generate the QR code first",
    TWO_FACTOR_SETUP_EXPIRED: "QR code expired, please start again",
    TWO_FACTOR_CODE_INVALID: "Incorrect code. Check that your phone's time is correct",
    EMAIL_UNAVAILABLE: "No email on this account",
    EMAIL_CODE_INVALID: "Email code is wrong or expired",
    EMAIL_CODE_TOO_FREQUENT: "Codes sent too often, please wait",
    DEVICE_NOT_FOUND: "Device not found",
  },
}

const profileZh: ProfileLabels = {
  fullName: "姓名",
  institution: "机构",
  gender: "性别",
  genderMale: "男",
  genderFemale: "女",
  genderUnspecified: "未指定",
  birth: "出生年月",
  save: "保存",
  saving: "保存中…",
  saved: "已保存",
  changePassword: "修改密码",
  setPassword: "设置密码",
  setPasswordHint: "账号尚未设置密码，请通过邮箱验证码设置。",
  oldPassword: "当前密码",
  newPassword: "新密码",
  confirmPassword: "确认新密码",
  passwordMismatch: "两次输入的新密码不一致",
  passwordChanged: "密码已修改",
  passwordRules: "密码至少 {min} 位，须同时包含字母、数字和 ASCII 特殊字符（不含空格）",
  passwordMustChange: "当前密码不符合安全要求，请修改后再继续",
  uploadAvatar: "上传头像",
  deleteAvatar: "使用默认头像",
  uploading: "上传中…",
  avatarHint: "点击头像上传，支持 JPG / PNG / WEBP。未上传时按性别显示默认头像。",
  error: "请求失败",
  emailCode: "邮箱验证码",
  emailCodePlaceholder: "6 位验证码",
  sendCode: "发送验证码",
  sending: "发送中…",
  resendIn: "{s} 秒后重发",
  codeSent: "验证码已发送",
  codeSentTo: "验证码已发送至 {email}",
  passwordEmailCodeHint: "修改密码需要邮箱验证码，请先发送验证码到当前邮箱。",
  changeEmail: "修改邮箱",
  currentEmail: "当前邮箱",
  newEmail: "新邮箱",
  confirmChangeEmail: "确认修改",
  emailChanged: "邮箱已修改",
  deleteAccount: "注销账号",
  deleteAccountHint: "注销后账号将无法登录，相关数据按平台规则删除或匿名化，且无法恢复。",
  deleteAccountConfirm: "确认注销",
  deleteAccountTyped: "我已了解，确认永久注销账号",
  accountDeleted: "账号已注销",
  twoFactorCode: "两步验证码或恢复码",
  logout: "退出登录",
  logoutAll: "退出所有设备",
  loggingOut: "退出中…",
  captcha: "图形验证码",
  captchaPlaceholder: "输入图中字符",
  captchaRefresh: "换一张",
  captchaLoadFailed: "验证码加载失败，点击重试",
}

const profileEn: ProfileLabels = {
  fullName: "Full name",
  institution: "Institution",
  gender: "Gender",
  genderMale: "Male",
  genderFemale: "Female",
  genderUnspecified: "Unspecified",
  birth: "Birth month",
  save: "Save",
  saving: "Saving…",
  saved: "Saved",
  changePassword: "Change password",
  setPassword: "Set password",
  setPasswordHint: "Your account has no password yet. Verify with an email code to set one.",
  oldPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm new password",
  passwordMismatch: "New passwords do not match",
  passwordChanged: "Password updated",
  passwordRules: "At least {min} characters, including a letter, a digit, and an ASCII special character (no spaces).",
  passwordMustChange: "Your current password does not meet the security requirements. Please change it before continuing.",
  uploadAvatar: "Upload avatar",
  deleteAvatar: "Use default avatar",
  uploading: "Uploading…",
  avatarHint: "Click the avatar to upload JPG / PNG / WEBP. A gender fallback is used until you upload one.",
  error: "Request failed",
  emailCode: "Email code",
  emailCodePlaceholder: "6-digit code",
  sendCode: "Send code",
  sending: "Sending…",
  resendIn: "Resend in {s}s",
  codeSent: "Verification code sent",
  codeSentTo: "Code sent to {email}",
  passwordEmailCodeHint: "Changing your password needs an email code. Send one to your current email first.",
  changeEmail: "Change email",
  currentEmail: "Current email",
  newEmail: "New email",
  confirmChangeEmail: "Confirm",
  emailChanged: "Email updated",
  deleteAccount: "Delete account",
  deleteAccountHint: "After deletion you can no longer sign in. Your data is removed or anonymised and this cannot be undone.",
  deleteAccountConfirm: "Delete my account",
  deleteAccountTyped: "I understand this permanently deletes my account",
  accountDeleted: "Account deleted",
  twoFactorCode: "2FA code or recovery code",
  logout: "Sign out",
  logoutAll: "Sign out of all devices",
  loggingOut: "Signing out…",
  captcha: "Captcha",
  captchaPlaceholder: "Enter the characters",
  captchaRefresh: "New image",
  captchaLoadFailed: "Captcha failed to load, click to retry",
}

const formZh: FormLabels = {
  username: "用户名",
  usernameOrEmail: "用户名/邮箱",
  password: "密码",
  email: "邮箱",
  fullNameOptional: "姓名（可选）",
  institutionOptional: "机构（可选）",
  genderOptional: "性别（可选）",
  genderUnspecified: "未指定",
  genderMale: "男",
  genderFemale: "女",
  birthOptional: "出生年月（可选）",
  code: "验证码",
  sendCode: "发送验证码",
  sending: "发送中…",
  resendIn: "{s} 秒后重发",
  codeSent: "验证码已发送",
  codeSentTo: "验证码已发送至 {email}",
  emailTakenHint: "请直接登录或找回密码",
  role: "角色",
  roleDefault: "默认",
  newPassword: "新密码",
  submit: "提交中…",
  submitting: "提交中…",
  register: "注册",
  login: "登录",
  loggingIn: "登录中…",
  forceLogin: "强制登录",
  resetPassword: "重置密码",
  captcha: "图形验证码",
  captchaPlaceholder: "输入图中字符",
  captchaRefresh: "换一张",
  captchaLoadFailed: "验证码加载失败，点击重试",
  captchaEnter: "请输入图形验证码",
  captchaInvalid: "图形验证码错误，请重试",
  alreadyLoggedIn: "已在{device}登录，再次提交将其下线",
  registerPending: "注册成功，账号待管理员审批后方可登录",
  passwordRules: "密码至少 {min} 位，须同时包含字母、数字和 ASCII 特殊字符（不含空格）",
  error: "请求失败",
  errors: { ...defaultErrorLabels["zh-CN"] },
}

const formEn: FormLabels = {
  username: "Username",
  usernameOrEmail: "Username / email",
  password: "Password",
  email: "Email",
  fullNameOptional: "Full name (optional)",
  institutionOptional: "Institution (optional)",
  genderOptional: "Gender (optional)",
  genderUnspecified: "Unspecified",
  genderMale: "Male",
  genderFemale: "Female",
  birthOptional: "Birth month (optional)",
  code: "Code",
  sendCode: "Send code",
  sending: "Sending…",
  resendIn: "Resend in {s}s",
  codeSent: "Verification code sent",
  codeSentTo: "Code sent to {email}",
  emailTakenHint: "Sign in or reset your password",
  role: "Role",
  roleDefault: "Default",
  newPassword: "New password",
  submit: "Submitting…",
  submitting: "Submitting…",
  register: "Register",
  login: "Sign in",
  loggingIn: "Signing in…",
  forceLogin: "Force sign-in",
  resetPassword: "Reset password",
  captcha: "Captcha",
  captchaPlaceholder: "Enter the characters",
  captchaRefresh: "New image",
  captchaLoadFailed: "Captcha failed to load, click to retry",
  captchaEnter: "Please enter the captcha",
  captchaInvalid: "Wrong captcha, please retry",
  alreadyLoggedIn: "Signed in on {device}. Submit again to sign it out.",
  registerPending: "Registration succeeded. An admin must approve the account before you can sign in.",
  passwordRules: "At least {min} characters, including a letter, a digit, and an ASCII special character (no spaces).",
  error: "Request failed",
  errors: { ...defaultErrorLabels.en },
}

const wechatZh: WechatLabels = {
  title: "微信扫码登录",
  hint: "微信扫码，在手机上确认登录",
  scanned: "已扫码，请在手机上确认",
  refresh: "刷新二维码",
  expired: "二维码已过期",
  waiting: "等待扫码…",
  expiresIn: "{s} 秒后过期",
  notConfigured: "微信登录未配置",
  unboundHint: "该微信未绑定账号，请绑定或注册",
  bindExisting: "绑定已有账号",
  registerTab: "注册新账号",
  bound: "已绑定微信",
  unbound: "未绑定微信",
  bind: "绑定微信",
  unbind: "解绑微信",
  openid: "微信标识",
  unbindHint: "解绑需要验证当前密码；若已开启两步验证，还需第二因素。",
  unbindConfirm: "确认解绑",
  boundOk: "微信已绑定",
  unboundOk: "微信已解绑",
  loading: "加载中…",
  error: "请求失败",
  cancel: "取消",
  currentPassword: "当前密码",
}

const approvalZh: ApprovalLabels = {
  pending: "待审批",
  approved: "已通过",
  rejected: "未通过",
}

const approvalEn: ApprovalLabels = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
}

const ssoZh: SsoLabels = {
  bindTitle: "绑定成龈之美账号",
  bindHint: "请选择绑定已有账号，或创建新账号并登录。",
  bindExisting: "绑定已有账号",
  createAccount: "创建新账号",
  createConfirm: "将用 {email} 创建新账号",
  identityLabel: "成龈之美账号",
  identityEmail: "邮箱",
  identityName: "昵称",
  ticketExpired: "绑定凭证已过期，请返回登录页重新用成龈之美登录",
  ticketExpiresIn: "{s} 秒后失效",
  pendingTitle: "账号待审批",
  rejectedTitle: "账号未通过审核",
  section: "成龈之美",
  bound: "已绑定成龈之美",
  unbound: "未绑定成龈之美",
  bind: "绑定成龈之美",
  unbind: "解绑成龈之美",
  emailMasked: "已绑定邮箱",
  unbindNeedPassword: "请先设置密码再解绑成龈之美",
  unbindHint: "解绑需要验证当前密码；若已开启两步验证，还需第二因素。",
  unbindConfirm: "确认解绑",
  boundOk: "成龈之美已绑定",
  unboundOk: "成龈之美已解绑",
  loading: "加载中…",
  error: "请求失败",
  cancel: "取消",
  currentPassword: "当前密码",
  usernameOrEmail: "用户名或邮箱",
  reclaimHint: "该成龈之美账号曾创建过待审空号 {username}。确认后将改绑到你输入的账号，空号保留给管理员处理。",
  reclaimConfirm: "确认改绑",
  createDisabled: "不允许用成龈之美创建新账号，请绑定已有账号",
  backToLogin: "返回登录",
}

const wechatEn: WechatLabels = {
  title: "Sign in with WeChat",
  hint: "Scan the Mini Program code with WeChat and confirm on your phone.",
  scanned: "Scanned. Confirm on your phone.",
  refresh: "Refresh code",
  expired: "Code expired",
  waiting: "Waiting for scan…",
  expiresIn: "Expires in {s}s",
  notConfigured: "WeChat sign-in is not configured",
  unboundHint: "This WeChat account is not linked. Bind an existing account or register below.",
  bindExisting: "Bind existing account",
  registerTab: "Create account",
  bound: "WeChat linked",
  unbound: "WeChat not linked",
  bind: "Link WeChat",
  unbind: "Unlink WeChat",
  openid: "WeChat ID",
  unbindHint: "Unlinking requires your current password, plus a second factor if 2FA is on.",
  unbindConfirm: "Unlink",
  boundOk: "WeChat linked",
  unboundOk: "WeChat unlinked",
  loading: "Loading…",
  error: "Request failed",
  cancel: "Cancel",
  currentPassword: "Current password",
}

const ssoEn: SsoLabels = {
  bindTitle: "Link your identity",
  bindHint: "Bind an existing account, or create a new one to continue.",
  bindExisting: "Bind existing account",
  createAccount: "Create account",
  createConfirm: "Create a new account with {email}",
  identityLabel: "Identity",
  identityEmail: "Email",
  identityName: "Name",
  ticketExpired: "The bind ticket expired. Return to sign-in and try again.",
  ticketExpiresIn: "Expires in {s}s",
  pendingTitle: "Account pending approval",
  rejectedTitle: "Account was not approved",
  section: "Single sign-on",
  bound: "Identity linked",
  unbound: "Identity not linked",
  bind: "Link identity",
  unbind: "Unlink identity",
  emailMasked: "Linked email",
  unbindNeedPassword: "Set a password before unlinking this identity",
  unbindHint: "Unlinking requires your current password, plus a second factor if 2FA is on.",
  unbindConfirm: "Unlink",
  boundOk: "Identity linked",
  unboundOk: "Identity unlinked",
  loading: "Loading…",
  error: "Request failed",
  cancel: "Cancel",
  currentPassword: "Current password",
  usernameOrEmail: "Username or email",
  reclaimHint: "This identity was linked to a pending unused account {username}. Confirm to move the link to the account you entered. The unused account is kept for an admin to delete.",
  reclaimConfirm: "Confirm reclaim",
  createDisabled: "Creating an account from this identity provider is disabled. Bind an existing account.",
  backToLogin: "Back to sign-in",
}

export const defaultTwoFactorLabels: Record<KitLocale, TwoFactorLabels> = { "zh-CN": twoFactorZh, en: twoFactorEn }
export const defaultProfileLabels: Record<KitLocale, ProfileLabels> = { "zh-CN": profileZh, en: profileEn }
export const defaultFormLabels: Record<KitLocale, FormLabels> = { "zh-CN": formZh, en: formEn }
export const defaultWechatLabels: Record<KitLocale, WechatLabels> = { "zh-CN": wechatZh, en: wechatEn }
export const defaultApprovalLabels: Record<KitLocale, ApprovalLabels> = { "zh-CN": approvalZh, en: approvalEn }
export const defaultSsoLabels: Record<KitLocale, SsoLabels> = { "zh-CN": ssoZh, en: ssoEn }

export type AccountLocaleMessages = {
  forms: FormLabels
  profile: ProfileLabels
  twoFactor: TwoFactorLabels
  wechat: WechatLabels
  sso: SsoLabels
  approval: ApprovalLabels
  errors: Record<string, string>
}

export type AccountMessagesOverride = Partial<Record<KitLocale, DeepPartial<AccountLocaleMessages>>>

function overlayProviderErrors<T extends object>(base: T, providerErrors?: Record<string, string>): T {
  if (!providerErrors || !("errors" in base) || !base.errors || typeof base.errors !== "object") return base
  return { ...base, errors: { ...(base.errors as Record<string, string>), ...providerErrors } }
}

function resolveSection<T extends object>(
  base: T,
  messages: AccountMessagesOverride | null | undefined,
  language: string | undefined,
  section: "forms" | "profile" | "twoFactor" | "wechat" | "sso" | "approval",
  override?: DeepPartial<T> | null,
): T {
  const provider = messages?.[resolveLocale(language)]
  const withSection = mergeLabels(base, provider?.[section] as DeepPartial<T> | undefined)
  const providerErrors = provider?.errors as Record<string, string> | undefined
  return mergeLabels(overlayProviderErrors(withSection, providerErrors), override)
}

export function resolveTwoFactorLabels(
  language?: string,
  override?: DeepPartial<TwoFactorLabels> | null,
  messages?: AccountMessagesOverride | null,
): TwoFactorLabels {
  const loc = resolveLocale(language)
  return resolveSection(defaultTwoFactorLabels[loc], messages, loc, "twoFactor", override)
}

export function resolveProfileLabels(
  language?: string,
  override?: DeepPartial<ProfileLabels> | null,
  messages?: AccountMessagesOverride | null,
): ProfileLabels {
  const loc = resolveLocale(language)
  return resolveSection(defaultProfileLabels[loc], messages, loc, "profile", override)
}

/** Reusable banner/modal copy for ``password_must_change``. */
export function passwordMustChangeMessage(
  language?: string,
  override?: DeepPartial<ProfileLabels> | null,
  messages?: AccountMessagesOverride | null,
): string {
  return resolveProfileLabels(language, override, messages).passwordMustChange
}

export function resolveFormLabels(
  language?: string,
  override?: DeepPartial<FormLabels> | null,
  messages?: AccountMessagesOverride | null,
): FormLabels {
  const loc = resolveLocale(language)
  return resolveSection(defaultFormLabels[loc], messages, loc, "forms", override)
}

export function resolveWechatLabels(
  language?: string,
  override?: DeepPartial<WechatLabels> | null,
  messages?: AccountMessagesOverride | null,
): WechatLabels {
  const loc = resolveLocale(language)
  return resolveSection(defaultWechatLabels[loc], messages, loc, "wechat", override)
}

export function resolveSsoLabels(
  language?: string,
  override?: DeepPartial<SsoLabels> | null,
  messages?: AccountMessagesOverride | null,
): SsoLabels {
  const loc = resolveLocale(language)
  return resolveSection(defaultSsoLabels[loc], messages, loc, "sso", override)
}

export function resolveApprovalLabels(
  language?: string,
  override?: DeepPartial<ApprovalLabels> | null,
  messages?: AccountMessagesOverride | null,
): ApprovalLabels {
  const loc = resolveLocale(language)
  return resolveSection(defaultApprovalLabels[loc], messages, loc, "approval", override)
}
