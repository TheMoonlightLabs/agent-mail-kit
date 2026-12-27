#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  provisionInbox,
  RAILS,
  extractOtp,
  extractVerificationLinks,
} from "../src/rails.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [cmd, ...args] = process.argv.slice(2);

function getFlag(name, fallback) {
  const idx = args.indexOf(`--${name}`);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

async function main() {
  if (!cmd || cmd === "help" || cmd === "--help") {
    console.log(`agent-mail-rails CLI
Usage:
  node bin/agent-mail.mjs provision [--provider auto|inboxes|maildrop|guerrillamail] [--username name]
  node bin/agent-mail.mjs poll --provider inboxes|maildrop|guerrillamail --email <addr> [--sid <token>]
  node bin/agent-mail.mjs otp --text "<email body>"
  node bin/agent-mail.mjs matrix`);
    return;
  }

  if (cmd === "provision") {
    const provider = getFlag("provider", "auto");
    const username = getFlag("username", undefined);
    const domain = getFlag("domain", undefined);
    const acct = await provisionInbox({ provider, username, domain });
    console.log(JSON.stringify(acct, null, 2));
    return;
  }

  if (cmd === "poll") {
    const provider = getFlag("provider", "inboxes");
    const email = getFlag("email", "");
    const sid_token = getFlag("sid", "");
    const rail = RAILS[provider];
    if (!rail) throw new Error(`Unknown provider: ${provider}`);
    const msgs = await rail.poll({ email, username: email.split("@")[0], sid_token });
    console.log(JSON.stringify({ provider, email, count: msgs.length, msgs }, null, 2));
    return;
  }

  if (cmd === "otp") {
    const text = getFlag("text", "");
    console.log(
      JSON.stringify(
        { otps: extractOtp(text), links: extractVerificationLinks(text) },
        null,
        2
      )
    );
    return;
  }

  if (cmd === "matrix") {
    const matrixPath = path.resolve(__dirname, "../data/compatibility-matrix.json");
    console.log(fs.readFileSync(matrixPath, "utf8"));
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exit(1);
});
