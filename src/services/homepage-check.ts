import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import type { HomepageCheck } from "@/engine";

/**
 * Checks that a repo's homepage URL answers, so a dead demo link earns
 * nothing. The URL is written by the GitHub user, so it is treated as
 * hostile: http(s) only, default ports only, no credentials, and every
 * address the name resolves to must be public, checked again at connect
 * time (no DNS rebinding to localhost or the cloud metadata service). One
 * HEAD request (GET when HEAD isn't allowed), redirects not followed (a 3xx
 * counts as alive), 3 seconds, nothing read from the body.
 */

export const HOMEPAGE_TIMEOUT_MS = 3_000;
export const MAX_HOMEPAGE_CHECKS = 10;
export const HOMEPAGE_CONCURRENCY = 4;

/** True for loopback, private, link-local, CGNAT, multicast, reserved and other non-public addresses. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPrivateAddress(mapped[1]);
    return lower === "::" || lower === "::1" || /^(?:fc|fd|fe[89ab]|ff)/.test(lower) || lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8");
  }
  return true;
}

/** Parses a homepage URL, or says why it won't be requested. */
export function parseHomepage(raw: string): { url: URL } | { reason: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { reason: "not a valid URL" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { reason: "not an http(s) URL" };
  if (url.username || url.password) return { reason: "URL contains credentials" };
  if (url.port && url.port !== "80" && url.port !== "443") return { reason: "non-standard port" };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return { reason: "private address" };
  if (isIP(host) && isPrivateAddress(host)) return { reason: "private address" };
  return { url };
}

/** DNS lookup that refuses names resolving to a private address. Used at connect time. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { all: true, verbatim: true })
    .then((addresses) => {
      if (addresses.length === 0 || addresses.some((item) => isPrivateAddress(item.address))) {
        callback(Object.assign(new Error("private address"), { code: "EPRIVATE" }), "", 4);
        return;
      }
      const first = addresses[0];
      if ((options as { all?: boolean }).all) (callback as unknown as (error: null, list: typeof addresses) => void)(null, addresses);
      else callback(null, first.address, first.family);
    })
    .catch((error: NodeJS.ErrnoException) => callback(error, "", 4));
};

function request(url: URL, method: "HEAD" | "GET"): Promise<number> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      { method, lookup: publicLookup, timeout: HOMEPAGE_TIMEOUT_MS, headers: { "User-Agent": "dev-pulse (demo link check)", Accept: "text/html,*/*" } },
      (response) => {
        resolve(response.statusCode ?? 0);
        response.destroy();
      },
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("timed out"), { code: "ETIMEDOUT" })));
    req.on("error", reject);
    req.end();
  });
}

function describeError(error: unknown): string {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === "EPRIVATE") return "private address";
  if (code === "ETIMEDOUT" || code === "ECONNRESET") return "timed out";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "domain not found";
  if (code === "ECONNREFUSED") return "connection refused";
  if ((typeof code === "string" && code.startsWith("ERR_TLS")) || code === "CERT_HAS_EXPIRED" || code === "DEPTH_ZERO_SELF_SIGNED_CERT") return "TLS certificate error";
  return "no response";
}

export async function checkHomepage(raw: string): Promise<HomepageCheck> {
  const parsed = parseHomepage(raw);
  if ("reason" in parsed) return { ok: false, status: null, reason: parsed.reason };
  try {
    let status = await request(parsed.url, "HEAD");
    if (status === 405 || status === 501) status = await request(parsed.url, "GET");
    return { ok: status >= 200 && status < 400, status, reason: `HTTP ${status}` };
  } catch (error) {
    return { ok: false, status: null, reason: describeError(error) };
  }
}

/** Checks up to `MAX_HOMEPAGE_CHECKS` URLs, `HOMEPAGE_CONCURRENCY` at a time. Never throws. */
export async function checkHomepages(urls: string[], check: (url: string) => Promise<HomepageCheck> = checkHomepage): Promise<Map<string, HomepageCheck>> {
  const queue = [...new Set(urls)].slice(0, MAX_HOMEPAGE_CHECKS);
  const results = new Map<string, HomepageCheck>();
  const worker = async () => {
    for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
      results.set(url, await check(url).catch(() => ({ ok: false, status: null, reason: "no response" })));
    }
  };
  await Promise.all(Array.from({ length: HOMEPAGE_CONCURRENCY }, worker));
  return results;
}
