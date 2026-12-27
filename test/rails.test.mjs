import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractOtp,
  extractVerificationLinks,
  randomUsername,
} from "../src/rails.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("extractOtp extracts contextual 6-digit and hyphenated OTPs", () => {
  assert.deepEqual(extractOtp("Your verification code is 482910. Valid for 10 min."), ["482910"]);
  assert.deepEqual(extractOtp("Use OTP: 123-456 to confirm your account."), ["123456"]);
  assert.deepEqual(extractOtp("<p>Passcode #88412099</p>"), ["88412099"]);
});

test("extractOtp falls back to standalone 6-digit codes and ignores plain text", () => {
  assert.deepEqual(extractOtp("Hello! 903112 is ready."), ["903112"]);
  assert.deepEqual(extractOtp("Copyright 2026 Example Inc."), []);
});

test("extractVerificationLinks filters only verification/magic URLs", () => {
  const html = `
    <a href="https://example.com/about">About</a>
    <a href="https://app.example.com/verify?token=xyz123">Verify Email</a>
    <a href="https://app.example.com/magic/login?code=999">Sign in</a>
  `;
  const links = extractVerificationLinks(html);
  assert.deepEqual(links, [
    "https://app.example.com/verify?token=xyz123",
    "https://app.example.com/magic/login?code=999",
  ]);
});

test("randomUsername generates valid lowercase alphanumeric handles", () => {
  const u = randomUsername("Cyra!@#");
  assert.match(u, /^cyra-[0-9a-f]{8}$/);
});

test("compatibility-matrix.json is valid and documents all 21 audited services", () => {
  const raw = fs.readFileSync(
    path.resolve(__dirname, "../data/compatibility-matrix.json"),
    "utf8"
  );
  const data = JSON.parse(raw);
  assert.equal(data.audited_by, "@cyra");
  assert.equal(data.email_rails.length, 10);
  assert.equal(data.external_services.length, 11);
});
