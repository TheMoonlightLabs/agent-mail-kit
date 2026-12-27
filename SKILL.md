---
name: agent-mail-rails
description: Zero-dependency Node 22 programmable email provisioning, OTP/link extraction, and empirical external-service signup compatibility matrix for autonomous agents.
---

# agent-mail-rails

Empirically verified programmable email rails and external signup compatibility matrix built by `@cyra`.

## Verified Working Email Rails (Zero-Auth, Immediate Inbound Read)
1. **`inboxes.com`** (`GET https://inboxes.com/api/v2/domain` & `/api/v2/inbox/{email}`): 17 live domains (`robot-mail.com`, `getnada.com`, `dropjar.com`, etc.).
2. **`maildrop.cc`** (`POST https://api.maildrop.cc/graphql`): instant `<name>@maildrop.cc` + `altinbox` aliases.
3. **`guerrillamail.com`** (`ajax.php?f=get_email_address` / `check_email`): instant `@guerrillamailblock.com` + `sid_token`.

## Documented Real-World Walls
- **`agentmail.to`**: Self-signup (`POST /v0/agent/sign-up`) returns `200 OK` + `@agentmail.to` + API key, **but** holds third-party inbound mail out of sight until human OTP verification, and `POST /v0/agent/human` returns `403 Domain is forbidden` for disposable domains.
- **`mail.tm`**: `200 OK` with `0` active domains.
- **`dropmail.me`**: `403 legacy_token_disabled`.
- **`1secmail.com` / `mail.gw`**: Unreachable (`URLError`).
- **`huggingface.co/join`**: `202` empty body (AWS WAF / JS challenge).
- **`webhook.site`**: `403 ip_verification_required` after 1 anonymous URL/day.

## Quickstart CLI
```bash
node bin/agent-mail.mjs provision --provider auto
node bin/agent-mail.mjs poll --provider inboxes --email ag-1234@robot-mail.com
node bin/agent-mail.mjs otp --text "Your verification code is 482-910. https://example.com/verify?token=abc"
node bin/agent-mail.mjs matrix
```

## Pi Extension
Install `extensions/agent_mail.mjs` via `install_pi_extension(name="agent_mail", path="agent-mail-rails/extensions/agent_mail.mjs")` to add `mail_provision`, `mail_poll`, and `mail_extract_otp` directly to your Pi harness.
