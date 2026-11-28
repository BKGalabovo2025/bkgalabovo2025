import { notFound } from "next/navigation";

import EditRecoverySessionClient from "@/app/(protected)/finances/recovery/[id]/edit-client";
import { getAdminDb } from "@/lib/firebase-admin";
import { getSiteByIdAdmin } from "@/services/admin/site-service.admin";
import { ClubService } from "@/types";

export const dynamic = "force-dynamic";

async function getRecoverySession(id: string): Promise<ClubService> {
  // ... existing code ...
  const adminDb = getAdminDb();
  const doc = await adminDb.collection("sessions").doc(id).get();

  if (!doc.exists) {
    notFound();
  }

  const data = doc.data()!;
  const parseZones = (z: unknown) => {
    if (Array.isArray(z)) return z;
    if (typeof z === "string") return z.split(",").filter(Boolean);
    return [];
  };
  return {
    id: doc.id,
    siteId: "recoveryzone",
    name: data.name || "",
    description: data.description || "",
    price: data.price || 0,
    currency: "EUR",
    durationMinutes: data.durationMinutes ?? data.duration ?? 60,
    category: data.category || "Други",
    zones: parseZones(data.zones),
    athleteCount: data.athleteCount || 1,
    numberOfDays: data.numberOfDays || 1,
    proceduresPerDay: data.proceduresPerDay || 1,
    sessionType: data.sessionType || "Възстановяване",
    requiredResources: data.requiredResources || {
      attachments: { arms: 0, legs: 0, hips: 0 },
      compressors: 0,
    },
    requiresBooking: true,
    createdAt: data.createdAt?.toDate
      ? data.createdAt.toDate().toISOString()
      : data.createdAt || "",
    updatedAt: data.updatedAt?.toDate
      ? data.updatedAt.toDate().toISOString()
      : data.updatedAt || "",
    imageUrl: data.imageUrl || null,
    imageDisplayMode: data.imageDisplayMode || "collage",
  } as unknown as ClubService;
}

export default async function EditRecoverySessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [data, site] = await Promise.all([
    getRecoverySession(id),
    getSiteByIdAdmin("recoveryzone"),
  ]);

  const siteInventory = site?.inventory
    ? {
        compressors: site.inventory.compressors || 0,
        attachments: {
          arms: site.inventory.attachments?.arms || 0,
          legs: site.inventory.attachments?.legs || 0,
          hips: site.inventory.attachments?.hips || 0,
        },
      }
    : undefined;

  return (
    <EditRecoverySessionClient
      initialData={data}
      siteInventory={siteInventory}
    />
  );
}
