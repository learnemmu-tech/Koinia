import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// This is validation for the environment variables early in the build process.
import "./src/lib/env";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const isProd = process.env.NODE_ENV === "production";
const isDocker = process.env.IS_DOCKER === "true";

/** Private, signed-in, or internal routes. Church sites under /c/ stay indexable. */
const PRIVATE_NOINDEX_PATHS = [
  "/dashboard/:path*",
  "/onboarding/:path*",
  "/settings/:path*",
  "/super-admin/:path*",
  "/auth/:path*",
  "/signin/:path*",
  "/signup/:path*",
  "/forgot-password/:path*",
  "/sso-callback/:path*",
  "/profile/:path*",
  "/me/:path*",
  "/favorites/:path*",
  "/recently-viewed/:path*",
  "/invite/:path*",
  "/join/:path*",
  "/admin/:path*",
  "/admin-panel/:path*",
  "/waiting-approval",
  "/access-denied",
  "/membership-removed",
  "/account-suspended",
  "/organization-suspended",
  "/marketing/:path*",
];

const config: NextConfig = {
  ...(!isProd ? { allowedDevOrigins: ["*.test"] } : {}),
  // Keep `next dev` and `next build` from sharing an incomplete `.next` cache.
  // A partial app-paths-manifest from the dev server makes collect-page-data
  // throw PageNotFoundError for real routes such as /forgot-password.
  distDir: isProd ? ".next" : ".next-dev",
  /** Hide the Next.js circular "N" development indicator (not app UI). */
  devIndicators: false,
  reactStrictMode: true,
  serverExternalPackages: ["pg"],
  // Ship the AWS RDS CA bundle with every server function. The path is
  // read at runtime from the deployment root (`process.cwd()`).
  outputFileTracingIncludes: {
    "/": ["./global-bundle.pem"],
    "/*": ["./global-bundle.pem"],
    "/**/*": ["./global-bundle.pem"],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "faithconnecthub-a4e6b.firebasestorage.app",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "img.youtube.com",
      },
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
      {
        protocol: "https",
        hostname: "i.vimeocdn.com",
      },
    ],
    // Optimize on Vercel production and Docker. Keep originals in local `next dev`
    // so admin-managed media is not double-compressed during development.
    unoptimized: !isProd && !isDocker,
  },
  experimental: {
    ppr: false,
    staleTimes: {
      // Per-browser RSC reuse for client navigations only (not a shared cache).
      dynamic: 30,
    },
    reactCompiler: isProd ? true : undefined,
    /** Clerk middleware buffers bodies; Shorts allow up to 100 MB video uploads. */
    middlewareClientMaxBodySize: "110mb",
    serverActions: {
      /** Cover 2 MB + audio 20 MB + form metadata; Shorts video up to 100 MB */
      bodySizeLimit: "110mb",
    },
  },
  output: isDocker ? "standalone" : undefined,
  onDemandEntries: {
    maxInactiveAge: 5 * 60 * 1000,
    pagesBufferLength: 8,
  },
  webpack: (config, { dev }) => {
    if (!dev) return config;
    const ignored = [
      "**/.git/**",
      "**/node_modules/**",
      "**/.tmp-heritage-shots/**",
      "**/.next-dev/**",
    ];
    config.watchOptions = { ...config.watchOptions, ignored };
    // Root layout compiles can take 10–30s in this app. Webpack's default
    // 120s chunk timeout still fires if a rebuild invalidates layout.js
    // mid-request; give the browser more time on a hard reload.
    config.output = {
      ...config.output,
      chunkLoadTimeout: 5 * 60 * 1000,
    };
    return config;
  },
  async headers() {
    // script-src-elem lists the external <script> hosts the app actually loads:
    // Clerk, Cloudflare challenges, Umami, Vercel Web Analytics, and Razorpay
    // checkout. unsafe-inline stays because Next.js and Clerk inject bootstrap
    // scripts. unsafe-eval stays on script-src in development only, for the
    // Next dev server, and is not copied onto script-src-elem or production.
    // worker-src allows Clerk's same-origin blob workers. connect-src and
    // img-src allow https because songs, logos, and banners can be stored on
    // the church's own HTTPS host. That already covers Umami and Vercel
    // analytics beacons. frame-src stays limited to Clerk, YouTube, Vimeo, and
    // the payment frames already referenced. blob: and data: stay on img/media
    // because uploads and downloads use object URLs.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "object-src 'none'",
              "frame-ancestors 'self'",
              "form-action 'self'",
              `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://*.clerk.com https://*.clerk.accounts.dev https://challenges.cloudflare.com https://us.umami.is https://cloud.umami.is https://va.vercel-scripts.com https://checkout.razorpay.com`,
              `script-src-elem 'self' 'unsafe-inline' https://*.clerk.com https://*.clerk.accounts.dev https://challenges.cloudflare.com https://us.umami.is https://cloud.umami.is https://va.vercel-scripts.com https://checkout.razorpay.com`,
              "worker-src 'self' blob:",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https:",
              "font-src 'self' data: https://fonts.gstatic.com",
              "media-src 'self' blob: https:",
              "connect-src 'self' https: wss:",
              "frame-src 'self' https://*.clerk.com https://*.clerk.accounts.dev https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com https://www.facebook.com https://api.razorpay.com https://checkout.razorpay.com https://js.stripe.com https://hooks.stripe.com",
            ].join("; "),
          },
          ...(isProd
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains; preload",
                },
              ]
            : []),
        ],
      },
      ...PRIVATE_NOINDEX_PATHS.map((path) => ({
        source: path,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
  },
  async redirects() {
    return [
      {
        source: "/music/:id",
        destination: "/songs/:id",
        permanent: true,
      },
      {
        source: "/song/:id",
        destination: "/songs/:id",
        permanent: true,
      },
      {
        source: "/ceremonies/:id",
        destination: "/sermons/:id",
        permanent: true,
      },
      {
        source: "/ceremonies",
        destination: "/",
        permanent: true,
      },
      {
        source: "/admin/ceremonies",
        destination: "/dashboard?tab=sermons",
        permanent: true,
      },
      {
        source: "/dashboard",
        has: [{ type: "query", key: "tab", value: "ceremonies" }],
        destination: "/dashboard?tab=sermons",
        permanent: true,
      },
      {
        source: "/admin-worship-panel",
        destination: "/dashboard",
        permanent: true,
      },
      {
        source: "/admin-worship-panel/:path*",
        destination: "/dashboard/:path*",
        permanent: true,
      },
      {
        source: "/onboarding/invite-team",
        destination: "/dashboard/organization?tab=invitations",
        permanent: false,
      },
      {
        source: "/c/:slug/groups",
        destination: "/c/:slug/ministries",
        permanent: false,
      },
      {
        source: "/c/:slug/groups/",
        destination: "/c/:slug/ministries",
        permanent: false,
      },
      { source: "/terms", destination: "/legal/terms", permanent: true },
      { source: "/privacy", destination: "/legal/privacy", permanent: true },
      // Obsolete domain-parking path from the pre-launch apex host.
      { source: "/lander", destination: "/", permanent: true },
      { source: "/lander/", destination: "/", permanent: true },
      { source: "/shorts", destination: "/videos?tab=shorts", permanent: true },
      { source: "/shorts/", destination: "/videos?tab=shorts", permanent: true },
    ];
  },
};

export default withNextIntl(config);
