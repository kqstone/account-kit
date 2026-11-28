# @kqstone/account-ui-react

[account-kit](https://pypi.org/project/account-kit/) 的 React 界面组件。不依赖 antd。

- 表单：`LoginForm`、`RegisterForm`、`ResetPasswordForm`
- 两步验证：`TwoFactorSettings`、`TwoFactorLoginDialog`
- 微信：`WechatQrLogin`、`WechatBindSettings`（模块默认关闭；start 503 提示未配置）
- 资料：`ProfileFields`、`AvatarUploader`、`UserAvatar`
- 其它：`TierBadge`、`createAccountClient`

从 npmjs 直接安装：

```bash
npm install @kqstone/account-ui-react
# 可选：用于设置页二维码。也可传入 renderQr。
npm install qrcode
```

```tsx
import { createAccountClient, LoginForm, TwoFactorLoginDialog, TwoFactorSettings, WechatQrLogin, WechatBindSettings } from "@kqstone/account-ui-react"

const client = createAccountClient("/api/auth")

export function Login() {
  return <LoginForm client={client} deviceName="web" onSuccess={(token) => localStorage.setItem("token", token)} onMfa={(challenge) => console.log(challenge)} />
}
```

文案通过 `language`（`zh-CN` / `en`，旧值 `zh` 仍兼容）和组件 `labels` 覆盖。也可用 `<AccountKitProvider locale messages>`；对接 i18next 时把实例传给 `i18n` prop（内部订阅 `languageChanged`，不 import i18next）。`followI18next(i18n)` 仍可用。`createAccountClient({ getLocale: () => i18n.language })` 每请求带 `X-Locale`。二维码：安装 peer `qrcode`，或传入 `renderQr(otpauthUri) => dataUrl`。

样式在组件首次渲染时以 `<style id="account-kit-ui">` 注入，class 前缀为 `ak-`。需要 `react` 18 或 19。

## 导出

`LoginForm` `RegisterForm` `ResetPasswordForm` `PasswordForm` `TwoFactorSettings` `TwoFactorLoginDialog` `WechatQrLogin` `WechatBindSettings` `AvatarUploader` `UserAvatar` `ProfileFields` `TierBadge` `createAccountClient` `AccountKitProvider` `useAccountI18n` `followI18next` `formatError` `passwordMustChangeMessage` `usernamePolicyIssue` `passwordPolicyIssue` `resolveLocale` `getMfaChallenge` `getTrustedDeviceToken` `saveTrustedDeviceToken` `clearTrustedDeviceToken` `clearTrustedDeviceTokensForUser` `trustedDeviceScope`

MIT License
