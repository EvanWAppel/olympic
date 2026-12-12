// Anonymous smoke probe for scripts/smoke-anon.mjs (N7 automation, and the
// 2026-10-10 incident follow-up: every prod smoke test includes an anonymous
// probe of the private routes). Plain ESM + JSDoc so the CLI runs under bare
// `node` and vitest can import it (fetch is injectable).
//
// The table must cover every route the app serves; a unit test walks src/app
// and fails when a page or route handler is neither probed nor in EXEMPT.
//
// Safety: requests carry no cookies, and every non-GET body is empty or `{}`.
// If a guard ever went missing, a probe still couldn't write anything: the
// payloads fail validation, DELETE /api/all-data lacks its confirm header, and
// the workout id doesn't exist.

/**
 * @typedef {{
 *   method: "GET" | "POST" | "PATCH" | "DELETE",
 *   pattern: string,
 *   path: string,
 *   access: "public" | "private",
 *   expect: number,
 *   location?: string,
 *   headers?: Record<string, string>,
 *   body?: string,
 *   note?: string,
 *   accessGate?: boolean,
 * }} SmokeRoute
 */
/** @typedef {{ status?: number, location?: string | null }} Observed */
/** @typedef {(url: string, init?: RequestInit) => Promise<Response>} FetchLike */

const NO_SUCH_ID = "00000000-0000-0000-0000-000000000000"
const JSON_HEADERS = { "content-type": "application/json" }

/**
 * @param {string} method
 * @param {string} pattern
 */
export const routeKey = (method, pattern) => `${method} ${pattern}`

/**
 * Routes deliberately not probed, each with the reason.
 * @type {{ method: string, pattern: string, reason: string }[]}
 */
export const EXEMPT = []

/**
 * The probe table. `now` picks the recap year so the dynamic recap routes hit
 * a year that exists.
 * @param {Date} [now]
 * @returns {SmokeRoute[]}
 */
export function smokeRoutes(now = new Date()) {
  const year = now.getFullYear()
  /** @type {(method: SmokeRoute["method"], pattern: string, extra?: Partial<SmokeRoute>) => SmokeRoute} */
  const pub = (method, pattern, extra = {}) => ({
    method,
    pattern,
    path: pattern,
    access: "public",
    expect: 200,
    ...extra,
  })
  /** @type {(method: SmokeRoute["method"], pattern: string, expect: number, extra?: Partial<SmokeRoute>) => SmokeRoute} */
  const priv = (method, pattern, expect, extra = {}) => ({
    method,
    pattern,
    path: pattern,
    access: "private",
    expect,
    ...extra,
  })
  /** @type {(method: SmokeRoute["method"], pattern: string, extra?: Partial<SmokeRoute>) => SmokeRoute} */
  const gate = (method, pattern, extra = {}) => priv(method, pattern, 403, { accessGate: true, ...extra })
  const emptyJson = { headers: JSON_HEADERS, body: "{}" }

  return [
    // Public pages and assets.
    pub("GET", "/"),
    pub("GET", "/about"),
    pub("GET", "/changelog"),
    pub("GET", "/demo"),
    pub("GET", "/recap", { expect: 307, location: "/recap/", note: "redirects to the newest year" }),
    pub("GET", "/recap/[year]", { path: `/recap/${year}` }),
    pub("GET", "/opengraph-image"),
    pub("GET", "/recap/[year]/opengraph-image", { path: `/recap/${year}/opengraph-image` }),
    pub("GET", "/robots.txt"),
    pub("GET", "/resume.pdf"),
    pub("GET", "/manifest.json"),
    // Public API.
    pub("GET", "/api/workouts", { note: "public list incl. notes preview (PRD §6)" }),
    pub("GET", "/api/version"),
    pub("GET", "/api/steps", { note: "daily step totals, same numbers the dashboard charts" }),

    // Cloudflare Access app (src/lib/access.ts ACCESS_PATHS): without an
    // Access token the proxy answers 403 before any handler runs. Through
    // Cloudflare itself, an anonymous request gets a 302 to the Access login,
    // which checkResult also accepts for these rows.
    gate("GET", "/login"),
    gate("GET", "/settings"),
    gate("POST", "/api/auth/login/options", emptyJson),
    gate("POST", "/api/auth/login/verify", emptyJson),
    gate("POST", "/api/auth/register/options", emptyJson),
    gate("POST", "/api/auth/register/verify", emptyJson),
    gate("POST", "/api/auth/logout"),
    gate("GET", "/api/settings"),
    gate("PATCH", "/api/settings", emptyJson),
    gate("GET", "/api/health/secret"),
    gate("POST", "/api/health/secret"),
    gate("GET", "/api/export"),
    gate("DELETE", "/api/all-data", { note: "no x-confirm-delete header" }),
    gate("POST", "/api/health/import"),
    gate("POST", "/api/health/blob-upload", emptyJson),

    // Private API outside Access: owner passkey session required.
    priv("POST", "/api/workouts", 401, emptyJson),
    priv("PATCH", "/api/workouts/[id]", 401, { path: `/api/workouts/${NO_SUCH_ID}`, ...emptyJson }),
    priv("DELETE", "/api/workouts/[id]", 401, { path: `/api/workouts/${NO_SUCH_ID}` }),
    priv("GET", "/api/mood", 401),
    priv("POST", "/api/mood", 401, emptyJson),
    // Ingest: bearer secret required.
    priv("POST", "/api/health/ingest", 401, { ...emptyJson, note: "no Authorization header" }),
    priv("POST", "/api/health/ingest", 401, {
      headers: { ...JSON_HEADERS, authorization: "Bearer smoke-probe-not-the-secret" },
      body: "{}",
      note: "wrong bearer secret",
    }),
  ]
}

/**
 * An absolute https URL on a `<team>.cloudflareaccess.com` host.
 * @param {string | null | undefined} location
 */
function isCloudflareAccessLogin(location) {
  if (!location) return false
  try {
    const url = new URL(location)
    return url.protocol === "https:" && url.hostname.endsWith(".cloudflareaccess.com")
  } catch {
    return false
  }
}

/**
 * @param {SmokeRoute} route
 * @param {Observed} observed
 * @returns {{ ok: boolean, reason: string }}
 */
export function checkResult(route, observed) {
  const { status } = observed
  // Through Cloudflare (the custom domain), an anonymous request to an Access
  // route never reaches the origin: Access answers with a 302 to its login.
  if (route.accessGate && status === 302 && isCloudflareAccessLogin(observed.location)) {
    return { ok: true, reason: "302 → Cloudflare Access login" }
  }
  if (status === route.expect) {
    if (route.location === undefined) return { ok: true, reason: `${status}` }
    const loc = observed.location ?? ""
    let target = loc
    try {
      target = new URL(loc, "http://smoke.invalid").pathname
    } catch {
      // keep the raw value
    }
    // Match on a path boundary: "/login" accepts "/login" and "/login/..." but
    // not "/login-elsewhere"; "/recap/" accepts "/recap/2026".
    const want = route.location
    const ok =
      loc !== "" &&
      (target === want || target.startsWith(want.endsWith("/") ? want : `${want}/`))
    return {
      ok,
      reason: ok ? `${status} → ${target}` : `${status} → ${loc || "(no location)"}, expected → ${route.location}`,
    }
  }
  if (route.access === "private" && status !== undefined && status >= 200 && status < 300) {
    return { ok: false, reason: `EXPOSED: anonymous request got ${status}, expected ${route.expect}` }
  }
  return { ok: false, reason: `got ${status}, expected ${route.expect}` }
}

/**
 * @param {string} baseUrl
 * @param {SmokeRoute} route
 * @param {FetchLike} [fetchImpl]
 * @returns {Promise<{ ok: boolean, reason: string, status?: number }>}
 */
export async function probeRoute(baseUrl, route, fetchImpl = fetch) {
  const url = `${baseUrl.replace(/\/+$/, "")}${route.path}`
  try {
    const res = await fetchImpl(url, {
      method: route.method,
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
      headers: route.headers ?? {},
      body: route.body,
    })
    // Drain so keep-alive sockets don't pile up.
    await res.arrayBuffer().catch(() => undefined)
    const observed = { status: res.status, location: res.headers.get("location") }
    return { ...checkResult(route, observed), status: res.status }
  } catch (err) {
    return { ok: false, reason: `request failed: ${err instanceof Error ? err.message : err}` }
  }
}

/**
 * Probes every route in order. Exit code 0 when all match, 1 otherwise.
 * @param {{ baseUrl: string, fetchImpl?: FetchLike, now?: Date }} opts
 * @returns {Promise<{ exitCode: 0 | 1, lines: string[] }>}
 */
export async function runSmoke({ baseUrl, fetchImpl = fetch, now = new Date() }) {
  const routes = smokeRoutes(now)
  const lines = []
  let failures = 0
  for (const route of routes) {
    const r = await probeRoute(baseUrl, route, fetchImpl)
    if (!r.ok) failures++
    const label = `${route.method} ${route.path}`.padEnd(48)
    lines.push(`${r.ok ? "ok  " : "FAIL"}  ${route.access.padEnd(7)}  ${label}  ${r.reason}`)
  }
  lines.push(
    failures === 0
      ? `All ${routes.length} anonymous probes passed against ${baseUrl}.`
      : `${failures} of ${routes.length} anonymous probes FAILED against ${baseUrl}.`,
  )
  return { exitCode: failures === 0 ? 0 : 1, lines }
}
