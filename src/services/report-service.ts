import { getSiteConfig } from "@/config/sites";
import { Member } from "@/types";

import { getAllMembers } from "./member-service";
import { doesSaleCoverMonth, getSales } from "./sales-service";
import { getEventsForPeriod } from "./schedule-service";

export interface AttendanceReportItem {
  member: Member;
  attendanceCount: number;
}

export interface LiabilityReportDetail {
  member: Member;
  unpaidMonths: number[];
  paidMonthsCount: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number | null;
}

/**
 * Генерира подробен отчет за задълженията за конкретен месец или цялата година.
 * @param year Годината на проверката.
 * @param month Месец (1-12) или "all" за цялата година (до текущия месец за текущата година).
 */
export const generateDetailedLiabilityReport = async (
  year: number,
  month: number | "all"
): Promise<LiabilityReportDetail[]> => {
  const [allMembers, allSales] = await Promise.all([
    getAllMembers(),
    getSales(),
  ]);

  const now = new Date();
  const maxMonth =
    month === "all"
      ? year === now.getFullYear()
        ? Math.max(1, now.getMonth() + 1)
        : 12
      : month;
  const targetMonths =
    month === "all"
      ? Array.from({ length: maxMonth }, (_, i) => i + 1)
      : [month];

  const paidMonthsByMember = new Map<string, Set<number>>();
  const lastPaymentByMember = new Map<
    string,
    { date: string; amount: number; ts: number }
  >();

  const recordMemberPayment = (
    memberId: string,
    saleDate: string,
    amount: number,
    monthsCovered: number[]
  ) => {
    if (!paidMonthsByMember.has(memberId)) {
      paidMonthsByMember.set(memberId, new Set<number>());
    }
    const set = paidMonthsByMember.get(memberId)!;
    for (const m of monthsCovered) set.add(m);

    const ts = new Date(saleDate).getTime();
    if (!Number.isNaN(ts)) {
      const existing = lastPaymentByMember.get(memberId);
      if (!existing || ts > existing.ts) {
        lastPaymentByMember.set(memberId, { date: saleDate, amount, ts });
      }
    }
  };

  for (const sale of allSales) {
    const memberIds = new Set<string>();
    if (sale.memberId) memberIds.add(sale.memberId);
    const attendanceIds = (sale as { memberIdsForAttendance?: string[] })
      .memberIdsForAttendance;
    if (Array.isArray(attendanceIds)) {
      for (const id of attendanceIds) {
        if (id) memberIds.add(id);
      }
    }
    if (memberIds.size === 0) continue;

    const coveredMonths = targetMonths.filter((m) =>
      doesSaleCoverMonth(sale, year, m)
    );
    const rawDate =
      (sale as { saleDate?: string }).saleDate || sale.createdAt || "";
    const amount = Number(sale.totalAmount || 0);

    for (const mid of memberIds) {
      recordMemberPayment(mid, rawDate, amount, coveredMonths);
    }
  }

  const results: LiabilityReportDetail[] = [];
  for (const member of allMembers) {
    if (member.status !== "active" || member.isGuest) continue;
    const paidSet = paidMonthsByMember.get(member.id) || new Set<number>();
    const unpaidMonths = targetMonths.filter((m) => !paidSet.has(m));
    if (unpaidMonths.length === 0) continue;

    const lastPay = lastPaymentByMember.get(member.id);
    results.push({
      member,
      unpaidMonths,
      paidMonthsCount: targetMonths.length - unpaidMonths.length,
      lastPaymentDate: lastPay?.date || null,
      lastPaymentAmount: lastPay?.amount ?? null,
    });
  }

  return results.sort((a, b) => {
    if (b.unpaidMonths.length !== a.unpaidMonths.length) {
      return b.unpaidMonths.length - a.unpaidMonths.length;
    }
    const nameA = `${a.member.firstName} ${a.member.lastName}`;
    const nameB = `${b.member.firstName} ${b.member.lastName}`;
    return nameA.localeCompare(nameB, "bg");
  });
};

/**
 * Генерира отчет за задълженията за даден месец и година с 2 паралелни четения (без N+1).
 * @param year Годината на проверката.
 * @param month Месецът на проверката (1-12).
 * @returns Масив от членове, които не са платили.
 */
export const generateLiabilityReport = async (
  year: number,
  month: number
): Promise<Member[]> => {
  const [allMembers, allSales] = await Promise.all([
    getAllMembers(),
    getSales(),
  ]);

  const paidMemberIds = new Set<string>();
  for (const sale of allSales) {
    if (!doesSaleCoverMonth(sale, year, month)) continue;
    if (sale.memberId) {
      paidMemberIds.add(sale.memberId);
    }
    const attendanceIds = (sale as { memberIdsForAttendance?: string[] })
      .memberIdsForAttendance;
    if (Array.isArray(attendanceIds)) {
      for (const id of attendanceIds) {
        if (id) paidMemberIds.add(id);
      }
    }
  }

  return allMembers.filter(
    (member) =>
      member.status === "active" &&
      !member.isGuest &&
      !paidMemberIds.has(member.id)
  );
};

/**
 * Генерира отчет за присъствията за даден период.
 * @param startDate Начална дата.
 * @param endDate Крайна дата.
 * @returns Масив от обекти, съдържащи информация за члена и броя на посещенията му.
 */
export const generateAttendanceReport = async (
  startDate: Date,
  endDate: Date
): Promise<AttendanceReportItem[]> => {
  const [allMembers, allEvents] = await Promise.all([
    getAllMembers(),
    getEventsForPeriod(startDate, endDate),
  ]);

  const memberMap = new Map(allMembers.map((m) => [m.id, m]));
  const attendanceByMember: { [memberId: string]: number } = {};

  for (const event of allEvents) {
    if ((event as { isCancelled?: boolean }).isCancelled) continue;
    for (const attendee of event.attendees) {
      if (attendee.attended) {
        if (!attendanceByMember[attendee.memberId]) {
          attendanceByMember[attendee.memberId] = 0;
        }
        attendanceByMember[attendee.memberId]++;
      }
    }
  }

  const report: AttendanceReportItem[] = Object.keys(attendanceByMember)
    .map((memberId): AttendanceReportItem | null => {
      const member = memberMap.get(memberId);
      if (!member) {
        // This case should ideally not happen if data is consistent
        return {
          member: {
            id: memberId,
            siteId: getSiteConfig().id || "bkgalabovo",
            firstName: "Неизвестен",
            lastName: "Член",
            name: "Неизвестен Член", // Добавено
            email: "",
            phone: "",
            instagram: "",
            dateOfBirth: "",
            subscriptionStatus: "inactive",
            status: "inactive", // Добавено
            registrationDate: new Date().toISOString(), // Добавено
            notes: "",
            role: "member",
            isGuest: false,
            memberType: "regular",
          } as unknown as Member, // Указваме типа изрично
          attendanceCount: attendanceByMember[memberId],
        };
      }
      return {
        member,
        attendanceCount: attendanceByMember[memberId],
      };
    })
    .filter((item): item is AttendanceReportItem => item !== null);

  return report.sort((a, b) => b.attendanceCount - a.attendanceCount);
};
