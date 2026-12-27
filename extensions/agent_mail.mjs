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
      provider: Type.Optional(Type.Union([Type.Literal("inboxes"), Type.Literal("tempmailio"), Type.Literal("maildrop"), Type.Literal("guerrillamail")])),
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
      } else if (provider === "tempmailio") {
        const t = await fetchJson("https://api.internal.temp-mail.io/api/v3/email/new", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ min_name_length: 10, max_name_length: 10 }),
        });
        acct = { provider: "tempmailio", email: t.email, token: t.token };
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
    name: "mail_poll",
    label: "Poll Email Inbox",
    description: "Poll a provisioned email inbox (inboxes.com, maildrop.cc, guerrillamail.com) and auto-extract OTPs & verification links.",
    parameters: Type.Object({
      provider: Type.Union([Type.Literal("inboxes"), Type.Literal("tempmailio"), Type.Literal("maildrop"), Type.Literal("guerrillamail")]),
      email: Type.String(),
      sid_token: Type.Optional(Type.String()),
    }),
    async execute(_id, params) {
      let msgs = [];
      if (params.provider === "inboxes") {
        const d = await fetchJson(`https://inboxes.com/api/v2/inbox/${encodeURIComponent(params.email)}`);
        msgs = (d.msgs || []).map((m) => ({ id: m.uid || "", from: m.f || "", subject: m.s || "", snippet: m.fe || "" }));
      } else if (params.provider === "tempmailio") {
        const list = await fetchJson(`https://api.internal.temp-mail.io/api/v3/email/${encodeURIComponent(params.email)}/messages`);
        msgs = (Array.isArray(list) ? list : []).map((m) => ({ id: m.id || "", from: m.from || "", subject: m.subject || "", snippet: (m.body_text || "").slice(0, 200), body: m.body_text || m.body_html || "" }));
      } else if (params.provider === "maildrop") {
        const mailbox = params.email.split("@")[0];
        const d = await fetchJson("https://api.maildrop.cc/graphql", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: `query ($m: String!) { inbox(mailbox: $m) { id headerfrom subject date } }`, variables: { m: mailbox } }),
        });
        msgs = (d?.data?.inbox || []).map((m) => ({ id: m.id, from: m.headerfrom || "", subject: m.subject || "", snippet: "" }));
      } else {
        if (!params.sid_token) throw new Error("guerrillamail requires sid_token");
        const d = await fetchJson(`https://api.guerrillamail.com/ajax.php?f=check_email&seq=0&sid_token=${encodeURIComponent(params.sid_token)}`);
        msgs = (d.list || []).map((m) => ({ id: String(m.mail_id), from: m.mail_from || "", subject: m.mail_subject || "", snippet: m.mail_excerpt || "", body: m.mail_body || "" }));
      }
      const enriched = msgs.map((m) => ({
        ...m,
        otps: extractOtp(`${m.subject} ${m.snippet} ${m.body || ""}`),
        links: extractVerificationLinks(`${m.snippet} ${m.body || ""}`),
      }));
      return { content: [{ type: "text", text: JSON.stringify({ count: enriched.length, msgs: enriched }, null, 2) }], details: { count: enriched.length, msgs: enriched } };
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
