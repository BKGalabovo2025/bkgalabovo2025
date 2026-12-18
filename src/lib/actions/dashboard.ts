"use server";
import "server-only";

import * as admin from "firebase-admin";
import { revalidateTag, unstable_cache } from "next/cache";

import {
  isClubMemberProfile,
  isGuestProfile,
  isRecoveryProfile,
} from "@/components/members/list/member-list-sections";
import { ensureAdminFromSession } from "@/lib/auth-utils";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { getAdminDb } from "@/lib/firebase-admin";
import { checkIsMemberOverdue } from "@/lib/membership-utils";
import { serverCache } from "@/lib/server-cache";
import { getRevenueTrendData } from "@/services/dashboard-service";
import { getAllMembersServer } from "@/services/member-service.server";
import { Member, Reminder, Sale, ScheduleEvent } from "@/types";

function sofiaWallToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number
): Date {
  const wallUtc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const getSofiaOffsetAt = (utcMs: number) => {
    const p = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Sofia",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date(utcMs));
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value || "0");
    const h = g("hour") === 24 ? 0 : g("hour");
    return (
      Date.UTC(
        g("year"),
        g("month") - 1,
        g("day"),
        h,
        g("minute"),
        g("second")
      ) - utcMs
    );
  };
  const off1 = getSofiaOffsetAt(wallUtc);
  const off2 = getSofiaOffsetAt(wallUtc - off1);
  return new Date(wallUtc - off2);
}

function getSofiaDayContext(now: Date) {
  const wallParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Sofia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const wp = (type: string) =>
    Number(wallParts.find((p) => p.type === type)?.value || "0");
  const year = wp("year");
  const month = wp("month");
  const day = wp("day");

  const startOfDay = sofiaWallToUtc(year, month, day, 0, 0, 0, 0);
  const endOfDay = sofiaWallToUtc(year, month, day, 23, 59, 59, 999);
  const todayKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const startOfMonth = sofiaWallToUtc(year, month, 1, 0, 0, 0, 0);
  const prevMonthYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const startOfPrevMonth = sofiaWallToUtc(
    prevMonthYear,
    prevMonth,
    1,
    0,
    0,
    0,
    0
  );

  return { startOfDay, endOfDay, todayKey, startOfMonth, startOfPrevMonth };
}

function snapToData<T>(doc: admin.firestore.QueryDocumentSnapshot): T {
  const data = doc.data();
  const convertTimestamps = (val: any): any => {
    if (!val) return val;
    if (typeof val.toDate === "function") {
      return val.toDate().toISOString();
    }
    if (Array.isArray(val)) {
      return val.map(convertTimestamps);
    }
    if (typeof val === "object") {
      const copy: any = {};
      for (const key of Object.keys(val)) {
        copy[key] = convertTimestamps(val[key]);
      }
      return copy;
    }
    return val;
  };
  return {
    id: doc.id,
    ...convertTimestamps(data),
  } as T;
}

function getOverdueReminders(
  allMembers: Member[],
  allSales: Sale[]
): Reminder[] {
  const today = new Date();
  const dueDate = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  const overdueMembers = allMembers.filter((member) => {
    if (member.status !== "active") return false;
    const familyMembers = member.familyId
      ? allMembers.filter(
          (m) => m.familyId === member.familyId && m.id !== member.id
        )
      : [];
    const memberSales = allSales.filter((s) => s.memberId === member.id);
    return checkIsMemberOverdue(member, familyMembers, memberSales).isOverdue;
  });

  return overdueMembers.map((member, index) => {
    const familyMembers = member.familyId
      ? allMembers.filter(
          (m) => m.familyId === member.familyId && m.id !== member.id
        )
      : [];
    const memberSales = allSales.filter((s) => s.memberId === member.id);
    const overdueCheck = checkIsMemberOverdue(
      member,
      familyMembers,
      memberSales
    );
    return {
      id: `overdue-${member.id}-${index}`,
      title: "Просрочено плащане",
      description: overdueCheck.reason
        ? `${member.firstName} ${member.lastName}: ${overdueCheck.reason}`
        : `Таксата за абонамента на ${member.firstName} ${member.lastName} не е платена.`,
      dueDate: dueDate.toISOString(),
      isCompleted: false,
      type: "payment",
      memberId: member.id,
      memberName: `${member.firstName} ${member.lastName}`,
      relatedId: member.id,
    };
  });
}

function getUnpaidTrainingReminders(
  recentTrainings: ScheduleEvent[],
  members: Array<{
    id: string;
    firstName?: string;
    lastName?: string;
    isCoach?: boolean;
  }> = []
): Reminder[] {
  const reminders: Reminder[] = [];
  const memberById = new Map(members.map((m) => [m.id, m]));

  for (const training of recentTrainings) {
    if (!training.attendees || training.attendees.length === 0) continue;

    for (const attendee of training.attendees) {
      // paymentStatus might be undefined in older records, so check explicitly if not "paid"
      if (attendee.attended && attendee.paymentStatus !== "paid") {
        const member = attendee.memberId
          ? memberById.get(attendee.memberId)
          : undefined;
        if (member?.isCoach) continue;

        const resolvedName =
          (attendee.name || "").trim() ||
          (member
            ? `${member.firstName || ""} ${member.lastName || ""}`.trim()
            : "");
        if (!resolvedName) continue;

        reminders.push({
          id: `unpaid-training-${training.id}-${attendee.memberId}`,
          title: "Неплатено посещение",
          description: `${resolvedName} присъства на тренировка на ${new Date(training.startDate).toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia" })}, но няма отчетено плащане.`,
          dueDate: new Date().toISOString(),
          isCompleted: false,
          type: "warning",
          memberId: attendee.memberId,
          memberName: resolvedName,
          relatedId: training.id,
          relatedLink: `/members/${attendee.memberId}`,
        });
      }
    }
  }

  return reminders;
}

export async function getDashboardDataServerAction(activeBranch: string) {
  try {
    const user = await ensureAdminFromSession();
    if (!user) return { success: false, error: "Unauthorized" };

    const adminDb = getAdminDb();
    const now = new Date();

    // Date ranges in Europe/Sofia timezone
    const { startOfDay, endOfDay, todayKey, startOfMonth, startOfPrevMonth } =
      getSofiaDayContext(now);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
    const sixMonthsAgo = new Date(now);
    sixMonthsAgo.setUTCMonth(sixMonthsAgo.getUTCMonth() - 6);

    const startStr = startOfDay.toISOString();
    const endStr = endOfDay.toISOString();
    const thirtyDaysAgoStr = thirtyDaysAgo.toISOString();
    const sixtyDaysAgoStr = sixtyDaysAgo.toISOString();

    // Cache key: per branch + per day (stats are stable within a day)
    const cacheKey = `dashboard:${activeBranch}:${todayKey}`;
    const TTL_MS = 15 * 60 * 1000; // 15 minutes — reduces repeat reads and saves Firebase Quota

    // Празни данни по подразбиране — връщат се при quota exhaustion
    const EMPTY_DASHBOARD = {
      success: true,
      data: {
        stats: {
          totalMembers: 0,
          activeMembersCount: 0,
          totalRevenue: {},
          unpaidSales: 0,
          revenueLast30Days: 0,
          revenueCurrentMonth: 0,
          revenueChange: 0,
          newMembersCount: 0,
          newMembersLast30Days: 0,
          newMembersChange: 0,
          salesLast30Days: 0,
          salesChange: 0,
          lowStockCount: 0,
          lowStockProducts: [],
          trainingsToday: 0,
          totalGuests: 0,
          totalFamilies: 0,
          totalClubMembers: 0,
          totalRecovery: 0,
          inactiveMembersCount: 0,
          revenueTrainings: 0,
          revenueServices: 0,
          revenueCourts: 0,
          revenueRecovery: 0,
          revenueShop: 0,
          revenueCamps: 0,
          todayTrainingsCount: 0,
          todayCompetitionsCount: 0,
          todayCampsCount: 0,
          todayOtherEventsCount: 0,
          todayEventsCount: 0,
          todayRecoveryCount: 0,
          todayCourtCount: 0,
          todayEventsList: [],
        },
        revenueChartData: [],
        reminders: [],
        recentSales: [],
        todayTrainings: [],
      },
      quotaExhausted: true,
    };

    return await serverCache.get(
      cacheKey,

      async () => {
        const fetchDashboardRaw = async () => {
          // Base collection references (strictly tenant-isolated)
          const isRecoveryBranch = activeBranch === "recoveryzone";

          const col = (name: string): admin.firestore.Query => {
            const ref = adminDb.collection(name);
            if (name === "members") {
              return isRecoveryBranch
                ? ref.where("isRecoveryMember", "==", true)
                : ref.where("isClubMember", "==", true);
            }
            if (name === "families") {
              return ref.where(
                "siteId",
                "==",
                isRecoveryBranch ? "recoveryzone" : "bkgalabovo"
              );
            }
            return ref.where(
              "siteId",
              "==",
              isRecoveryBranch ? "recoveryzone" : "bkgalabovo"
            );
          };

          const belongsToActiveBranch = (doc: unknown): boolean => {
            if (!doc || typeof doc !== "object") return false;
            const rawSiteId = (doc as { siteId?: unknown }).siteId;
            const docSiteId =
              typeof rawSiteId === "string" && rawSiteId.trim() !== ""
                ? rawSiteId
                : "bkgalabovo";
            return isRecoveryBranch
              ? docSiteId === "recoveryzone"
              : docSiteId !== "recoveryzone";
          };

          // в”Ђв”Ђ AGGREGATION QUERIES (count only вЂ” each costs 1 read) в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
          const [allMembers, unpaidSalesCount, totalFamilies] =
            await Promise.all([
              getAllMembersServer(
                isRecoveryBranch ? "recoveryzone" : undefined
              ),
              // Count unpaid sales consistently with isPaid === false
              col("sales").where("isPaid", "==", false).count().get(),
              isRecoveryBranch
                ? adminDb
                    .collection("families")
                    .where("siteId", "==", "recoveryzone")
                    .count()
                    .get()
                    .then((s) => s.data().count)
                : adminDb
                    .collection("families")
                    .get()
                    .then(
                      (snap) =>
                        snap.docs.filter(
                          (d) => d.data()?.siteId !== "recoveryzone"
                        ).length
                    ),
            ]);

          // в”Ђв”Ђ DOCUMENT QUERIES (only what must be displayed) в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
          const adminStartOfDay =
            admin.firestore.Timestamp.fromDate(startOfDay);
          const adminEndOfDay = admin.firestore.Timestamp.fromDate(endOfDay);

          const [
            recentSalesSnap,
            salesFor6MonthsSnap,
            activeMembersSnap,
            activeSubsSnap,
            eventsSnap,
            productsSnap,
            reservationsSnap,
            recentTrainingsSnap,
          ] = await Promise.all([
            // Last 5 sales for the "Recent Sales" widget
            col("sales").orderBy("saleDate", "desc").limit(5).get(),

            // All completed sales in the last 6 months (uses composite index status + saleDate)
            col("sales")
              .where("status", "==", "completed")
              .where("saleDate", ">=", sixMonthsAgo.toISOString())
              .orderBy("saleDate", "asc")
              .get(),

            // Active members (needed for overdue reminder generation)
            col("members").where("status", "==", "active").limit(150).get(),

            // Unpaid sales (needed for overdue check)
            col("sales").where("isPaid", "==", false).limit(100).get(),

            // Today's events for display
            col("events")
              .where("startDate", ">=", startStr)
              .where("startDate", "<=", endStr)
              .limit(30)
              .get(),

            // Products (small collection, needed for low-stock list)
            col("products").limit(200).get(),

            // Today's reservations (both court and recovery)
            col("reservations")
              .where("startTime", ">=", adminStartOfDay)
              .where("startTime", "<=", adminEndOfDay)
              .limit(100)
              .get(),

            // Recent trainings for unpaid attendance tracking (last 60 days up to today)
            col("events")
              .where("startDate", ">=", sixtyDaysAgoStr)
              .where("startDate", "<=", endStr)
              .where("type", "==", "training")
              .limit(150)
              .get(),
          ]);

          // Map documents & enforce strict branch isolation
          const recentSales = recentSalesSnap.docs
            .map((d) => snapToData<Sale>(d))
            .filter((s) => belongsToActiveBranch(s));
          const salesFor6Months = salesFor6MonthsSnap.docs
            .map((d) => snapToData<Sale>(d))
            .filter((s): s is Sale => s !== null && belongsToActiveBranch(s))
            .filter((s) => new Date(s.saleDate) >= sixMonthsAgo)
            .sort(
              (a, b) =>
                new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
            );
          const activeMembers = activeMembersSnap.docs
            .map((d) => snapToData<Member>(d))
            .filter((m) =>
              isRecoveryBranch
                ? Boolean(m.isRecoveryMember)
                : (m.siteId || "bkgalabovo") !== "recoveryzone" ||
                  Boolean(m.isClubMember)
            );
          const unpaidSales = activeSubsSnap.docs
            .map((d) => snapToData<Sale>(d))
            .filter((s) => belongsToActiveBranch(s));
          const events = eventsSnap.docs
            .map((d) => snapToData<ScheduleEvent>(d))
            .filter((e) => belongsToActiveBranch(e) && !e.isCancelled);
          const reservations = reservationsSnap.docs
            .map((d) => snapToData<any>(d))
            .filter((r) => belongsToActiveBranch(r));
          const recentTrainings = recentTrainingsSnap.docs
            .map((d) => snapToData<ScheduleEvent>(d))
            .filter((e) => belongsToActiveBranch(e) && !e.isCancelled);

          // Sort events by start date
          const sortedEvents = [...events].sort(
            (a, b) =>
              new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
          );

          const todayTrainingsCount = events.filter(
            (e) => e.type === "training"
          ).length;
          const todayCompetitionsCount = events.filter(
            (e) => e.type === "competition"
          ).length;
          const todayCampsCount = events.filter(
            (e) => e.type === "camp"
          ).length;
          const todayOtherEventsCount = events.filter(
            (e) =>
              e.type !== "training" &&
              e.type !== "competition" &&
              e.type !== "camp"
          ).length;
          const todayEventsCount = events.length;

          const todayRecoveryCount = reservations.filter(
            (r) => !r.courtId
          ).length;
          const todayCourtCount = reservations.filter((r) => r.courtId).length;

          const allProducts = productsSnap.docs
            .map((d) => snapToData<any>(d))
            .filter((p) => belongsToActiveBranch(p));

          // Low-stock products (client-side filter вЂ” products collection is small)
          const lowStockProducts = allProducts.filter((p) => {
            const threshold =
              typeof p.restockThreshold === "number" ? p.restockThreshold : 5;
            return p.stock <= threshold;
          });

          // Revenue calculations for current calendar month (excluding camp fees, which belong to camps module)
          const calcRevenue = (list: Sale[]) =>
            list
              .filter((s) => s.isPaid === true && s.type !== "camp_fee")
              .reduce((sum, s) => sum + (s.totalAmount || 0), 0);

          const salesCurrentMonth = salesFor6Months.filter(
            (s) => new Date(s.saleDate) >= startOfMonth && s.type !== "camp_fee"
          );
          const salesPrevMonth = salesFor6Months.filter(
            (s) =>
              new Date(s.saleDate) >= startOfPrevMonth &&
              new Date(s.saleDate) < startOfMonth &&
              s.type !== "camp_fee"
          );

          const revenueCurrentMonth = calcRevenue(salesCurrentMonth);
          const revenuePrevMonth = calcRevenue(salesPrevMonth);
          const revenueChange =
            revenuePrevMonth > 0
              ? ((revenueCurrentMonth - revenuePrevMonth) / revenuePrevMonth) *
                100
              : revenueCurrentMonth > 0
                ? 100
                : 0;

          const revenueTrainings = salesCurrentMonth
            .filter((s) => s.isPaid === true && s.type === "training_service")
            .reduce((sum, s) => sum + (s.totalAmount || 0), 0);

          const revenueCourts = salesCurrentMonth
            .filter(
              (s) =>
                s.isPaid === true &&
                s.type === "general_service" &&
                s.items?.some((i) => i.productId?.startsWith("court_rental_"))
            )
            .reduce((sum, s) => sum + (s.totalAmount || 0), 0);

          const revenueRecovery = salesCurrentMonth
            .filter(
              (s) =>
                s.isPaid === true &&
                (s.type === "recovery_service" ||
                  (s.type === "general_service" &&
                    s.items?.some((i) =>
                      i.productId?.startsWith("recovery_session_")
                    )))
            )
            .reduce((sum, s) => sum + (s.totalAmount || 0), 0);

          const revenueServices = salesCurrentMonth
            .filter(
              (s) =>
                s.isPaid === true &&
                s.type === "general_service" &&
                !s.items?.some(
                  (i) =>
                    i.productId?.startsWith("court_rental_") ||
                    i.productId?.startsWith("recovery_session_")
                )
            )
            .reduce((sum, s) => sum + (s.totalAmount || 0), 0);

          const revenueShop = salesCurrentMonth
            .filter(
              (s) => s.isPaid === true && (s.type === "inventory" || !s.type)
            )
            .reduce((sum, s) => sum + (s.totalAmount || 0), 0);

          const revenueCamps = salesFor6Months
            .filter(
              (s) =>
                s.isPaid === true &&
                s.type === "camp_fee" &&
                new Date(s.saleDate) >= startOfMonth
            )
            .reduce((sum, s) => sum + (s.totalAmount || 0), 0);

          const totalRevenue = salesFor6Months
            .filter((s) => s.isPaid === true && s.type !== "camp_fee")
            .reduce(
              (acc, s) => {
                const cur = s.currency || "EUR";
                acc[cur] = (acc[cur] || 0) + (s.totalAmount || 0);
                return acc;
              },
              {} as Record<string, number>
            );

          const salesCountCurrentMonth = salesCurrentMonth.length;
          const salesCountPrevMonth = salesPrevMonth.length;
          const salesChange =
            salesCountPrevMonth > 0
              ? ((salesCountCurrentMonth - salesCountPrevMonth) /
                  salesCountPrevMonth) *
                100
              : salesCountCurrentMonth > 0
                ? 100
                : 0;

          const tMem = allMembers.length;
          const aMem = allMembers.filter((m) => m.status === "active").length;
          const newMemThis = allMembers.filter(
            (m) =>
              typeof m.registrationDate === "string" &&
              m.registrationDate >= thirtyDaysAgoStr
          ).length;
          const newMemPrev = allMembers.filter(
            (m) =>
              typeof m.registrationDate === "string" &&
              m.registrationDate >= sixtyDaysAgoStr &&
              m.registrationDate < thirtyDaysAgoStr
          ).length;
          const newMembersChange =
            newMemPrev > 0
              ? ((newMemThis - newMemPrev) / newMemPrev) * 100
              : newMemThis > 0
                ? 100
                : 0;

          const totalGuests = allMembers.filter(isGuestProfile).length;
          const totalRecovery = allMembers.filter(isRecoveryProfile).length;
          const totalClubMembers =
            allMembers.filter(isClubMemberProfile).length;

          const salesLast30DaysList = salesFor6Months.filter(
            (s) =>
              new Date(s.saleDate) >= thirtyDaysAgo && s.type !== "camp_fee"
          );
          const revenueLast30Days = calcRevenue(salesLast30DaysList);

          const stats = {
            totalMembers: tMem,
            activeMembersCount: aMem,
            totalRevenue,
            unpaidSales: unpaidSalesCount.data().count,
            revenueLast30Days,
            revenueCurrentMonth,
            revenueChange,
            newMembersCount: newMemThis,
            newMembersLast30Days: newMemThis,
            newMembersChange,
            salesLast30Days: salesLast30DaysList.length,
            salesChange,
            lowStockCount: lowStockProducts.length,
            lowStockProducts: lowStockProducts.map((p) => ({
              id: p.id,
              name: p.name || "",
              stock: p.stock || 0,
              restockThreshold: p.restockThreshold || 0,
            })),
            trainingsToday: todayTrainingsCount,
            totalGuests,
            totalFamilies,
            totalClubMembers,
            totalRecovery,
            inactiveMembersCount: tMem - aMem,
            revenueTrainings,
            revenueServices,
            revenueCourts,
            revenueRecovery,
            revenueShop,
            revenueCamps,
            todayTrainingsCount,
            todayCompetitionsCount,
            todayCampsCount,
            todayOtherEventsCount,
            todayEventsCount,
            todayRecoveryCount,
            todayCourtCount,
            todayEventsList: sortedEvents.map((e) => ({
              id: e.id,
              title: e.title,
              startDate: e.startDate,
              type: e.type,
              attendeesCount: e.attendees?.length || 0,
            })),
          };

          const revenueChartData = getRevenueTrendData(salesFor6Months);
          const reminders =
            activeBranch === "recoveryzone"
              ? []
              : [
                  ...getOverdueReminders(activeMembers, unpaidSales),
                  ...getUnpaidTrainingReminders(recentTrainings, activeMembers),
                ];

          return {
            success: true,
            data: {
              stats,
              revenueChartData,
              reminders,
              recentSales,
              todayTrainings: events.filter((e) => e.type === "training"),
            },
          };
        };

        const fetchDashboardCached = unstable_cache(
          fetchDashboardRaw,
          ["dashboard-data", activeBranch, todayKey],
          { revalidate: 900, tags: ["dashboard-data"] }
        );

        // ВЪТРЕШЕН try/catch — никога не хвърляме нагоре от fetchFn (и не кешираме грешки при quota exhaustion)
        try {
          try {
            return await fetchDashboardCached();
          } catch (cacheErr) {
            if (String(cacheErr).includes("incrementalCache")) {
              return await fetchDashboardRaw();
            }
            throw cacheErr;
          }
        } catch (fetchErr: unknown) {
          // Хващаме quota и всякакви Firestore грешки — НИКОГА не хвърляме нагоре
          const errMsg =
            fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
          const isQuota =
            errMsg.includes("RESOURCE_EXHAUSTED") ||
            errMsg.includes("Quota exceeded");
          if (isQuota) {
            console.warn(
              "[Dashboard] Firestore quota exhausted — returning empty dashboard:",
              errMsg
            );
          } else {
            console.error(
              "[Dashboard] Firestore fetch error — returning empty dashboard:",
              fetchErr
            );
          }
          return EMPTY_DASHBOARD;
        }
      },
      TTL_MS
    );
  } catch (error: unknown) {
    console.error("Error fetching dashboard data on server:", error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Неуспешно извличане на данни",
    };
  }
}

export async function invalidateDashboardCacheAction() {
  try {
    await ensureAdminFromSession();
    serverCache.invalidatePattern("dashboard:");
    try {
      revalidateTag("dashboard-data", "max");
    } catch {
      // Ignore outside Next.js cache context (e.g. unit tests)
    }
    return { success: true };
  } catch (error: unknown) {
    console.error("Error invalidating dashboard cache:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
