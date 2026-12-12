import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { getGitHubEnv } from "@/lib/env";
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

const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");

const nonGlobal = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) nonGlobal.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) nonGlobal.addSubnet(address, prefix, "ipv6");

/** Denies special-use IPv4 ranges and allows IPv6 only in global unicast space. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return nonGlobal.check(address, "ipv4");
  if (version === 6 && !address.includes("%")) {
    return !publicV6.check(address, "ipv6") || nonGlobal.check(address, "ipv6");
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
  if (url.port) return { reason: "non-standard port" };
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

function request(url: URL, method: "HEAD" | "GET", signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      { method, agent: false, lookup: publicLookup, signal, headers: { "User-Agent": "dev-pulse (demo link check)", Accept: "text/html,*/*" } },
      (response) => {
        resolve(response.statusCode ?? 0);
        response.destroy();
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function describeError(error: unknown): string {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === "EPRIVATE") return "private address";
  if (code === "ABORT_ERR" || code === "ETIMEDOUT" || code === "ECONNRESET") return "timed out";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "domain not found";
  if (code === "ECONNREFUSED") return "connection refused";
  if ((typeof code === "string" && code.startsWith("ERR_TLS")) || code === "CERT_HAS_EXPIRED" || code === "DEPTH_ZERO_SELF_SIGNED_CERT") return "TLS certificate error";
  return "no response";
}

export async function checkHomepage(raw: string, deadline?: AbortSignal): Promise<HomepageCheck> {
  const parsed = parseHomepage(raw);
  if ("reason" in parsed) return { ok: false, status: null, reason: parsed.reason };
  const timeout = AbortSignal.timeout(HOMEPAGE_TIMEOUT_MS);
  const signal = deadline ? AbortSignal.any([deadline, timeout]) : timeout;
  try {
    let status = await request(parsed.url, "HEAD", signal);
    if (status === 405 || status === 501) status = await request(parsed.url, "GET", signal);
    return { ok: status >= 200 && status < 400, status, reason: `HTTP ${status}` };
  } catch (error) {
    return { ok: false, status: null, reason: describeError(error) };
  }
}

/** Checks up to `MAX_HOMEPAGE_CHECKS` URLs, `HOMEPAGE_CONCURRENCY` at a time. Never throws. */
export async function checkHomepages(urls: string[], check: typeof checkHomepage = checkHomepage, signal?: AbortSignal): Promise<Map<string, HomepageCheck>> {
  if (check === checkHomepage && getGitHubEnv().HOMEPAGE_PROBES === "disabled") return new Map();
  const queue = [...new Set(urls)].slice(0, MAX_HOMEPAGE_CHECKS);
  const results = new Map<string, HomepageCheck>();
  const worker = async () => {
    for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
      if (signal?.aborted) return;
      results.set(url, await check(url, signal).catch(() => ({ ok: false, status: null, reason: "no response" })));
    }
  };
  await Promise.all(Array.from({ length: HOMEPAGE_CONCURRENCY }, worker));
  return results;
}
