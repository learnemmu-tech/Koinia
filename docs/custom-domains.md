# Custom domains

Church administrators can connect a domain they already own. FaithSouls does not transfer the domain or change registrar accounts.

## Lifecycle

1. Admin adds a hostname in **Dashboard → Church settings → Custom domain**.
2. FaithSouls registers it on the Vercel project and stores a pending row. Hostnames are uniquely reserved in PostgreSQL.
3. The UI shows **only DNS records returned by Vercel**.
4. The admin adds those records at their registrar.
5. **Verify** / **Refresh** re-checks Vercel. Routing becomes **active** only when Vercel reports the domain verified and not misconfigured.
6. Middleware serves the existing `/c/{slug}` church website for that Host.
7. **Disconnect** sets status `disconnecting` (routing ineligible immediately), revokes the Upstash mapping, then removes the Vercel attachment. The database row is deleted only after both cache revocation and Vercel removal succeed. The FaithSouls URL keeps working.

Unverified, pending, misconfigured, `disconnecting`, or inactive hostnames never resolve to a church site.

A Vercel HTTP 409 (domain already on the project) is **not** treated as ownership. Orphaned attachments cannot be activated for another church. Ambiguous provider state fails closed.

If Vercel removal fails, the hostname stays reserved as `disconnecting` so another church cannot claim it. Retry disconnect from the dashboard.

If cache deletion fails, disconnect is reported as failed. The hostname stays reserved.

## Environment (server-only)

| Variable | Purpose |
|---|---|
| `VERCEL_TOKEN` | Vercel API token with permission to manage project domains. Required for Connect even when Next.js runs on localhost. |
| `VERCEL_PROJECT_ID` | Target Vercel project. Injected on Vercel; **must be set in `.env.local` for local Connect**. |
| `VERCEL_TEAM_ID` | Required for team projects |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Edge lookup of **active** hostname → church slug |
| `NEXT_PUBLIC_APP_URL` | Canonical platform origin. Production value is `https://www.faithsouls.com`. Its host is reserved and never treated as a customer domain. A leftover `https://app.faithsouls.com` value is rewritten to the www origin by application link builders. |

Do not put tokens in `NEXT_PUBLIC_*` variables.

## Routing

Middleware uses the request `Host` header only (not `x-forwarded-host`). Exact platform hosts (`faithsouls.com`, `www.faithsouls.com`, `app.faithsouls.com`, `faithconnecthub.com`, `*.vercel.app`, localhost, and `NEXT_PUBLIC_APP_URL`) skip custom-domain resolution.

### Platform hosts

Marketing pages and the signed-in application share one canonical origin: `https://www.faithsouls.com`.

- Signed-out visitors on `www.faithsouls.com` see the marketing pages at the clean public URLs.
- Signed-in visitors on `www.faithsouls.com` keep the authenticated application, including `/`, `/pricing`, `/about`, and `/contact`.
- `/signin`, `/signup`, `/onboarding`, `/dashboard`, Clerk callbacks, API routes, webhooks, tRPC, and Next.js internals stay on `www`.
- `https://faithsouls.com` is the apex alias. GET and HEAD page requests 308-redirect to the same path and query on `https://www.faithsouls.com`. `/api/`, `/trpc/`, `/_next/`, `/robots.txt`, `/sitemap.xml`, and `/manifest.webmanifest` are served on the apex without that redirect.
- `https://app.faithsouls.com` is retired. GET and HEAD page requests 308-redirect to the same path and query on `www`. API, tRPC, and Next.js internals stay on the retired host so existing webhook URLs keep working. The hostname remains reserved and cannot be connected as a church domain.
- Vercel must serve `www.faithsouls.com` as the production host. Do not configure a `www` → apex redirect; that would conflict with the apex → `www` redirect.

**Root `faithsouls.com` and `www.faithsouls.com` cannot be church custom domains.** Connecting either host would rewrite the entire platform (auth, dashboard, APIs) to one church. Use a dedicated hostname instead:

- External domain you own, e.g. `www.yourchurch.com`
- Platform-managed church subdomain, e.g. `gracechurch.faithsouls.com` (single label, not `www` / `app` / `api` / `dashboard` / other service names)

`gracechurch.faithsouls.com` is **not** treated as the platform Host. After it is active, visitors on that Host are rewritten to `/c/{slug}`. Platform paths (`/dashboard`, `/settings`, `/onboarding`, …) on that Host redirect back to the canonical platform origin.

Vercel: add that hostname on the same project (no app wildcard). DNS: CNAME the subdomain to the Vercel target shown in the dashboard. Do not point the apex `faithsouls.com` A/ALIAS away from the platform.

Active mappings are cached in Upstash with a **60-second TTL**. Cache payloads are validated before rewrite: hostname must match the request host, slug must be a valid church slug, status must be `active`, and a primary hostname (if present) must be a valid customer hostname. Cache lookup failures **fail closed** (no rewrite). TTL is an extra guard against stale entries; disconnect still deletes the key.

`/dashboard` and other platform paths on a customer host redirect to the canonical platform origin (`https://www.faithsouls.com` in production).

Apex/www: if a different hostname on the **same church** is marked **primary** and **active**, the other active hostname 308-redirects to it only after the primary hostname is validated. Invalid, inactive, or cross-church primaries do not redirect.

FaithSouls `/c/{slug}` URLs are not redirected to the custom domain (avoids redirect loops and keeps a fallback URL).

## HTTPS / SSL display

FaithSouls does **not** show “SSL: Ready”. Vercel does not return a reliable certificate-ready flag in the project-domain API used here. The dashboard shows **HTTPS: pending** while DNS/ownership is incomplete, and **SSL: unknown** after verification. Certificates are provisioned by Vercel; FaithSouls does not store them.

## Local Connect (`next dev`)

The UI error **Custom domains are not configured** means `VERCEL_TOKEN` and/or `VERCEL_PROJECT_ID` are missing. Local Next.js is not treated as an invalid host; Connect still talks to `api.vercel.com`.

1. Put `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, and `VERCEL_TEAM_ID` (if the project is on a team) in `.env.local`.
2. Restart `next dev`.
3. Connect on a real hostname (for example `futureblock.in`) **will register that hostname on the Vercel project**. Do not click Connect until you intend that API call.
4. DNS and HTTPS for that hostname still require public DNS pointing at Vercel. Localhost cannot serve `https://futureblock.in`.

## Local testing

### Simulate a custom domain without buying one (Windows)

`.test` names are RFC 2606 testing hostnames. They are **not** customer domains. Middleware maps them only when `NODE_ENV === "development"` (`next dev`). Production (`next build` / Vercel) ignores `CUSTOM_DOMAIN_DEV_MAPPINGS`. Connect UI and Vercel never accept `.test` names.

1. In `.env.local` (not Vercel):

   `CUSTOM_DOMAIN_DEV_MAPPINGS=revivechurch.test:revive-church`

   The slug must match an existing church (for Revive Church, `revive-church`).

2. Map the name to this machine. Do **not** change production DNS.

   - Open **Notepad as Administrator**.
   - Open `C:\Windows\System32\drivers\etc\hosts`.
   - Add: `127.0.0.1 revivechurch.test`
   - Save.

3. Restart `next dev` so the env var is loaded.

4. Open `http://revivechurch.test:3000` (same port as the app). The public church site should render. `http://localhost:3000/c/revive-church` still works. `http://localhost:3000/dashboard` stays the platform. `http://revivechurch.test:3000/dashboard` redirects to `NEXT_PUBLIC_APP_URL`.

5. To stop: remove the hosts line and unset `CUSTOM_DOMAIN_DEV_MAPPINGS`.

- Connecting a real domain still needs Upstash plus Vercel/DNS on a preview or production deployment.
- Automated tests mock Vercel and Upstash and do not call the live API.

## Real integration test (`revive-test.faithsouls.com`)

Do **not** connect `faithsouls.com` or `www.faithsouls.com`. Do **not** change apex or `www` DNS.

The hostname `revive-test.faithsouls.com` is allowed (single non-service label). Connect goes through Vercel, Redis, and middleware like any customer domain. Local `.test` simulation is unrelated and is not used here.

### Staging / public deployment (manual)

Custom Host + SSL cannot be proven on `localhost`. Use the FaithSouls Vercel project that already serves production (or a dedicated staging project). Preview `*.vercel.app` URLs cannot be used as the church Host.

Required on that deployment (set in Vercel; do not commit secrets):

- `DATABASE_URL` (same RDS the church records live in)
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (edge routing cache)
- `VERCEL_TOKEN` (Domains read/write on **this** project)
- `VERCEL_PROJECT_ID` (injected on Vercel; confirm it matches the project)
- `VERCEL_TEAM_ID` if the project is on a team
- `NEXT_PUBLIC_APP_URL=https://www.faithsouls.com` (canonical platform origin; keeps apex, www, and the retired app host reserved)
- Existing Clerk, S3, and other production secrets already required to boot

Vercel attaches project domains to **Production** unless you assign the hostname to a Git branch in the Vercel dashboard. This test therefore hits the deployment that is Production for that project.

### GoDaddy DNS

Do not add records until Connect shows them in the dashboard. After Connect, copy the table exactly.

Until the UI returns a different target, Vercel’s documented subdomain record is:

| Type | Name / Host | Value | TTL |
|---|---|---|---|
| CNAME | `revive-test` | `cname.vercel-dns.com` | 600 or default |

- Host is **`revive-test` only**, not `@`, not `www`, not `faithsouls.com`.
- If Verify/Refresh shows a TXT row, add that too.
- If the UI value differs from `cname.vercel-dns.com`, use the UI (provider is source of truth).

### Manual test sequence

1. Confirm Revive Church slug is `revive-church` at `https://www.faithsouls.com/c/revive-church`.
2. Confirm `VERCEL_TOKEN` / project env on the live deployment (no deploy from this change set unless you approve).
3. Dashboard → Revive Church → Custom domain → Connect `revive-test.faithsouls.com`.
4. Copy DNS rows. Add only those in GoDaddy. Do not edit apex/`www`.
5. Click Verify / Refresh until status is **active** (verified and not misconfigured). SSL badge stays **unknown** unless Vercel exposes cert readiness.
6. Open `https://revive-test.faithsouls.com` — Revive Church public site.
7. Confirm `https://www.faithsouls.com/c/revive-church` still works, and `https://faithsouls.com/c/revive-church` redirects to that www URL.
8. Confirm `https://www.faithsouls.com/dashboard` stays on www, `https://faithsouls.com/dashboard` redirects to www, and APIs still respond on the apex Host.
9. Open the hostname for another church — must not show Revive.
10. Disconnect when finished. If Vercel removal fails, the hostname stays reserved as `disconnecting`; retry Disconnect. Do not delete other Vercel domains.

## Production checklist

1. Apply migration `0036_church_custom_domains.sql` (no additional migration for this hardening).
2. Set `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, and `VERCEL_TEAM_ID` if needed.
3. Confirm Upstash is set (already required for rate limits on Vercel).
4. Connect a **test domain you own**, add the displayed DNS records, verify, then disconnect.
