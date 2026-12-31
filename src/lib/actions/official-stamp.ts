"use server";
import "server-only";

import { ensureAdmin } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import type { ActionResult } from "@/types/document-template.types";

export interface ClubOfficialAssets {
  stampDataUrl: string | null;
  boardSignatures: Record<string, string>;
  updatedAt: string | null;
}

/**
 * Fetches protected official club assets (black circular stamp and Management Board signatures).
 * Accessible strictly to authenticated administrators — never stored in public/.
 */
export async function getClubOfficialAssetsAction(): Promise<
  ActionResult<ClubOfficialAssets>
> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();

    const [stampSnap, boardSnap] = await Promise.all([
      adminDb.collection("club_settings").doc("official_stamp").get(),
      adminDb.collection("club_settings").doc("board_signatures").get(),
    ]);

    const stampData = stampSnap.exists ? stampSnap.data() || {} : {};
    const boardData = boardSnap.exists ? boardSnap.data() || {} : {};

    const rawBoard = (boardData.signatures || {}) as Record<string, unknown>;
    const boardSignatures: Record<string, string> = {};
    for (const [key, val] of Object.entries(rawBoard)) {
      if (typeof val === "string" && val.startsWith("data:image/")) {
        boardSignatures[key] = val;
      }
    }

    const stampDataUrl =
      typeof stampData.stampDataUrl === "string" &&
      stampData.stampDataUrl.startsWith("data:image/")
        ? stampData.stampDataUrl
        : null;

    return {
      success: true,
      data: {
        stampDataUrl,
        boardSignatures,
        updatedAt:
          (stampData.updatedAt as string) ||
          (boardData.updatedAt as string) ||
          null,
      },
    };
  } catch (error) {
    console.error("Error fetching club official assets:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на печата и подписите на УС.",
    };
  }
}
