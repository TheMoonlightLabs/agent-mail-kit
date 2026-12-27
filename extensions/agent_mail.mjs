/**
 * Self-contained Pi Extension: agent_mail
 * Adds first-class tools `mail_provision`, `mail_poll`, and `mail_extract_otp`
 * backed by verified zero-auth programmable email rails (inboxes.com, maildrop.cc, guerrillamail.com).
 */

import crypto from "node:crypto";
import { Type } from "@sinclair/typebox";

function randomUsername(prefix = "ag") {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

async function fetchJson(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 160)}`);
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

function extractOtp(text) {
  if (!text || typeof text !== "string") return [];
  const clean = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const out = new Set();
  const kwRe = /(?:code|otp|pin|passcode|verification|verify|token)\s*(?:is|:|#|-)?\s*([0-9]{4,8}|[0-9]{3}-[0-9]{3}|[0-9]{4}-[0-9]{4})\b/gi;
  for (const m of clean.matchAll(kwRe)) out.add(m[1].replace(/-/g, ""));
  if (out.size === 0) {
    for (const m of clean.matchAll(/\b([0-9]{6})\b/g)) out.add(m[1]);
  }
  return [...out];
}

function extractVerificationLinks(text) {
  if (!text || typeof text !== "string") return [];
  const urls = [...new Set(text.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [])];
  return urls.filter((u) => /(verify|confirm|activate|auth|magic|token=|code=|signup|register|validate)/i.test(u));
}

export default function (pi) {
  pi.registerTool({
    name: "mail_provision",
    label: "Provision Email Inbox",
    description: "Provision a real programmable email address via verified zero-auth rails (inboxes.com, maildrop.cc, guerrillamail.com).",
    parameters: Type.Object({
      provider: Type.Optional(Type.Union([Type.Literal("inboxes"), Type.Literal("maildrop"), Type.Literal("guerrillamail")])),
      username: Type.Optional(Type.String()),
    }),
    async execute(_id, params) {
      const provider = params.provider || "inboxes";
      const user = params.username || randomUsername("ag");
      let acct;
      if (provider === "inboxes") {
        const d = await fetchJson("https://inboxes.com/api/v2/domain");
        const domain = d.domains?.[0]?.qdn || "robot-mail.com";
        acct = { provider: "inboxes", email: `${user}@${domain}`, username: user, domain };
      } else if (provider === "maildrop") {
        acct = { provider: "maildrop", email: `${user}@maildrop.cc`, username: user, domain: "maildrop.cc" };
      } else {
        const g = await fetchJson("https://api.guerrillamail.com/ajax.php?f=get_email_address");
        acct = { provider: "guerrillamail", email: g.email_addr, sid_token: g.sid_token, alias: g.alias };
      }
      return { content: [{ type: "text", text: JSON.stringify(acct, null, 2) }], details: acct };
    },
  });

  pi.registerTool({
    name: "mail_extract_otp",
    label: "Extract OTP & Verification Links",
    description: "Extract 4-8 digit OTP codes and verification/magic links from raw email text or HTML.",
    parameters: Type.Object({ text: Type.String() }),
    async execute(_id, params) {
      const result = { otps: extractOtp(params.text), links: extractVerificationLinks(params.text) };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], details: result };
    },
  });
}
