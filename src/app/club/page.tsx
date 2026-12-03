import fs from "fs";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import path from "path";

import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
import { getPublicReviewsAdmin } from "@/services/admin/feedback-service.admin";
import { getSiteByIdAdmin } from "@/services/admin/site-service.admin";

import ClubClient from "./ClubClient";

export const revalidate = 3600;

const withTimeout = <T,>(
  promise: Promise<T>,
  ms: number,
  fallback: T
): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
};

export const metadata: Metadata = {
  title: "БК Гълъбово | Бадминтон клуб Гълъбово",
  description:
    "Официален сайт на Бадминтон клуб Гълъбово — турнири, ранглиста, тренировки и членство. Град Гълъбово.",
  alternates: {
    canonical: "/club",
  },
  openGraph: {
    title: "БК Гълъбово | Бадминтон клуб Гълъбово",
    description:
      "Официален сайт на Бадминтон клуб Гълъбово — турнири, ранглиста, тренировки и членство.",
    url: "https://bkgalabovo2025.vercel.app/club",
    siteName: "БК Гълъбово",
    images: [
      {
        url: "https://bkgalabovo2025.vercel.app/bk-hero.webp",
        width: 1200,
        height: 630,
        alt: "БК Гълъбово",
      },
    ],
    locale: "bg_BG",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "БК Гълъбово",
    description: "Официален сайт на Бадминтон клуб Гълъбово.",
    images: ["https://bkgalabovo2025.vercel.app/bk-hero.webp"],
  },
};

export default async function ClubMainPage(props: {
  searchParams?: Promise<{ verify?: string }>;
}) {
  const searchParams = await props.searchParams;
  if (searchParams?.verify) {
    redirect(`/cert/${encodeURIComponent(searchParams.verify)}`);
  }
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOf7Days = new Date(now);
  endOf7Days.setDate(now.getDate() + 7);
  endOf7Days.setHours(23, 59, 59, 999);

  // Fetch site info, schedule and public reviews in parallel with serverCache and timeout protection
  const { clubSite, scheduleRaw, reviewStats } = await serverCache.get(
    "club:public-data",
    async () => {
      const [site, snap, reviews] = await Promise.all([
        withTimeout(
          getSiteByIdAdmin("bkgalabovo").catch(() => null),
          3500,
          null
        ),
        withTimeout(
          (async () => {
            try {
              const adminDb = getAdminDb();
              return await adminDb
                .collection("events")
                .where("siteId", "==", "bkgalabovo")
                .get();
            } catch (error) {
              console.error("Failed to fetch events for club page:", error);
              return { docs: [] };
            }
          })(),
          3500,
          { docs: [] }
        ),
        withTimeout(
          getPublicReviewsAdmin("bkgalabovo").catch(() => []),
          3500,
          []
        ),
      ]);

      const raw = snap.docs.map((doc) => {
        const data = doc.data();
        let startDateStr = new Date().toISOString();
        if (data.startDate) {
          startDateStr =
            typeof data.startDate === "string"
              ? data.startDate
              : data.startDate.toDate?.().toISOString() || data.startDate;
        }

        let endDateStr = new Date().toISOString();
        if (data.endDate) {
          endDateStr =
            typeof data.endDate === "string"
              ? data.endDate
              : data.endDate.toDate?.().toISOString() || data.endDate;
        }

        const isTournament =
          data.type === "competition" ||
          Boolean(data.tournamentUrl) ||
          Boolean(data.tournamentId);

        return {
          id: doc.id,
          title: (data.title || "Тренировка") as string,
          startTime: startDateStr,
          endTime: endDateStr,
          type: (data.type ||
            (isTournament ? "competition" : "training")) as string,
          isTournament,
          isCancelled: !!data.isCancelled,
          description: (data.description || "") as string,
          location: (data.location || 'Спортна зала „Енергетик"') as string,
          tournamentUrl: (data.tournamentUrl || null) as string | null,
          tournamentId: (data.tournamentId || null) as string | null,
          attachmentUrl: (data.attachmentUrl || null) as string | null,
          attachmentName: (data.attachmentName || null) as string | null,
          attachmentType: (data.attachmentType || null) as
            "pdf" | "word" | "excel" | "other" | null,
        };
      });

      const reviewCount = reviews.length;
      const averageRating =
        reviewCount > 0
          ? Number(
              (
                reviews.reduce(
                  (sum, r) => sum + (Number(r.overallRating) || 0),
                  0
                ) / reviewCount
              ).toFixed(1)
            )
          : 0;

      return {
        clubSite: site,
        scheduleRaw: raw,
        reviewStats: { averageRating, count: reviewCount },
      };
    },
    300_000 // 5 minutes in-memory cache
  );

  // Next 7 days upcoming schedule for club homepage
  const schedule = scheduleRaw
    .filter((event) => {
      const eventStart = new Date(event.startTime);
      const eventEnd = event.endTime ? new Date(event.endTime) : eventStart;
      return eventEnd >= startOfDay && eventStart <= endOf7Days;
    })
    .sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );

  // Fetch hall images dynamically
  let hallImages: string[] = [];
  try {
    const hallDir = path.join(process.cwd(), "public", "hall");
    const files = fs.readdirSync(hallDir);
    hallImages = files
      .filter((file) => /\.(png|jpe?g|webp|gif|svg)$/i.test(file))
      .map((file) => `/hall/${file}`);
  } catch (error) {
    console.error("Error reading hall images directory:", error);
    // Fallback if directory fails to read
    hallImages = ["/bk-hero.webp"];
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsClub",
    name: clubSite?.name || "Бадминтон Клуб Гълъбово",
    image: "https://bkgalabovo2025.vercel.app/bk-hero.webp",
    "@id": "https://bkgalabovo2025.vercel.app/club",
    url: "https://bkgalabovo2025.vercel.app/club",
    telephone: clubSite?.phone || "+359899829923",
    address: {
      "@type": "PostalAddress",
      streetAddress: clubSite?.address || "Спортна зала „Енергетик“",
      addressLocality: "Гълъбово",
      postalCode: "6280",
      addressCountry: "BG",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ClubClient
        schedule={schedule}
        hallImages={hallImages}
        clubSite={clubSite}
        reviewStats={reviewStats}
      />
    </>
  );
}
