import {
  addDoc,
  deleteDoc,
  doc,
  DocumentSnapshot,
  getDocs,
  onSnapshot,
  setDoc,
  Timestamp,
  writeBatch,
} from "firebase/firestore";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { toISOStringOrUndefined } from "@/lib/date-utils";
import { getDb } from "@/lib/firebase";
import {
  getEventsCollection,
  getPastEventsQuery,
  getTodayEventsQuery,
  getUpcomingEventsQuery,
} from "@/lib/firebase-collections";
import { formatFullName } from "@/lib/utils";
import { getAllMembers } from "@/services/member-service";
import { docToScheduleEvent } from "@/services/schedule-service";
import { Attendee, Member, ScheduleEvent } from "@/types";

type NewEvent = Omit<ScheduleEvent, "id">;

import { useAuth } from "@/context/auth-context";
import { invalidateDashboardCacheAction } from "@/lib/actions/dashboard";
import {
  createEventAction,
  deleteEventAction,
  getEventsFeedAction,
  updateAttendeesAction,
  updateEventAction,
} from "@/lib/actions/events";
import { useAppStore } from "@/store/use-app-store";

/**
 * Smart-streaming events hook.
 *
 * Strategy:
 * - Phase 1 (Critical): subscribes to ONLY today's events -> isLoading becomes false instantly.
 * - Phase 2 (Background): subscribes to upcoming events (tomorrow onwards).
 * - Phase 3 (Delayed): past events are fetched automatically in the background 300ms after load.
 */
export const useEvents = () => {
  const [todayEvents, setTodayEvents] = useState<ScheduleEvent[]>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<ScheduleEvent[]>([]);
  const [pastEvents, setPastEvents] = useState<ScheduleEvent[]>([]);

  const [members, setMembers] = useState<Member[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isUpcomingLoading, setIsUpcomingLoading] = useState(true);
  const [isPastLoading, setIsPastLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const { activeBranch } = useAppStore();
  const { user, loading: authLoading, getFreshToken } = useAuth();

  // --- Members ---
  useEffect(() => {
    let isMounted = true;
    const fetchMembers = async () => {
      try {
        const { getMembersAction } = await import("@/lib/actions/members");
        const res = await getMembersAction(activeBranch);
        if (!isMounted) return;
        if (res.success && res.data.length > 0) {
          setMembers(res.data);
          return;
        }
        const membersData = await getAllMembers();
        if (isMounted) setMembers(membersData);
      } catch (err) {
        console.warn(
          "Notice: Member enrichment fallback applied in events",
          err
        );
      }
    };
    fetchMembers();
    return () => {
      isMounted = false;
    };
  }, [activeBranch]);

  const membersRef = useRef<Member[]>(members);
  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  /**
   * Helper: converts a Firestore snapshot doc to a ScheduleEvent,
   * enriching attendee names from the loaded members list.
   * Uses membersRef to keep callback reference stable and prevent query re-subscribing.
   */
  const docToEnrichedEvent = useCallback(
    (doc: Parameters<typeof docToScheduleEvent>[0]): ScheduleEvent | null => {
      const event = docToScheduleEvent(doc);
      if (!event) return null;
      const currentMembers = membersRef.current;
      return {
        ...event,
        attendees: (event.attendees || []).map((attendee) => ({
          ...attendee,
          name:
            currentMembers.find((m) => m.id === attendee.memberId)?.name ||
            attendee.name ||
            "Unknown",
        })),
      } as ScheduleEvent;
    },
    []
  );

  // In-place attendee enrichment when members finish loading — 0 extra Firestore reads!
  useEffect(() => {
    if (members.length === 0) return;
    const enrich = (ev: ScheduleEvent): ScheduleEvent => ({
      ...ev,
      attendees: (ev.attendees || []).map((a) => ({
        ...a,
        name:
          members.find((m) => m.id === a.memberId)?.name || a.name || "Unknown",
      })),
    });
    setTodayEvents((prev) => prev.map(enrich));
    setUpcomingEvents((prev) => prev.map(enrich));
    setPastEvents((prev) => prev.map(enrich));
  }, [members]);

  // --- Phase 1: Today events — immediate load, unblocks UI ---
  useEffect(() => {
    if (authLoading || !user) return;
    const q = getTodayEventsQuery();

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const eventsData = snapshot.docs
          .map(docToEnrichedEvent)
          .filter(Boolean) as ScheduleEvent[];
        setTodayEvents(eventsData);
        setIsLoading(false); // Unblock the UI as soon as today is ready!
      },
      (err) => {
        console.warn(
          "Client onSnapshot for today events failed, falling back to server feed:",
          err
        );
        getEventsFeedAction({ siteId: activeBranch, timeframe: "today" })
          .then((res) => {
            if (res.success && res.events.length > 0) {
              const enriched = res.events
                .map((ev) =>
                  docToEnrichedEvent({
                    id: ev.id,
                    exists: () => true,
                    data: () => ev,
                  } as unknown as DocumentSnapshot)
                )
                .filter(Boolean) as ScheduleEvent[];
              setTodayEvents(enriched);
              setError(null);
            } else {
              setError(err);
              toast.error("Грешка при зареждане на днешните събития");
            }
            setIsLoading(false);
          })
          .catch(() => {
            setError(err);
            setIsLoading(false);
            toast.error("Грешка при зареждане на днешните събития");
          });
      }
    );

    return () => unsubscribe();
  }, [activeBranch, authLoading, user, docToEnrichedEvent]);

  // --- Phase 2: Upcoming events — background load ---
  useEffect(() => {
    if (authLoading || !user) return;
    const q = getUpcomingEventsQuery();

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const eventsData = snapshot.docs
          .map(docToEnrichedEvent)
          .filter(Boolean) as ScheduleEvent[];
        setUpcomingEvents(eventsData);
        setIsUpcomingLoading(false);
      },
      (err) => {
        console.warn(
          "Client onSnapshot for upcoming events failed, falling back to server feed:",
          err
        );
        getEventsFeedAction({ siteId: activeBranch, timeframe: "upcoming" })
          .then((res) => {
            if (res.success && res.events.length > 0) {
              const enriched = res.events
                .map((ev) =>
                  docToEnrichedEvent({
                    id: ev.id,
                    exists: () => true,
                    data: () => ev,
                  } as unknown as DocumentSnapshot)
                )
                .filter(Boolean) as ScheduleEvent[];
              setUpcomingEvents(enriched);
            }
            setIsUpcomingLoading(false);
          })
          .catch(() => {
            setIsUpcomingLoading(false);
          });
      }
    );

    return () => unsubscribe();
  }, [activeBranch, authLoading, user, docToEnrichedEvent]);

  // --- Phase 3: Past events — one-shot fetch (saves Spark onSnapshot reads) ---
  useEffect(() => {
    if (authLoading || !user) return;
    setIsPastLoading(true);
    let cancelled = false;

    const timer = setTimeout(() => {
      const q = getPastEventsQuery();

      getDocs(q)
        .then((snapshot) => {
          if (cancelled) return;
          const eventsData = snapshot.docs
            .map(docToEnrichedEvent)
            .filter(Boolean) as ScheduleEvent[];
          setPastEvents(eventsData);
          setIsPastLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          console.warn(
            "Client getDocs for past events failed, falling back to server feed:",
            err
          );
          getEventsFeedAction({ siteId: activeBranch, timeframe: "past" })
            .then((res) => {
              if (cancelled) return;
              if (res.success && res.events.length > 0) {
                const enriched = res.events
                  .map((ev) =>
                    docToEnrichedEvent({
                      id: ev.id,
                      exists: () => true,
                      data: () => ev,
                    } as unknown as DocumentSnapshot)
                  )
                  .filter(Boolean) as ScheduleEvent[];
                setPastEvents(enriched);
              }
              setIsPastLoading(false);
            })
            .catch(() => {
              if (!cancelled) setIsPastLoading(false);
            });
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeBranch, authLoading, user, docToEnrichedEvent]);

  // Merged events for consumers
  const events = [...todayEvents, ...upcomingEvents, ...pastEvents];

  // --- Mutations (unchanged from original) ---

  const addEvent = useCallback(
    async (event: NewEvent) => {
      try {
        await addDoc(getEventsCollection(), event as ScheduleEvent);
        toast.success("Събитието е създадено успешно", {
          description: `"${event.title}" беше добавено към графика.`,
        });
        invalidateDashboardCacheAction().catch((err) =>
          console.error("Cache invalidation failed", err)
        );
      } catch (err) {
        console.warn(
          "Client addDoc failed, attempting server action fallback:",
          err
        );
        try {
          const token = await getFreshToken();
          if (token) {
            const res = await createEventAction(
              token,
              event as Record<string, unknown>
            );
            if (res.success) {
              toast.success(
                "Събитието е създадено успешно (чрез резервен сървър)",
                {
                  description: `"${event.title}" беше добавено към графика.`,
                }
              );
              invalidateDashboardCacheAction().catch(() => {});
              return;
            }
          }
        } catch (fallbackErr) {
          console.error("Fallback createEventAction failed:", fallbackErr);
        }
        console.error("Error adding event:", err);
        toast.error("Грешка при добавяне на събитие", {
          description: "Действието се провали. Моля, опитайте отново.",
        });
        throw err;
      }
    },
    [getFreshToken]
  );

  const addMultipleEvents = useCallback(async (events: NewEvent[]) => {
    const db = getDb();
    const batch = writeBatch(db);
    const eventsCollection = getEventsCollection();
    events.forEach((event) => {
      const docRef = doc(eventsCollection);
      batch.set(docRef, event);
    });
    try {
      await batch.commit();
      toast.success("Графикът е генериран", {
        description: `Успешно бяха създадени ${events.length} събития.`,
      });
      invalidateDashboardCacheAction().catch((err) =>
        console.error("Cache invalidation failed", err)
      );
    } catch (err) {
      console.error("Error adding multiple events:", err);
      toast.error("Грешка при генериране на графика", {
        description: "Действието се провали. Моля, опитайте отново.",
      });
      throw err;
    }
  }, []);

  const updateEvent = useCallback(
    async (eventId: string, eventData: Partial<NewEvent>) => {
      let originalToday: ScheduleEvent[] = [];
      let originalUpcoming: ScheduleEvent[] = [];
      let originalPast: ScheduleEvent[] = [];

      const optimisticPayload: Partial<ScheduleEvent> = {
        ...eventData,
      };

      if ("startDate" in eventData) {
        optimisticPayload.startDate = toISOStringOrUndefined(
          eventData.startDate as Date | Timestamp | string | undefined
        );
      }
      if ("endDate" in eventData) {
        optimisticPayload.endDate = toISOStringOrUndefined(
          eventData.endDate as Date | Timestamp | string | undefined
        );
      }

      const updater = (currentEvents: ScheduleEvent[]) =>
        currentEvents.map((e) =>
          e.id === eventId
            ? ({ ...e, ...optimisticPayload } as ScheduleEvent)
            : e
        );

      setTodayEvents((c) => {
        originalToday = c;
        return updater(c);
      });
      setUpcomingEvents((c) => {
        originalUpcoming = c;
        return updater(c);
      });
      setPastEvents((c) => {
        originalPast = c;
        return updater(c);
      });

      try {
        const eventRef = doc(getEventsCollection(), eventId);
        await setDoc(eventRef, eventData as ScheduleEvent, { merge: true });
        toast.success("Събитието е обновено");
        invalidateDashboardCacheAction().catch((err) =>
          console.error("Cache invalidation failed", err)
        );
      } catch (err) {
        console.warn(
          "Client setDoc failed, attempting server action fallback:",
          err
        );
        try {
          const token = await getFreshToken();
          if (token) {
            const res = await updateEventAction(
              token,
              eventId,
              eventData as Record<string, unknown>
            );
            if (res.success) {
              toast.success(
                "Графикът е обновен успешно (чрез резервен сървър)"
              );
              return;
            }
          }
        } catch (fallbackErr) {
          console.error("Fallback updateEventAction failed:", fallbackErr);
        }

        setTodayEvents(originalToday);
        setUpcomingEvents(originalUpcoming);
        setPastEvents(originalPast);
        console.error("Error updating event:", err);
        toast.error("Грешка при обновяване", {
          description: "Промените не бяха запазени. Моля, опитайте отново.",
        });
        throw err;
      }
    },
    [getFreshToken]
  );

  const deleteEvent = useCallback(
    async (eventId: string) => {
      try {
        const { businessTripService } =
          await import("@/services/business-trip-service");
        const linkedTrips = await businessTripService.getTripsByEventId(
          eventId,
          activeBranch || "bkgalabovo"
        );
        if (linkedTrips.length > 0) {
          const orderNum = linkedTrips[0].orderNumber;
          toast.error("Събитието е обвързано с командировка", {
            description: orderNum
              ? `Има издадена Заповед № ${orderNum} в модул „Счетоводство“. Първо изтрийте командировката.`
              : "Има създадена командировка в модул „Счетоводство“. Първо изтрийте командировката.",
          });
          return;
        }
      } catch {
        // If check fails (e.g. non-admin), server action still guards deletion
      }

      const db = getDb();
      let originalToday: ScheduleEvent[] = [];
      let originalUpcoming: ScheduleEvent[] = [];
      let originalPast: ScheduleEvent[] = [];
      let eventTitle: string | undefined = "";

      const filterFn = (currentEvents: ScheduleEvent[]) => {
        const found = currentEvents.find((e) => e.id === eventId);
        if (found && !eventTitle) eventTitle = found.title;
        return currentEvents.filter((e) => e.id !== eventId);
      };

      setTodayEvents((c) => {
        originalToday = c;
        return filterFn(c);
      });
      setUpcomingEvents((c) => {
        originalUpcoming = c;
        return filterFn(c);
      });
      setPastEvents((c) => {
        originalPast = c;
        return filterFn(c);
      });

      try {
        const eventRef = doc(db, "events", eventId);
        await deleteDoc(eventRef);
        toast.success("Събитието е изтрито", {
          description: eventTitle ? `"${eventTitle}" беше премахнато.` : "",
        });
        invalidateDashboardCacheAction().catch((err) =>
          console.error("Cache invalidation failed", err)
        );
      } catch (err) {
        console.warn(
          "Client deleteDoc failed, attempting server action fallback:",
          err
        );
        try {
          const token = await getFreshToken();
          if (token) {
            const res = await deleteEventAction(token, eventId);
            if (res.success) {
              toast.success("Събитието е изтрито (чрез резервен сървър)");
              return;
            }
          }
        } catch (fallbackErr) {
          console.error("Fallback deleteEventAction failed:", fallbackErr);
        }

        setTodayEvents(originalToday);
        setUpcomingEvents(originalUpcoming);
        setPastEvents(originalPast);
        console.error("Error deleting event:", err);
        toast.error("Грешка при изтриване");
        throw err;
      }
    },
    [getFreshToken, activeBranch]
  );

  const updateAttendees = useCallback(
    async (eventId: string, newAttendees: Attendee[]) => {
      let originalToday: ScheduleEvent[] = [];
      let originalUpcoming: ScheduleEvent[] = [];
      let originalPast: ScheduleEvent[] = [];

      const attendeeMemberIds = newAttendees
        .filter((a) => a.attended)
        .map((a) => a.memberId);
      const updatedAttendees = newAttendees.map((a) => {
        const member = members.find((m) => m.id === a.memberId);
        return {
          ...a,
          name: member ? formatFullName(member) : a.name || "Unknown",
        };
      });

      const updater = (currentEvents: ScheduleEvent[]) => {
        return currentEvents.map((e) => {
          if (e.id === eventId) {
            return { ...e, attendees: updatedAttendees, attendeeMemberIds };
          }
          return e;
        });
      };

      // Optimistic update
      setTodayEvents((c) => {
        originalToday = [...c];
        return updater(c);
      });
      setUpcomingEvents((c) => {
        originalUpcoming = [...c];
        return updater(c);
      });
      setPastEvents((c) => {
        originalPast = [...c];
        return updater(c);
      });

      try {
        const token = await getFreshToken();
        if (!token) throw new Error("No authentication token available");

        const result = await updateAttendeesAction(
          token,
          eventId,
          newAttendees
        );

        if (!result.success) {
          throw new Error(result.message || "Failed to update attendees");
        }

        // If the server auto-updated payment statuses, sync optimistic state
        if (result.updatedAttendees) {
          const serverMemberIds = result.updatedAttendees
            .filter((a) => a.attended)
            .map((a) => a.memberId);
          const finalUpdater = (currentEvents: ScheduleEvent[]) =>
            currentEvents.map((e) =>
              e.id === eventId
                ? {
                    ...e,
                    attendees: result.updatedAttendees,
                    attendeeMemberIds: serverMemberIds,
                  }
                : e
            );

          setTodayEvents(finalUpdater);
          setUpcomingEvents(finalUpdater);
          setPastEvents(finalUpdater);
        }

        toast.success("Присъствията са обновени", {
          description: "Списъкът с присъстващи е запазен.",
        });
        invalidateDashboardCacheAction().catch((err) =>
          console.error("Cache invalidation failed", err)
        );
      } catch (err) {
        // Rollback on error
        setTodayEvents(originalToday);
        setUpcomingEvents(originalUpcoming);
        setPastEvents(originalPast);
        console.error("Error updating attendees:", err);
        toast.error("Грешка при обновяване на присъствия");
        throw err;
      }
    },
    [members, getFreshToken]
  );

  return {
    events,
    todayEvents,
    upcomingEvents,
    pastEvents,
    addEvent,
    addMultipleEvents,
    updateEvent,
    deleteEvent,
    updateAttendees,
    isLoading,
    isUpcomingLoading,
    isPastLoading,
    error,
    members,
  };
};
