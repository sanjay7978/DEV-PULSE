/**
 * Security headers for every response (applied in next.config.ts). Pure, so
 * the policy is unit-tested.
 *
 * Scripts allow 'unsafe-inline': Next.js writes its page data as inline
 * scripts, and allowing them one by one needs a nonce from middleware and
 * fully dynamic pages. So this policy limits where scripts, data, frames and
 * forms can go; it does not by itself stop an injected inline script.
 */

/** The only outside hosts the browser loads anything from: GitHub and Google avatars, and images owners uploaded to their repositories. */
export const IMAGE_HOSTS = ["avatars.githubusercontent.com", "lh3.googleusercontent.com", "repository-images.githubusercontent.com"] as const;

interface Options {
  /** `next dev`: React Refresh evaluates code and hot reload uses a websocket. */
  dev?: boolean;
  /** A Vercel preview deployment, where Vercel injects its comment toolbar. */
  preview?: boolean;
}

export function contentSecurityPolicy({ dev = false, preview = false }: Options = {}): string {
  const toolbar = preview ? ["https://vercel.live"] : [];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), ...toolbar],
    "style-src": ["'self'", "'unsafe-inline'", ...toolbar],
    // blob: and data: are the browser-made exports (wallpaper, X-ray image).
    "img-src": ["'self'", "data:", "blob:", ...IMAGE_HOSTS.map((host) => `https://${host}`), ...(preview ? ["https://vercel.live", "https://vercel.com"] : [])],
    "font-src": ["'self'", "data:", ...(preview ? ["https://vercel.live", "https://assets.vercel.com"] : [])],
    "connect-src": ["'self'", ...(dev ? ["ws:"] : []), ...(preview ? ["https://vercel.live", "wss://ws-us3.pusher.com"] : [])],
    "media-src": ["'self'"],
    "worker-src": ["'self'", "blob:"],
    "frame-src": preview ? toolbar : ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

export function securityHeaders(options: Options = {}): Array<{ key: string; value: string }> {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    // For browsers that don't read frame-ancestors.
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // AI Viva uses the microphone; nothing uses the rest.
    { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)" },
  ];
}
