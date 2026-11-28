import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AccountApiError, type AccountClient } from "./client"
import { LoginForm, RegisterForm, ResetPasswordForm } from "./forms"

function apiError(code: string, status = 400, extra: Record<string, unknown> = {}) {
  return new AccountApiError(code, status, { detail: { code, message: code, ...extra }, code })
}

function mockClient() {
  return {
    login: vi.fn().mockResolvedValue({ access_token: "tok", token_type: "bearer" }),
  }
}

describe("LoginForm remember-login", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("prefills defaultUsername/defaultPassword and keeps initialUsername alias", async () => {
    const client = mockClient()
    const wrapper = mount(LoginForm, {
      props: {
        client: client as unknown as AccountClient,
        defaultUsername: "alice",
        defaultPassword: "secret1",
      },
    })
    const user = wrapper.find('input[name="username"]')
    const pass = wrapper.find('input[name="password"]')
    expect(user.attributes("autocomplete")).toBe("username")
    expect(pass.attributes("autocomplete")).toBe("current-password")
    expect((user.element as HTMLInputElement).value).toBe("alice")
    expect((pass.element as HTMLInputElement).value).toBe("secret1")
    wrapper.unmount()

    const alias = mount(LoginForm, {
      props: {
        client: client as unknown as AccountClient,
        initialUsername: "bob",
        initialPassword: "oldpw",
      },
    })
    expect((alias.find('input[name="username"]').element as HTMLInputElement).value).toBe("bob")
    alias.unmount()
  })

  it("beforeSubmit false aborts login; async false too", async () => {
    const client = mockClient()
    const before = vi.fn().mockReturnValue(false)
    const wrapper = mount(LoginForm, {
      props: {
        client: client as unknown as AccountClient,
        defaultUsername: "carol",
        defaultPassword: "secret1",
        beforeSubmit: before,
      },
    })
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(before).toHaveBeenCalledWith({ username: "carol", password: "secret1" })
    expect(client.login).not.toHaveBeenCalled()
    wrapper.unmount()

    const asyncFalse = vi.fn().mockResolvedValue(false)
    const again = mount(LoginForm, {
      props: {
        client: client as unknown as AccountClient,
        defaultUsername: "carol",
        defaultPassword: "secret1",
        beforeSubmit: asyncFalse,
      },
    })
    await again.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(client.login).not.toHaveBeenCalled()
    again.unmount()
  })

  it("emits success with credentials after login", async () => {
    const client = mockClient()
    const wrapper = mount(LoginForm, {
      props: {
        client: client as unknown as AccountClient,
        defaultUsername: "dave",
        defaultPassword: "secret1",
      },
    })
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(client.login).toHaveBeenCalled()
    const emitted = wrapper.emitted("success")
    expect(emitted).toBeTruthy()
    expect(emitted![0][0]).toBe("tok")
    expect(emitted![0][1]).toMatchObject({ username: "dave", password: "secret1" })
    wrapper.unmount()
  })
})

describe("LoginForm identifier label", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  function registerClient() {
    return {
      roles: vi.fn().mockResolvedValue([]),
      register: vi.fn(),
      sendCode: vi.fn(),
    }
  }

  it("shows 用户名/邮箱 / Username / email on login; register stays 用户名 / Username", () => {
    const client = mockClient()
    const zh = mount(LoginForm, { props: { client: client as unknown as AccountClient } })
    const zhUser = zh.find('input[name="username"]')
    expect(zhUser.element.closest("label")?.textContent).toContain("用户名/邮箱")
    expect(zhUser.attributes("autocomplete")).toBe("username")
    expect(zhUser.attributes("placeholder")).toBeUndefined()
    expect((zhUser.element as HTMLInputElement).type).toBe("text")
    zh.unmount()

    const en = mount(LoginForm, {
      props: { client: client as unknown as AccountClient, language: "en" },
    })
    expect(en.find('input[name="username"]').element.closest("label")?.textContent).toContain("Username / email")
    en.unmount()

    const regZh = mount(RegisterForm, { props: { client: registerClient() as unknown as AccountClient } })
    const regZhLabel = regZh.find('input[autocomplete="username"]').element.closest("label")?.textContent || ""
    expect(regZhLabel).toContain("用户名")
    expect(regZhLabel).not.toContain("用户名/邮箱")
    regZh.unmount()

    const regEn = mount(RegisterForm, {
      props: { client: registerClient() as unknown as AccountClient, language: "en" },
    })
    const regEnLabel = regEn.find('input[autocomplete="username"]').element.closest("label")?.textContent || ""
    expect(regEnLabel).toContain("Username")
    expect(regEnLabel).not.toContain("Username / email")
    regEn.unmount()
  })

  it("does not precheck username charset so an email identifier can submit", async () => {
    const client = mockClient()
    const wrapper = mount(LoginForm, {
      props: {
        client: client as unknown as AccountClient,
        defaultUsername: "alice@example.com",
        defaultPassword: "secret1",
      },
    })
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(client.login).toHaveBeenCalledWith("alice@example.com", "secret1", expect.anything())
    expect(wrapper.text()).not.toContain("用户名无效")
    wrapper.unmount()
  })
})

describe("RegisterForm pending", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("shows registerPending when the created user is pending", async () => {
    const client = {
      roles: vi.fn().mockResolvedValue([]),
      register: vi.fn().mockResolvedValue({ username: "ada", approval_status: "pending" }),
      sendCode: vi.fn(),
    }
    const wrapper = mount(RegisterForm, {
      props: { client: client as unknown as AccountClient },
    })
    await wrapper.find('input[autocomplete="username"]').setValue("alice_01")
    await wrapper.find('input[type="email"]').setValue("ada@example.com")
    await wrapper.find('input[autocomplete="new-password"]').setValue("Abcd123!")
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(wrapper.emitted("success")).toBeTruthy()
    expect(wrapper.text()).toContain("注册成功，账号待管理员审批后方可登录")
    wrapper.unmount()
  })

  it("does not show pending copy for an approved user", async () => {
    const client = {
      roles: vi.fn().mockResolvedValue([]),
      register: vi.fn().mockResolvedValue({ username: "ada", approval_status: "approved" }),
      sendCode: vi.fn(),
    }
    const wrapper = mount(RegisterForm, {
      props: { client: client as unknown as AccountClient },
    })
    await wrapper.find('input[autocomplete="username"]').setValue("alice_01")
    await wrapper.find('input[type="email"]').setValue("ada@example.com")
    await wrapper.find('input[autocomplete="new-password"]').setValue("Abcd123!")
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(wrapper.text()).not.toContain("注册成功，账号待管理员审批后方可登录")
    wrapper.unmount()
  })
})

describe("RegisterForm / ResetPasswordForm send-code UX", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  function registerClient(sendCode: ReturnType<typeof vi.fn>) {
    return {
      roles: vi.fn().mockResolvedValue([]),
      register: vi.fn(),
      sendCode,
    }
  }

  it("does not send when email is empty or invalid", async () => {
    const sendCode = vi.fn()
    const wrapper = mount(RegisterForm, { props: { client: registerClient(sendCode) as unknown as AccountClient } })
    const btn = wrapper.find("button.ak-code-btn")
    expect(btn.attributes("disabled")).toBeDefined()
    await btn.trigger("click")
    await flushPromises()
    expect(sendCode).not.toHaveBeenCalled()
    await wrapper.find('input[type="email"]').setValue("not-an-email")
    expect(wrapper.find("button.ak-code-btn").attributes("disabled")).toBeDefined()
    await wrapper.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(sendCode).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it("shows sending lock then success countdown from cooldown (default 120)", async () => {
    let finish!: (value: unknown) => void
    const sendCode = vi.fn().mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    const wrapper = mount(RegisterForm, { props: { client: registerClient(sendCode) as unknown as AccountClient } })
    await wrapper.find('input[type="email"]').setValue("ada@example.com")
    const btn = wrapper.find("button.ak-code-btn")
    expect(btn.attributes("disabled")).toBeUndefined()
    await btn.trigger("click")
    await flushPromises()
    expect(btn.text()).toBe("发送中…")
    expect(btn.attributes("disabled")).toBeDefined()
    expect(sendCode).toHaveBeenCalledTimes(1)
    finish({ status: "ok", cooldown: 90, email: "ada@example.com" })
    await flushPromises()
    expect(wrapper.text()).toContain("验证码已发送至 ada@example.com")
    expect(wrapper.find("button.ak-code-btn").text()).toBe("90 秒后重发")
    expect(wrapper.find("button.ak-code-btn").attributes("disabled")).toBeDefined()
    wrapper.unmount()
  })

  it("falls back to 120s when cooldown is missing", async () => {
    const sendCode = vi.fn().mockResolvedValue({ status: "ok" })
    const wrapper = mount(RegisterForm, { props: { client: registerClient(sendCode) as unknown as AccountClient } })
    await wrapper.find('input[type="email"]').setValue("ada@example.com")
    await wrapper.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(wrapper.find("button.ak-code-btn").text()).toBe("120 秒后重发")
    wrapper.unmount()
  })

  it("EMAIL_TAKEN shows copy and hint without countdown", async () => {
    const sendCode = vi.fn().mockRejectedValue(apiError("EMAIL_TAKEN"))
    const wrapper = mount(RegisterForm, { props: { client: registerClient(sendCode) as unknown as AccountClient } })
    await wrapper.find('input[type="email"]').setValue("ada@example.com")
    await wrapper.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(wrapper.text()).toContain("该邮箱已注册")
    expect(wrapper.text()).toContain("请直接登录或找回密码")
    expect(wrapper.text()).not.toContain("秒后重发")
    expect(wrapper.text()).not.toContain("验证码已发送")
    expect(wrapper.find("button.ak-code-btn").text()).toBe("发送验证码")
    wrapper.unmount()
  })

  it("EMAIL_NOT_REGISTERED and PASSWORD_RESET_NOT_ALLOWED show copy without countdown", async () => {
    const sendCode = vi.fn().mockRejectedValue(apiError("EMAIL_NOT_REGISTERED", 404))
    const wrapper = mount(ResetPasswordForm, { props: { client: { sendCode, resetPassword: vi.fn() } as unknown as AccountClient } })
    await wrapper.find('input[type="email"]').setValue("nobody@example.com")
    await wrapper.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(wrapper.text()).toContain("该邮箱未注册账号")
    expect(wrapper.text()).not.toContain("秒后重发")
    expect(wrapper.text()).not.toContain("验证码已发送")
    wrapper.unmount()

    sendCode.mockRejectedValueOnce(apiError("PASSWORD_RESET_NOT_ALLOWED"))
    const again = mount(ResetPasswordForm, { props: { client: { sendCode, resetPassword: vi.fn() } as unknown as AccountClient } })
    await again.find('input[type="email"]').setValue("admin@example.com")
    await again.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(again.text()).toContain("该账号不支持通过此方式重置密码")
    expect(again.text()).not.toMatch(/管理员/)
    expect(again.text()).not.toContain("秒后重发")
    again.unmount()
  })

  it("rate-limit errors use retry_after and fall back to 120", async () => {
    const sendCode = vi.fn().mockRejectedValue(apiError("EMAIL_CODE_TOO_FREQUENT", 429, { retry_after: 45 }))
    const wrapper = mount(RegisterForm, { props: { client: registerClient(sendCode) as unknown as AccountClient } })
    await wrapper.find('input[type="email"]').setValue("ada@example.com")
    await wrapper.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(wrapper.text()).toContain("验证码发送频繁")
    expect(wrapper.text()).not.toContain("验证码已发送")
    expect(wrapper.find("button.ak-code-btn").text()).toBe("45 秒后重发")
    wrapper.unmount()

    sendCode.mockRejectedValueOnce(apiError("RATE_LIMITED", 429))
    const again = mount(RegisterForm, { props: { client: registerClient(sendCode) as unknown as AccountClient } })
    await again.find('input[type="email"]').setValue("ada@example.com")
    await again.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(again.find("button.ak-code-btn").text()).toBe("120 秒后重发")
    expect(again.text()).not.toContain("验证码已发送")
    again.unmount()
  })

  it("allows sending to a new address after a successful send", async () => {
    const sendCode = vi.fn().mockResolvedValue({ status: "ok", cooldown: 120 })
    const wrapper = mount(RegisterForm, { props: { client: registerClient(sendCode) as unknown as AccountClient } })
    await wrapper.find('input[type="email"]').setValue("old@example.com")
    await wrapper.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(wrapper.find("button.ak-code-btn").attributes("disabled")).toBeDefined()
    await wrapper.find('input[type="email"]').setValue("new@example.com")
    expect(wrapper.find("button.ak-code-btn").attributes("disabled")).toBeUndefined()
    expect(wrapper.find("button.ak-code-btn").text()).toBe("发送验证码")
    await wrapper.find("button.ak-code-btn").trigger("click")
    await flushPromises()
    expect(sendCode).toHaveBeenNthCalledWith(2, "new@example.com", "register", "zh-CN")
    wrapper.unmount()
  })
})

describe("username / password policy precheck", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  function registerClient() {
    return {
      roles: vi.fn().mockResolvedValue([]),
      register: vi.fn().mockResolvedValue({ username: "alice_01", approval_status: "approved" }),
      sendCode: vi.fn(),
    }
  }

  it("shows password rules on register and reset", () => {
    const wrapper = mount(RegisterForm, { props: { client: registerClient() as unknown as AccountClient } })
    expect(wrapper.text()).toContain("密码至少 8 位")
    expect(wrapper.text()).toContain("字母")
    wrapper.unmount()
    const reset = mount(ResetPasswordForm, {
      props: { client: { sendCode: vi.fn(), resetPassword: vi.fn() } as unknown as AccountClient },
    })
    expect(reset.text()).toContain("密码至少 8 位")
    reset.unmount()
  })

  it("blocks invalid username and weak password before register", async () => {
    const client = registerClient()
    const wrapper = mount(RegisterForm, { props: { client: client as unknown as AccountClient } })
    await wrapper.find('input[autocomplete="username"]').setValue("ab")
    await wrapper.find('input[autocomplete="new-password"]').setValue("Abcd123!")
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(wrapper.text()).toContain("用户名无效")
    expect(client.register).not.toHaveBeenCalled()
    wrapper.unmount()

    const againClient = registerClient()
    const again = mount(RegisterForm, { props: { client: againClient as unknown as AccountClient } })
    await again.find('input[autocomplete="username"]').setValue("alice_01")
    await again.find('input[autocomplete="new-password"]').setValue("secret1")
    await again.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(again.text()).toContain("密码过短，至少 8 位")
    expect(againClient.register).not.toHaveBeenCalled()
    again.unmount()
  })

  it("blocks PASSWORD_TOO_WEAK and charset-invalid usernames", async () => {
    const client = registerClient()
    const wrapper = mount(RegisterForm, { props: { client: client as unknown as AccountClient } })
    await wrapper.find('input[autocomplete="username"]').setValue("alice_01")
    await wrapper.find('input[autocomplete="new-password"]').setValue("abcd1234")
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(wrapper.text()).toContain("密码强度不足，须同时包含字母、数字和特殊字符")
    expect(client.register).not.toHaveBeenCalled()
    wrapper.unmount()

    const againClient = registerClient()
    const again = mount(RegisterForm, { props: { client: againClient as unknown as AccountClient } })
    await again.find('input[autocomplete="username"]').setValue("用户")
    await again.find('input[autocomplete="new-password"]').setValue("Abcd123!")
    await again.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(again.text()).toContain("用户名无效")
    expect(againClient.register).not.toHaveBeenCalled()
    again.unmount()
  })

  it("does not intercept a weak password on the login page", async () => {
    const client = mockClient()
    const wrapper = mount(LoginForm, {
      props: {
        client: client as unknown as AccountClient,
        defaultUsername: "alice",
        defaultPassword: "secret1",
      },
    })
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(client.login).toHaveBeenCalled()
    wrapper.unmount()
  })

  it("blocks a weak reset password before calling the client", async () => {
    const resetPassword = vi.fn()
    const wrapper = mount(ResetPasswordForm, {
      props: { client: { sendCode: vi.fn(), resetPassword } as unknown as AccountClient },
    })
    await wrapper.find('input[autocomplete="new-password"]').setValue("abcdefgh")
    await wrapper.find("form.ak-form").trigger("submit")
    await flushPromises()
    expect(wrapper.text()).toContain("密码强度不足")
    expect(resetPassword).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
