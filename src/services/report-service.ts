import { getSiteConfig } from "@/config/sites";
import { Member } from "@/types";

import { getAllMembers } from "./member-service";
import { doesSaleCoverMonth, getSales } from "./sales-service";
import { getEventsForPeriod } from "./schedule-service";

export interface AttendanceReportItem {
  member: Member;
  attendanceCount: number;
}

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
