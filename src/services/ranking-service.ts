/**
 * @deprecated Client-side ranking service kept for integration tests.
 * Production flows should use `ranking-service.server.ts` / `rankings.ts`.
 */
import { getDocs, limit, query, where } from "firebase/firestore";

import {
  getTournamentEntriesQuery,
  getTournamentMatchesQuery,
  getTournamentsQuery,
} from "@/lib/firebase-collections";
import { computeRankingsCore } from "@/lib/ranking-utils";
import {
  mapDocToEntry,
  mapDocToMatch,
  mapDocToTournament,
} from "@/lib/tournament-mapper";
import { RankingEntry } from "@/types/ranking.types";

// ─────────────────────────────────────────────────────────────────
// Основна функция за ранглиста
// ─────────────────────────────────────────────────────────────────
export async function computeGlobalRankings(dateFilter?: {
  start: Date;
  end: Date;
}): Promise<RankingEntry[]> {
  // 1. Всички завършени турнири, влизащи в ранглистата
  const q = query(
    getTournamentsQuery(),
    where("countsForRanking", "==", true),
    where("status", "==", "completed"),
    limit(500)
  );

  const tourSnap = await getDocs(q);
  let tournaments = tourSnap.docs.map(mapDocToTournament);

  // Филтриране по дата, ако е зададено
  if (dateFilter) {
    tournaments = tournaments.filter((t) => {
      const tDate = new Date(t.startDate);
      return tDate >= dateFilter.start && tDate <= dateFilter.end;
    });
  }

  if (tournaments.length === 0) return [];

  const fetchTournamentData = async (tournamentId: string) => {
    const [entriesSnap, matchesSnap] = await Promise.all([
      getDocs(
        query(
          getTournamentEntriesQuery(),
          where("tournamentId", "==", tournamentId)
        )
      ),
      getDocs(
        query(
          getTournamentMatchesQuery(),
          where("tournamentId", "==", tournamentId)
        )
      ),
    ]);
    const entries = entriesSnap.docs.map(mapDocToEntry);
    const matches = matchesSnap.docs.map(mapDocToMatch);

    return { entries, matches };
  };

  return computeRankingsCore(tournaments, fetchTournamentData);
}

// ─────────────────────────────────────────────────────────────────
// Синхронизация на класационни точки към Member документите
// Извиква се след всяко изчисление на ранглистата.
// ─────────────────────────────────────────────────────────────────
export async function syncRankingsToMembers(): Promise<void> {
  try {
    const rankings = await computeGlobalRankings();
    if (rankings.length === 0) return;

    // Dynamic import to avoid potential circular deps with member-service
    const { updateMember } = await import("./member-service");

    await Promise.allSettled(
      rankings.map((entry) =>
        updateMember(entry.memberId, {
          rankingPoints: entry.totalPoints,
          rankingPosition: entry.position,
        })
      )
    );

    console.log(
      `syncRankingsToMembers: Synced ${rankings.length} members' ranking points.`
    );
  } catch (err) {
    console.error("syncRankingsToMembers failed:", err);
  }
}
