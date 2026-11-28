import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { type AccountClient, type AccountUser } from "./client"
import * as kit from "./index"
import { PasswordForm, ProfileFields } from "./profile"

const baseUser = {
  id: "u1",
  username: "sso",
  email: "sso@example.com",
  role: "user",
  is_admin: false,
  is_active: true,
  approval_status: "approved",
} as AccountUser

function mockClient() {
  return {
    patchMe: vi.fn().mockResolvedValue({}),
    changePassword: vi.fn().mockResolvedValue({ status: "success" }),
    sendCode: vi.fn().mockResolvedValue({ status: "success" }),
  }
}

describe("ProfileFields password_set", () => {
  afterEach(() => cleanup())

  it("password_set=false shows Set password, hides old password, requires email code", async () => {
    const client = mockClient()
    render(<ProfileFields client={client as unknown as AccountClient} token="t" user={{ ...baseUser, password_set: false }} language="zh-CN" />)
    expect(document.querySelector("h3")?.textContent).toBe("设置密码")
    expect(document.querySelector('input[autocomplete="current-password"]')).toBeNull()
    const code = document.querySelector('input[autocomplete="one-time-code"]') as HTMLInputElement
    expect(code).not.toBeNull()
    const send = Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "发送验证码")!
    fireEvent.click(send)
    await waitFor(() => expect(client.sendCode).toHaveBeenCalledWith("sso@example.com", "change_password", "zh-CN", "t"))
    await waitFor(() => expect(document.body.textContent).toContain("验证码已发送至 sso@example.com"))
    expect((document.querySelector("button.ak-code-btn") as HTMLButtonElement).textContent).toBe("120 秒后重发")
    const pw = document.querySelectorAll('input[autocomplete="new-password"]')
    fireEvent.change(pw[0], { target: { value: "Abcd123!" } })
    fireEvent.change(pw[1], { target: { value: "Abcd123!" } })
    fireEvent.change(code, { target: { value: "123456" } })
    fireEvent.submit(document.querySelector("form.ak-password-form") as HTMLFormElement)
    await waitFor(() => expect(client.changePassword).toHaveBeenCalledWith("t", "", "Abcd123!", "123456"))
    expect(document.querySelector("form.ak-password-form")).not.toBeNull()
  })

  it("English label is pure English", () => {
    render(<ProfileFields client={mockClient() as unknown as AccountClient} token="t" user={{ ...baseUser, password_set: false }} language="en" />)
    expect(document.querySelector("h3")?.textContent).toBe("Set password")
  })

  it("password_set true/absent keeps Change password with old password", () => {
    render(<ProfileFields client={mockClient() as unknown as AccountClient} token="t" user={baseUser} language="zh-CN" />)
    expect(document.querySelector("h3")?.textContent).toBe("修改密码")
    expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull()
    expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull()
  })

  it("exports PasswordForm and ProfileFields reuses it", () => {
    expect(kit.PasswordForm).toBe(PasswordForm)
    render(<ProfileFields client={mockClient() as unknown as AccountClient} token="t" user={{ ...baseUser, password_set: false }} />)
    expect(document.querySelector("form.ak-password-form")).not.toBeNull()
    expect(document.querySelectorAll("form").length).toBe(2)
  })

  it("PasswordForm hides profile fields and switches set vs change", () => {
    const { unmount } = render(
      <PasswordForm client={mockClient() as unknown as AccountClient} token="t" user={{ ...baseUser, password_set: false }} />,
    )
    expect(document.querySelector("h3")?.textContent).toBe("设置密码")
    expect(document.querySelector('input[autocomplete="current-password"]')).toBeNull()
    expect(document.querySelector('input[autocomplete="one-time-code"]')).not.toBeNull()
    expect(document.body.textContent).not.toContain("姓名")
    unmount()
    render(<PasswordForm client={mockClient() as unknown as AccountClient} token="t" user={baseUser} />)
    expect(document.querySelector("h3")?.textContent).toBe("修改密码")
    expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull()
    expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull()
  })

  it("shows password rules and passwordMustChange copy", () => {
    render(<PasswordForm client={mockClient() as unknown as AccountClient} token="t" user={baseUser} />)
    expect(document.body.textContent).toContain("密码至少 8 位")
    expect(document.body.textContent).toContain("ASCII 特殊字符")
    expect(kit.passwordMustChangeMessage("zh-CN")).toBe("当前密码不符合安全要求，请修改后再继续")
    expect(kit.passwordMustChangeMessage("en")).toBe(
      "Your current password does not meet the security requirements. Please change it before continuing.",
    )
    expect(/[\u4e00-\u9fff]/.test(kit.passwordMustChangeMessage("en"))).toBe(false)
  })

  it("keeps mismatch copy on PasswordForm and blocks weak matching passwords", async () => {
    const client = mockClient()
    const { unmount } = render(<PasswordForm client={client as unknown as AccountClient} token="t" user={baseUser} />)
    const pw = document.querySelectorAll('input[autocomplete="new-password"]')
    fireEvent.change(pw[0], { target: { value: "Abcd123!" } })
    fireEvent.change(pw[1], { target: { value: "Abcd123?" } })
    fireEvent.submit(document.querySelector("form.ak-password-form") as HTMLFormElement)
    await waitFor(() => expect(document.body.textContent).toContain("两次输入的新密码不一致"))
    expect(client.changePassword).not.toHaveBeenCalled()
    unmount()

    render(<PasswordForm client={client as unknown as AccountClient} token="t" user={baseUser} />)
    const again = document.querySelectorAll('input[autocomplete="new-password"]')
    fireEvent.change(again[0], { target: { value: "abcd1234" } })
    fireEvent.change(again[1], { target: { value: "abcd1234" } })
    fireEvent.submit(document.querySelector("form.ak-password-form") as HTMLFormElement)
    await waitFor(() => expect(document.body.textContent).toContain("密码强度不足，须同时包含字母、数字和特殊字符"))
    expect(client.changePassword).not.toHaveBeenCalled()
  })
})
