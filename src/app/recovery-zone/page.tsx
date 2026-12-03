import fs from "fs";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import path from "path";

import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
import {
  getActiveStandingCampaignsAdmin,
  getPublicReviewsAdmin,
} from "@/services/admin/feedback-service.admin";
import { getSiteByIdAdmin } from "@/services/admin/site-service.admin";

import RecoveryZoneClient from "./RecoveryZoneClient";

export const revalidate = 3600; // ISR: Revalidate every 1 hour (admin mutations use revalidatePath)

export const metadata: Metadata = {
  title: "Recovery Zone by ZM | Професионално Възстановяване",
  description:
    "Възстановете се по-бързо с най-съвременната технология Hyperice Normatec 3. Професионално решение за спортисти и активни хора.",
  alternates: {
    canonical: "/recovery-zone",
  },
  openGraph: {
    title: "Recovery Zone by ZM | Професионално Възстановяване",
    description:
      "Възстановете се по-бързо с най-съвременната технология Hyperice Normatec 3.",
    url: "https://bkgalabovo2025.vercel.app/recovery-zone",
    siteName: "Recovery Zone",
    images: [
      {
        url: "https://bkgalabovo2025.vercel.app/recovery-zone/rz-logo-horizontal.png",
        width: 1200,
        height: 630,
        alt: "Recovery Zone by ZM Logo",
      },
    ],
    locale: "bg_BG",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Recovery Zone by ZM",
    description: "Професионално решение за спортисти и активни хора.",
    images: [
      "https://bkgalabovo2025.vercel.app/recovery-zone/rz-logo-horizontal.png",
    ],
  },
};

function serializeDoc(data: unknown): unknown {
  if (!data) return data;
  if (Array.isArray(data)) {
    return data.map(serializeDoc);
  }
  if (typeof data === "object") {
    const copy = { ...data } as Record<string, unknown>;
    for (const key of Object.keys(copy)) {
      const val = copy[key];
      if (
        val &&
        typeof val === "object" &&
        "toDate" in val &&
        typeof (val as { toDate?: () => Date }).toDate === "function"
      ) {
        copy[key] = (val as { toDate: () => Date }).toDate().toISOString();
      } else if (val && typeof val === "object" && "_seconds" in val) {
        copy[key] = new Date(
          (val as { _seconds: number })._seconds * 1000
        ).toISOString();
      } else {
        copy[key] = serializeDoc(val);
      }
    }
    return copy;
  }
  return data;
}

export default async function RecoveryZonePage(props: {
  searchParams?: Promise<{ verify?: string }>;
}) {
  const searchParams = await props.searchParams;
  if (searchParams?.verify) {
    redirect(`/cert/${encodeURIComponent(searchParams.verify)}`);
  }

  const [site, initialReviews, campaigns, recoveryServices] = await Promise.all(
    [
      serverCache.get(
        "site:recoveryzone",
        () => getSiteByIdAdmin("recoveryzone"),
        300_000
      ),
      getPublicReviewsAdmin("recoveryzone"),
      getActiveStandingCampaignsAdmin("recoveryzone"),
      serverCache.get(
        "recovery:sessions",
        async () => {
          try {
            const adminDb = getAdminDb();
            const snap = await adminDb.collection("sessions").get();
            return snap.docs
              .filter((doc) => {
                const data = doc.data();
                return (
                  data.isActive !== false &&
                  (!data.siteId || data.siteId === "recoveryzone")
                );
              })
              .map(
                (doc) =>
                  serializeDoc({ id: doc.id, ...doc.data() }) as Record<
                    string,
                    unknown
                  >
              );
          } catch (error) {
            console.error(
              "Failed to fetch sessions for recovery zone page:",
              error
            );
            return [];
          }
        },
        300_000
      ),
    ]
  );

  const standingSurveyId =
    campaigns.length > 0
      ? (campaigns.find((c) => c.eventType === "recovery") || campaigns[0]).id
      : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "HealthAndBeautyBusiness",
    name: site?.name || "Recovery Zone by ZM",
    image:
      "https://bkgalabovo2025.vercel.app/recovery-zone/rz-logo-horizontal.png",
    "@id": "https://bkgalabovo2025.vercel.app/recovery-zone",
    url: "https://bkgalabovo2025.vercel.app/recovery-zone",
    telephone: site?.phone || "+359899829923",
    address: {
      "@type": "PostalAddress",
      streetAddress: site?.address || "Спортна зала „Енергетик“",
      addressLocality: "Гълъбово",
      postalCode: "6280",
      addressCountry: "BG",
    },
  };

  // Read images from public/recovery-zone
  let hallImages: string[] = [];
  try {
    const dirPath = path.join(process.cwd(), "public", "recovery-zone");
    if (fs.existsSync(dirPath)) {
      const files = fs.readdirSync(dirPath);
      const excludedLogos = new Set([
        "1.png",
        "rz-badge.png",
        "rz-icon-square.png",
        "rz-logo-horizontal.png",
      ]);
      hallImages = files
        .filter(
          (f: string) =>
            f.match(/\.(jpg|jpeg|png|webp|gif)$/i) &&
            !excludedLogos.has(f.toLowerCase())
        )
        .map((f: string) => `/recovery-zone/${f}`);
    }
  } catch (error) {
    console.error("Failed to read recovery-zone images:", error);
  }

  if (hallImages.length === 0) {
    // Fallback if folder is empty or doesn't exist
    hallImages = ["/1.png", "/1.png"];
  }

  if (!site) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-black text-white">
        <div className="text-center">
          <h1 className="mb-4 text-2xl font-bold">Обектът не е намерен</h1>
          <Link href="/" className="text-emerald-500 hover:underline">
            Обратно към началната страница
          </Link>
        </div>
      </main>
    );
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <RecoveryZoneClient
        site={site}
        hallImages={hallImages}
        initialReviews={initialReviews}
        initialStandingSurveyId={standingSurveyId}
        procedures={recoveryServices}
      />
    </>
  );
}
