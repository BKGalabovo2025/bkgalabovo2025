import path from "path";
import { fileURLToPath } from "url";
import withPWAInit from "@ducanh2912/next-pwa";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Hot reload trigger: 2026-10-29T00:26:00Z

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  skipWaiting: false,
  reloadOnOnline: false,
  extendDefaultRuntimeCaching: false,
  fallbacks: {
    document: "/offline",
  },
  workboxOptions: {
    navigateFallbackDenylist: [
      /^\/dashboard/,
      /^\/login/,
      /^\/members/,
      /^\/families/,
      /^\/finances/,
      /^\/sales/,
      /^\/schedule/,
      /^\/reservations/,
      /^\/subscriptions/,
      /^\/inventory/,
      /^\/tournaments/,
      /^\/rankings/,
      /^\/reports/,
      /^\/settings/,
      /^\/accounting/,
      /^\/training/,
      /^\/camps/,
      /^\/declarations/,
      /^\/certificates/,
      /^\/documents/,
      /^\/parents/,
      /^\/partners/,
      /^\/catalogs/,
      /^\/feedback/,
      /^\/marketing/,
      /^\/inquiries/,
      /^\/recovery/,
      /^\/recovery-zone/,
      /^\/mms/,
      /^\/help/,
      /^\/print-declaration/,
      /^\/sign/,
      /^\/sign-trip/,
      /^\/api/,
    ],
    runtimeCaching: [
      {
        // Никога не кешираме API, RSC или защитени/персонални маршрути в CacheStorage
        urlPattern:
          /^\/(?:api|dashboard|login|members|families|finances|sales|schedule|reservations|subscriptions|inventory|tournaments|rankings|reports|settings|accounting|training|camps|declarations|certificates|documents|parents|partners|catalogs|feedback|marketing|inquiries|recovery|mms|help|print-declaration|sign|sign-trip)(?:\/|$)/i,
        handler: "NetworkOnly",
      },
      {
        // Статични Next.js чанкове
        urlPattern: /^\/_next\/static\/.*/i,
        handler: "CacheFirst",
        options: {
          cacheName: "next-static-assets",
          expiration: {
            maxEntries: 120,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
        },
      },
      {
        // Пълно кеширане на всички 32 звукови файла за Shadow Training за работа в зала без интернет
        urlPattern: /^\/shadow\/.*\.(?:mp3|wav|ogg)$/i,
        handler: "CacheFirst",
        options: {
          cacheName: "shadow-audio-offline-v1",
          expiration: {
            maxEntries: 60,
            maxAgeSeconds: 90 * 24 * 60 * 60, // 90 дни офлайн наличност
          },
        },
      },
      {
        // Не кешираме Firebase Storage (често се качват големи снимки от галерии)
        // Пазим максимум 15 скорошни снимки до 7 дни.
        urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
        handler: "NetworkFirst",
        options: {
          cacheName: "firebase-storage-cache",
          expiration: {
            maxEntries: 15,
            maxAgeSeconds: 7 * 24 * 60 * 60,
          },
        },
      },
      {
        // Изцяло забраняваме кеширането на API заявки към Firestore
        // (защото Firebase SDK има собствена мощна IndexedDB кеш система)
        urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
        handler: "NetworkOnly",
      },
      {
        // Изключваме тежки PDF файлове и видеа от PWA кеша
        urlPattern: /\.(?:pdf|mp4|webm)$/i,
        handler: "NetworkOnly",
      },
    ],
  },
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  serverExternalPackages: ["firebase-admin"],
  outputFileTracingRoot: __dirname,
  // Блокиращи метаданни за всички user-agent-и (вкл. Lighthouse), за да е
  // <meta name="description"> винаги в <head> и на динамичните страници.
  htmlLimitedBots: /.*/,
  turbopack: {
    root: __dirname,
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2678400, // 31 дни кеширане в Vercel Edge CDN (по подразбиране е само 60 сек)
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    localPatterns: [
      {
        pathname: "/**",
      },
    ],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
        ],
      },
      {
        // Позволяваме вграждане на PDF/документи от /api/upload в собствения iframe преглед
        source: "/api/upload",
        headers: [
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
        ],
      },
      {
        // Агресивно кеширане на всички статични медийни файлове и шрифтове в браузъра и CDN
        source:
          "/:all*(svg|jpg|jpeg|png|webp|avif|ico|woff|woff2|ttf|mp3|wav|ogg)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
  experimental: {
    serverActions: {
      // Vercel Hobby ограничава HTTP payload до 4.5MB — задаваме явен лимит
      bodySizeLimit: "4mb",
    },
    optimizePackageImports: ["lucide-react", "date-fns"],
  },
  allowedDevOrigins: process.env.ALLOWED_DEV_ORIGINS
    ? process.env.ALLOWED_DEV_ORIGINS.split(",")
    : [
        "*.cloudworkstations.dev",
        "3000-firebase-bkgalabovo2025-1772179617694.cluster-zti5ytzhlffjiqj6bp4giuli3u.cloudworkstations.dev",
      ],
};

export default withPWA(nextConfig);
