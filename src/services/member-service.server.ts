import "server-only";

import { cache } from "react";

import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";
import { serverCache } from "@/lib/server-cache";
import { Member } from "@/types/member.types";

const MEMBERS_COLLECTION = "members";

/**
 * Fetches all members on the server with:
 * 1. React cache() for request-level deduplication (layout + page share 1 call per request)
 * 2. serverCache for cross-request caching (3 minutes TTL)
 */
export const getAllMembersServer = cache(async function getAllMembersServer(
  siteId?: string
): Promise<Member[]> {
  const cacheKey = `members:all:${siteId || "all"}`;
  const TTL_MS = 3 * 60 * 1000; // 3 minutes cache to eliminate redundant full-table reads

  return await serverCache.get(
    cacheKey,
    async () => {
      try {
        const db = getAdminDb();
        let query: FirebaseFirestore.Query = db.collection(MEMBERS_COLLECTION);

        if (siteId === "recoveryzone") {
          query = query.where("isRecoveryMember", "==", true);
        } else if (siteId && siteId !== "bkgalabovo") {
          query = query.where("siteId", "==", siteId);
        }

        const boundedQuery =
          typeof (query as { limit?: unknown }).limit === "function"
            ? query.limit(2000)
            : query;
        const snapshot = await boundedQuery.get();

        let members = snapshot.docs.map((doc) => {
          const data = doc.data();
          return serializeFirestoreData({
            ...data,
            id: doc.id,
          }) as Member;
        });

        if (siteId === "bkgalabovo") {
          members = members.filter(
            (m) =>
              (m.siteId || "bkgalabovo") !== "recoveryzone" ||
              Boolean(m.isClubMember)
          );
        }

        return members.sort((a, b) =>
          (a.lastName || "").localeCompare(b.lastName || "", "bg")
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        const isQuota =
          msg.includes("RESOURCE_EXHAUSTED") || msg.includes("Quota exceeded");
        if (isQuota) {
          // Quota изчерпана — връщаме [] мълчаливо (MembersPage показва fallback UI)
          console.warn(
            "[member-service] Firestore quota exhausted — returning empty members list"
          );
          return [];
        }
        console.error("Error fetching members on server:", error);
        throw error;
      }
    },
    TTL_MS
  );
});
