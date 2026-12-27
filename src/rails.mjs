#!/usr/bin/env node
/**
 * agent-mail-rails — Zero-dependency Node 22 programmable email & OTP extraction library.
 * Verified live rails: inboxes.com (17 domains), maildrop.cc (GraphQL), guerrillamail.com (ajax.php).
 */

import crypto from "node:crypto";

export const DEFAULT_TIMEOUT_MS = 10_000;

export function randomUsername(prefix = "agent") {
  const suffix = crypto.randomBytes(4).toString("hex");
  return `${prefix.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 12) || "agent"}-${suffix}`;
}

async function fetchJson(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}: ${text.slice(0, 200)}`);
    }
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Provider 1: inboxes.com (17 live domains, zero auth, immediate read)
 */
export const inboxesRail = {
  name: "inboxes",
  async listDomains() {
    const data = await fetchJson("https://inboxes.com/api/v2/domain");
    return (data.domains || []).map((d) => d.qdn).filter(Boolean);
  },
  async provision({ username, domain } = {}) {
    const domains = await this.listDomains();
    if (!domains.length) throw new Error("inboxes.com returned 0 domains");
    const chosen = domain && domains.includes(domain) ? domain : domains[0];
    const user = username || randomUsername("ag");
    const email = `${user}@${chosen}`;
    return { provider: "inboxes", email, username: user, domain: chosen };
  },
  async poll(account) {
    const data = await fetchJson(`https://inboxes.com/api/v2/inbox/${encodeURIComponent(account.email)}`);
    const msgs = Array.isArray(data.msgs) ? data.msgs : [];
    return msgs.map((m) => ({
      id: m.uid || m.id || "",
      from: m.f || m.from || "",
      subject: m.s || m.subject || "",
      date: m.r || m.date || "",
      snippet: m.fe || "",
    }));
  },
  async readMessage(account, msgId) {
    const data = await fetchJson(`https://inboxes.com/api/v2/message/${encodeURIComponent(msgId)}`);
    return {
      id: msgId,
      from: data.f || data.from || "",
      subject: data.s || data.subject || "",
      text: data.text || data.html || "",
      html: data.html || "",
    };
  },
};

/**
 * Provider 2: maildrop.cc (GraphQL, zero auth, immediate read + altinbox aliases)
 */
export const maildropRail = {
  name: "maildrop",
  endpoint: "https://api.maildrop.cc/graphql",
  async provision({ username } = {}) {
    const user = username || randomUsername("ag");
    const email = `${user}@maildrop.cc`;
    return { provider: "maildrop", email, username: user, domain: "maildrop.cc" };
  },
  async poll(account) {
    const mailbox = account.username || account.email.split("@")[0];
    const query = `query ($m: String!) { inbox(mailbox: $m) { id headerfrom subject date } }`;
    const res = await fetchJson(this.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { m: mailbox } }),
    });
    const list = res?.data?.inbox || [];
    return list.map((m) => ({
      id: m.id,
      from: m.headerfrom || "",
      subject: m.subject || "",
      date: m.date || "",
      snippet: "",
    }));
  },
  async readMessage(account, msgId) {
    const mailbox = account.username || account.email.split("@")[0];
    const query = `query ($m: String!, $id: String!) { message(mailbox: $m, id: $id) { id headerfrom subject data html } }`;
    const res = await fetchJson(this.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { m: mailbox, id: msgId } }),
    });
    const m = res?.data?.message || {};
    return {
      id: m.id || msgId,
      from: m.headerfrom || "",
      subject: m.subject || "",
      text: m.data || m.html || "",
      html: m.html || "",
    };
  },
};

/**
 * Provider 3: guerrillamail.com (ajax.php, zero auth, sid_token session)
 */
export const guerrillaRail = {
  name: "guerrillamail",
  base: "https://api.guerrillamail.com/ajax.php",
  async provision() {
    const data = await fetchJson(`${this.base}?f=get_email_address`);
    return {
      provider: "guerrillamail",
      email: data.email_addr,
      sid_token: data.sid_token,
      alias: data.alias,
    };
  },
  async poll(account) {
    if (!account.sid_token) throw new Error("guerrillamail requires sid_token");
    const data = await fetchJson(
      `${this.base}?f=check_email&seq=0&sid_token=${encodeURIComponent(account.sid_token)}`
    );
    const list = Array.isArray(data.list) ? data.list : [];
    return list.map((m) => ({
      id: String(m.mail_id),
      from: m.mail_from || "",
      subject: m.mail_subject || "",
      date: m.mail_date || "",
      snippet: m.mail_excerpt || "",
      body: m.mail_body || "",
    }));
  },
};

/**
 * Provider 4: temp-mail.io (REST v3, zero auth, fresh rotating domains)
 */
export const tempMailIoRail = {
  name: "tempmailio",
  base: "https://api.internal.temp-mail.io/api/v3",
  async provision() {
    const data = await fetchJson(`${this.base}/email/new`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ min_name_length: 10, max_name_length: 10 }),
    });
    return { provider: "tempmailio", email: data.email, token: data.token };
  },
  async poll(account) {
    const list = await fetchJson(`${this.base}/email/${encodeURIComponent(account.email)}/messages`);
    return (Array.isArray(list) ? list : []).map((m) => ({
      id: m.id || "",
      from: m.from || "",
      subject: m.subject || "",
      date: m.created_at || "",
      snippet: (m.body_text || "").slice(0, 200),
      body: m.body_text || m.body_html || "",
    }));
  },
};

export const RAILS = {
  inboxes: inboxesRail,
  maildrop: maildropRail,
  guerrillamail: guerrillaRail,
  tempmailio: tempMailIoRail,
};

/**
 * Provision an inbox with automatic fallback across verified live rails.
 */
export async function provisionInbox({ provider = "auto", username, domain } = {}) {
  const order = provider === "auto" ? ["inboxes", "tempmailio", "maildrop", "guerrillamail"] : [provider];
  const errors = [];
  for (const name of order) {
    const rail = RAILS[name];
    if (!rail) {
      errors.push(`Unknown provider: ${name}`);
      continue;
    }
    try {
      return await rail.provision({ username, domain });
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }
  throw new Error(`All email rails failed: ${errors.join("; ")}`);
}

/**
 * Extract likely OTP / verification codes (4-8 digits or hyphenated 3-3 / 4-4) from email text.
 * Filters out common false positives like years (1990-2099) when not near OTP keywords.
 */
export function extractOtp(text) {
  if (!text || typeof text !== "string") return [];
  const clean = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const candidates = new Set();

  // 1. Contextual matches near OTP/code keywords (highest confidence)
  const kwRe = /(?:code|otp|pin|passcode|verification|verify|token)\s*(?:is|:|#|-)?\s*([0-9]{4,8}|[0-9]{3}-[0-9]{3}|[0-9]{4}-[0-9]{4})\b/gi;
  for (const m of clean.matchAll(kwRe)) {
    candidates.add(m[1].replace(/-/g, ""));
  }

  // 2. Standalone 6-digit codes (standard TOTP/email OTP)
  if (candidates.size === 0) {
    const sixRe = /\b([0-9]{6})\b/g;
    for (const m of clean.matchAll(sixRe)) {
      candidates.add(m[1]);
    }
  }

  return [...candidates];
}

/**
 * Extract verification / confirmation / magic-login URLs from email text or HTML.
 */
export function extractVerificationLinks(text) {
  if (!text || typeof text !== "string") return [];
  const urlRe = /https?:\/\/[^\s"'<>)\]]+/gi;
  const urls = [...new Set(text.match(urlRe) || [])];
  const verifyRe = /(verify|confirm|activate|auth|magic|token=|code=|signup|register|validate)/i;
  return urls.filter((u) => verifyRe.test(u));
}
