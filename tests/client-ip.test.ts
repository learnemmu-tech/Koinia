import assert from "node:assert/strict";
import test from "node:test";

import {
  clientIpFromHeaders,
  forwardingHeadersTrusted,
  parseClientIp,
} from "../src/lib/security/client-ip.ts";

test("parses valid IPv4, IPv6, and IPv4-mapped IPv6", () => {
  assert.equal(parseClientIp("203.0.113.10"), "203.0.113.10");
  assert.equal(parseClientIp("2001:db8::1"), "2001:db8::1");
  assert.equal(parseClientIp("::ffff:203.0.113.10"), "203.0.113.10");
});

test("rejects malformed, empty, and oversized addresses", () => {
  assert.equal(parseClientIp(""), null);
  assert.equal(parseClientIp("   "), null);
  assert.equal(parseClientIp("not-an-ip"), null);
  assert.equal(parseClientIp("999.1.1.1"), null);
  assert.equal(parseClientIp("abcd"), null);
  assert.equal(parseClientIp("1".repeat(80)), null);
});

test("uses the first forwarded hop only when it is a valid address", () => {
  const headers = new Headers({
    "x-forwarded-for": "203.0.113.10, 198.51.100.20",
  });
  assert.equal(
    clientIpFromHeaders(headers, { VERCEL: "1" } as NodeJS.ProcessEnv),
    "203.0.113.10"
  );
  const malformed = new Headers({
    "x-forwarded-for": "not-an-ip, 203.0.113.10",
  });
  assert.equal(
    clientIpFromHeaders(malformed, { VERCEL: "1" } as NodeJS.ProcessEnv),
    null
  );
});

test("does not trust forwarding headers outside the configured proxy", () => {
  const headers = new Headers({
    "x-forwarded-for": "203.0.113.10",
    "x-real-ip": "203.0.113.11",
    "x-vercel-forwarded-for": "203.0.113.12",
  });
  assert.equal(forwardingHeadersTrusted({} as NodeJS.ProcessEnv), false);
  assert.equal(clientIpFromHeaders(headers, {} as NodeJS.ProcessEnv), null);
  assert.equal(
    clientIpFromHeaders(headers, {
      FAITHSOULS_TRUST_PROXY_HEADERS: "1",
    } as NodeJS.ProcessEnv),
    "203.0.113.12"
  );
});
