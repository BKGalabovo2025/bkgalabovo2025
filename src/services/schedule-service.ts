import {
  DocumentData,
  DocumentSnapshot,
  getDocs,
  limit,
  query,
  QueryDocumentSnapshot,
  where,
} from "firebase/firestore";

import { toISOStringOrUndefined } from "@/lib/date-utils";
import { getEventsQuery } from "@/lib/firebase-collections";
import { Attendee, ScheduleEvent, ScheduleEventType } from "@/types";

type ScheduleEventDocLike =
  | DocumentSnapshot
  | QueryDocumentSnapshot
  | {
      id: string;
      exists?: boolean | (() => boolean);
      data: () => DocumentData | undefined;
    };

export const docToScheduleEvent = (
  doc: ScheduleEventDocLike
): ScheduleEvent | null => {
  const exists =
    typeof doc.exists === "function" ? doc.exists() : doc.exists !== false;
  if (!doc.id || !exists) return null;
  const data = doc.data() || {};

  const attendees = (Array.isArray(data.attendees) ? data.attendees : [])
    .map((item: Omit<Attendee, "id">): Attendee | null => {
      if (!item || typeof item !== "object") return null;
      return {
        memberId: typeof item.memberId === "string" ? item.memberId : "",
        name: typeof item.name === "string" ? item.name : "Anonymous",
        attended: typeof item.attended === "boolean" ? item.attended : false,
        paymentStatus: item.paymentStatus,
        paymentType: item.paymentType,
        paymentDate: item.paymentDate,
        saleId: item.saleId,
        // Camp-specific fields
        campDepositPaid: item.campDepositPaid,
        campDepositSaleId: item.campDepositSaleId,
        campRemainderPaid: item.campRemainderPaid,
        campRemainderSaleId: item.campRemainderSaleId,
        campInsurancePaid: item.campInsurancePaid,
        campInsuranceSaleId: item.campInsuranceSaleId,
        campPriceOverride: item.campPriceOverride,
        campMedicalProvided: item.campMedicalProvided,
        campRoom: item.campRoom,
        isGuest: item.isGuest,
        guestName: item.guestName,
        isCampLeader: item.isCampLeader,
      };
    })
    .filter(Boolean) as Attendee[];

  return {
    id: doc.id,
    title: typeof data.title === "string" ? data.title : "Untitled Event",
    description: typeof data.description === "string" ? data.description : "",
    tournamentUrl:
      typeof data.tournamentUrl === "string" ? data.tournamentUrl : null,
    tournamentId:
      typeof data.tournamentId === "string" ? data.tournamentId : null,
    startDate:
      toISOStringOrUndefined(data.startDate) || new Date().toISOString(),
    endDate: toISOStringOrUndefined(data.endDate) || new Date().toISOString(),
    type: (["training", "competition", "camp", "event", "other"].includes(
      data.type
    )
      ? data.type
      : data.title === "Тренировка" || data.title === "РўСЂРµРЅРёСЂРѕРІРєР°"
        ? "training"
        : "other") as ScheduleEventType,
    location:
      typeof data.location === "string" ? data.location : "Unknown Location",
    attendees: attendees,
    attendeeMemberIds: Array.isArray(data.attendeeMemberIds)
      ? data.attendeeMemberIds
      : [],
    isCancelled: !!data.isCancelled,
    clubNotParticipating: !!data.clubNotParticipating,
    totalCampPrice: data.totalCampPrice,
    campInsurancePrice: data.campInsurancePrice,
    campSessions: Array.isArray(data.campSessions) ? data.campSessions : [],
    attachmentUrl:
      typeof data.attachmentUrl === "string" ? data.attachmentUrl : null,
    attachmentName:
      typeof data.attachmentName === "string" ? data.attachmentName : null,
    attachmentType:
      typeof data.attachmentType === "string"
        ? (data.attachmentType as "pdf" | "word" | "excel" | "other")
        : null,
    standingsAttachments: Array.isArray(data.standingsAttachments)
      ? data.standingsAttachments
      : [],
  };
};

import { format } from "date-fns";
import { doc, updateDoc } from "firebase/firestore";

import { getDb } from "@/lib/firebase";

export const updateCampSessions = async (
  id: string,
  sessions: import("@/types").CampSession[]
): Promise<void> => {
  const db = getDb();
  if (!db) throw new Error("Database not initialized");
  const eventRef = doc(db, "events", id);
  // Normalize date to yyyy-MM-dd and strip undefined values via JSON serialization
  const sanitized = JSON.parse(
    JSON.stringify(
      sessions.map((s) => ({
        ...s,
        date: s.date ? format(new Date(s.date), "yyyy-MM-dd") : "",
      }))
    )
  );
  await updateDoc(eventRef, { campSessions: sanitized });
};

/**
 * Извлича всички събития за даден период.
 * @param startDate Начална дата.
 * @param endDate Крайна дата.
 * @returns Масив от събития.
 */
export const getEventsForPeriod = async (
  startDate: Date,
  endDate: Date
): Promise<ScheduleEvent[]> => {
  if (process.env.NODE_ENV === "development") {
    console.log(
      `getEventsForPeriod: Querying from ${startDate.toISOString()} to ${endDate.toISOString()}`
    );
  }
  const q = query(
    getEventsQuery(),
    where("startDate", ">=", startDate.toISOString()),
    where("startDate", "<=", endDate.toISOString())
  );

  const snapshot = await getDocs(q);

  const events = snapshot.docs
    .map(docToScheduleEvent)
    .filter(Boolean) as ScheduleEvent[];

  return events;
};

export const getEventsByMemberId = async (
  memberId: string
): Promise<ScheduleEvent[]> => {
  const q = query(
    getEventsQuery(),
    where("attendeeMemberIds", "array-contains", memberId),
    limit(500)
  );

  const snapshot = await getDocs(q);

  const events = snapshot.docs
    .map(docToScheduleEvent)
    .filter(Boolean) as ScheduleEvent[];

  events.sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
  );

  return events;
};

export const getCamps = async (): Promise<ScheduleEvent[]> => {
  const q = query(getEventsQuery(), where("type", "==", "camp"), limit(200));

  const snapshot = await getDocs(q);

  const events = snapshot.docs
    .map(docToScheduleEvent)
    .filter(Boolean) as ScheduleEvent[];

  events.sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
  );

  return events;
};

export const getEvents = async (): Promise<ScheduleEvent[]> => {
  const q = query(getEventsQuery(), limit(1000));
  const snapshot = await getDocs(q);
  const events = snapshot.docs
    .map(docToScheduleEvent)
    .filter(Boolean) as ScheduleEvent[];
  events.sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
  );
  return events;
};

export const getEventById = async (
  id: string
): Promise<ScheduleEvent | null> => {
  const q = query(getEventsQuery(), where("__name__", "==", id));

  const snapshot = await getDocs(q);

  if (snapshot.empty) return null;

  return docToScheduleEvent(snapshot.docs[0]);
};
