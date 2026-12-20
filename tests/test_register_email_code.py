"""register_email_code_required (0.8.2): default on, can be turned off.

Off = email still required, but no verification code is checked on register
(e.g. Docker self-hosting without SMTP). On = pre-0.8.2 behaviour.
"""

PASSWORD = "Secret1!a"


def _body(**overrides):
    body = {
        "username": "nocode",
        "email": "nocode@example.com",
        "password": PASSWORD,
    }
    body.update(overrides)
    return body


async def test_register_without_code_when_code_not_required(api):
    api["config"].register_email_code_required = False
    res = await api["client"].post("/api/auth/register", json=_body())
    assert res.status_code == 200, res.text
    assert res.json()["email"] == "nocode@example.com"
    # No code was ever sent or needed.
    assert api["sent"] == []


async def test_register_with_null_or_wrong_code_when_code_not_required(api):
    api["config"].register_email_code_required = False
    res = await api["client"].post(
        "/api/auth/register", json=_body(code=None)
    )
    assert res.status_code == 200, res.text

    res = await api["client"].post(
        "/api/auth/register",
        json=_body(username="wrongcode", email="wrong@example.com", code="000000"),
    )
    assert res.status_code == 200, res.text


async def test_email_still_required_when_code_not_required(api):
    api["config"].register_email_code_required = False
    body = _body()
    del body["email"]
    res = await api["client"].post("/api/auth/register", json=body)
    assert res.status_code == 422, res.text

    res = await api["client"].post(
        "/api/auth/register", json=_body(email="not-an-email")
    )
    assert res.status_code == 422, res.text


async def test_register_missing_or_wrong_code_rejected_by_default(api):
    assert api["config"].register_email_code_required is True
    for overrides in ({}, {"code": ""}, {"code": None}, {"code": "123"}, {"code": "abcdef"}):
        res = await api["client"].post("/api/auth/register", json=_body(**overrides))
        assert res.status_code == 400, (overrides, res.text)
        assert res.json()["code"] == "CODE_INVALID", (overrides, res.text)

    # Well-formed but never issued.
    res = await api["client"].post("/api/auth/register", json=_body(code="000000"))
    assert res.status_code == 400, res.text
    assert res.json()["code"] == "CODE_INVALID"


async def test_register_with_correct_code_still_works_by_default(api):
    sent = await api["client"].post(
        "/api/auth/send-code",
        json={"email": "nocode@example.com", "purpose": "register", "language": "zh"},
    )
    assert sent.status_code == 200, sent.text
    code = api["sent"][-1]["code"]
    res = await api["client"].post("/api/auth/register", json=_body(code=code))
    assert res.status_code == 200, res.text
