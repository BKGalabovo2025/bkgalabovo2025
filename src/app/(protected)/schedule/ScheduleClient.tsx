"use client";

import { format } from "date-fns";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  History,
  LayoutGrid,
  Loader2,
  Plus,
  PlusCircle,
  Repeat,
  Search,
  ShieldAlert,
  Trophy,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { PrintableEvent } from "@/components/schedule/PrintableEvent";
import { Button } from "@/components/ui/button";
import { useEvents } from "@/hooks/useEvents";

const CreateEventDialog = dynamic(
  () =>
    import("@/components/schedule/CreateEventDialog").then(
      (m) => m.CreateEventDialog
    ),
  { ssr: false }
);
const EditEventDialog = dynamic(
  () =>
    import("@/components/schedule/EditEventDialog").then(
      (m) => m.EditEventDialog
    ),
  { ssr: false }
);
const AttendeesDialog = dynamic(
  () =>
    import("@/components/schedule/AttendeesDialog").then(
      (m) => m.AttendeesDialog
    ),
  { ssr: false }
);
const CampManagerDialog = dynamic(
  () =>
    import("@/components/schedule/CampManagerDialog").then(
      (m) => m.CampManagerDialog
    ),
  { ssr: false }
);

const MonthlyScheduleDialog = dynamic(
  () => import("@/components/schedule/MonthlyScheduleDialog"),
  { ssr: false }
);
const BusinessTripManagerDialog = dynamic(
  () =>
    import("@/components/business-trips/BusinessTripManagerDialog").then(
      (m) => m.BusinessTripManagerDialog
    ),
  { ssr: false }
);
const EventStandingsDialog = dynamic(
  () =>
    import("@/components/schedule/EventStandingsDialog").then(
      (m) => m.EventStandingsDialog
    ),
  { ssr: false }
);
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { EventListItem } from "@/components/schedule/EventListItem";
import {
  EVENT_VIEWS,
  getScheduleSectionHref,
  SCHEDULE_SECTIONS,
  type ScheduleSectionId,
} from "@/components/schedule/schedule-sections";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { BentoCard } from "@/components/ui/bento-card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import { Attendee, Member, ScheduleEvent, ScheduleEventType } from "@/types";

// Reservations components
const AgendaView = dynamic(
  () =>
    import("@/components/reservations/agenda-view").then((m) => m.AgendaView),
  { ssr: false }
);
const ReservationHistory = dynamic(
  () =>
    import("@/components/reservations/reservation-history").then(
      (m) => m.ReservationHistory
    ),
  { ssr: false }
);

const ReservationDialog = dynamic(
  () =>
    import("@/components/reservations/reservation-dialog").then(
      (m) => m.ReservationDialog
    ),
  { ssr: false }
);
const BlockSlotDialog = dynamic(
  () =>
    import("@/components/reservations/block-slot-dialog").then(
      (m) => m.BlockSlotDialog
    ),
  { ssr: false }
);

const eventTypeTranslations: Record<ScheduleEventType, string> = {
  training: "Тренировка",
  competition: "Състезание",
  camp: "Лагер",
  event: "Събитие",
  other: "Друго",
};

const tabTranslations: Record<string, string> = {
  current: "текущи",
  upcoming: "предстоящи",
  past: "минали",
};

const EVENTS_PER_PAGE = 20;
const COURT_COUNT = 6;

export default function ScheduleClient({
  mainTab = "events",
}: {
  mainTab?: ScheduleSectionId;
}) {
  const { activeBranch } = useAppStore();
  const pathname = usePathname();
  const isRecoveryZone = activeBranch === "recoveryzone";
  const router = useRouter();

  const {
    events,
    members,
    addEvent,
    addMultipleEvents,
    updateEvent,
    deleteEvent,
    updateAttendees,
    isLoading,
    isUpcomingLoading,
    isPastLoading,
    error,
  } = useEvents();

  const searchParams = useSearchParams();
  const viewParam = searchParams.get("view");
  const dateParam = searchParams.get("date");
  const createReservationParam = searchParams.get("createReservation");
  const inquiryNameParam = searchParams.get("name");
  const inquiryPhoneParam = searchParams.get("phone");
  const [activeTab, setActiveTabState] = useState<string>(
    (EVENT_VIEWS as readonly string[]).includes(viewParam ?? "")
      ? (viewParam as string)
      : "current"
  );
  const updateQuery = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(patch).forEach(([k, v]) => {
      if (v === null) next.delete(k);
      else next.set(k, v);
    });
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const setActiveTab = (val: string) => {
    setActiveTabState(val);
    updateQuery({ view: val === "current" ? null : val });
  };
  const [filterType, setFilterType] = useState<ScheduleEventType | "all">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const [isCreateDialogOpen, setCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setEditDialogOpen] = useState(false);
  const [isAttendeesDialogOpen, setAttendeesDialogOpen] = useState(false);
  const [isCampManagerOpen, setCampManagerOpen] = useState(false);
  const [isDeleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isMonthlyDialogOpen, setMonthlyDialogOpen] = useState(false);
  const [isTripsDialogOpen, setTripsDialogOpen] = useState(false);
  const [isStandingsDialogOpen, setStandingsDialogOpen] = useState(false);
  const [mountTimestamp] = useState(() => Date.now());

  const competitionsNeedingStandings = useMemo(() => {
    return events
      .filter(
        (ev) =>
          ev.type === "competition" &&
          !ev.isCancelled &&
          !ev.clubNotParticipating &&
          new Date(ev.endDate).getTime() < mountTimestamp &&
          (ev.standingsAttachments?.length || 0) === 0
      )
      .sort(
        (a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime()
      );
  }, [events, mountTimestamp]);

  const [selectedEvent, setSelectedEvent] = useState<ScheduleEvent | null>(
    null
  );
  const [eventToDeleteId, setEventToDeleteId] = useState<string | null>(null);

  // Главната секция е маршрут (/schedule, /schedule/courts, /schedule/recovery).
  const activeMainTab: ScheduleSectionId = isRecoveryZone
    ? "recovery"
    : mainTab;

  // Reservations states
  const [currentDate, setCurrentDateState] = useState(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const d = new Date(`${dateParam}T12:00:00`);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return new Date();
  });
  const setCurrentDate = (d: Date) => {
    setCurrentDateState(d);
    const iso = format(d, "yyyy-MM-dd");
    updateQuery({
      date: iso === format(new Date(), "yyyy-MM-dd") ? null : iso,
    });
  };
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeReservationTab, setActiveReservationTabState] = useState(
    viewParam === "history" ? "history" : "schedule"
  );
  const setActiveReservationTab = (val: string) => {
    setActiveReservationTabState(val);
    updateQuery({ view: val === "history" ? "history" : null });
  };
  const urlTab = searchParams.get("tab");

  // Съвместимост със стари линкове (?tab=...) -> нови маршрути.
  useEffect(() => {
    if (urlTab === "inquiries") router.replace("/inquiries");
    else if (urlTab === "reservations" || urlTab === "courts")
      router.replace("/schedule/courts");
    else if (urlTab === "recovery") router.replace("/schedule/recovery");
  }, [urlTab, router]);

  // Handle direct links to events (e.g. from attendance history)
  useEffect(() => {
    const eventId = searchParams.get("eventId");
    if (eventId && events.length > 0) {
      const event = events.find((e) => e.id === eventId);
      if (event) {
        setSelectedEvent(event);
        setAttendeesDialogOpen(true);

        // Determine which tab the event should be in
        const eventDate = new Date(event.startDate);
        const endDate = new Date(event.endDate || event.startDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        if (eventDate < tomorrow && endDate >= today) {
          setActiveTabState("current");
        } else if (eventDate >= tomorrow) {
          setActiveTabState("upcoming");
        } else {
          setActiveTabState("past");
        }
      }
    }
  }, [searchParams, events]);

  const handleTabChange = (val: string) => {
    setActiveTab(val);
    setCurrentPage(1);
  };

  const triggerPrint = async (event: ScheduleEvent) => {
    const { renderToString } = await import("react-dom/server");
    const printableComponent = (
      <PrintableEvent
        event={event}
        members={members as Member[]}
        eventTypeTranslations={eventTypeTranslations}
      />
    );
    const printContent = renderToString(printableComponent);
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Грешка при принтиране", {
        description: "Прозорецът за печат е блокиран от браузъра.",
      });
      return;
    }
    const styles = Array.from(
      document.querySelectorAll('link[rel="stylesheet"], style')
    );
    const stylesHTML = styles.map((style) => style.outerHTML).join("");
    printWindow.document.write(
      `<html><head><title>Печат на събитие</title>${stylesHTML}</head><body style="margin: 20px;">${printContent}</body></html>`
    );
    printWindow.document.close();
    printWindow.focus();

    printWindow.onafterprint = () => {
      printWindow.close();
    };

    setTimeout(() => {
      printWindow.print();
    }, 250);
  };

  const handleAddEvent = async (
    newEvent: Omit<ScheduleEvent, "id" | "color">
  ) => {
    await addEvent(newEvent as ScheduleEvent);
  };

  const handleGenerateMonthly = async (
    newEvents: Omit<ScheduleEvent, "id">[]
  ) => {
    await addMultipleEvents(newEvents as ScheduleEvent[]);
  };

  const handleUpdateEvent = async (
    eventId: string,
    eventData: Partial<ScheduleEvent>
  ) => {
    await updateEvent(eventId, eventData);
  };

  const handleToggleCancel = async (
    eventId: string,
    currentStatus: boolean
  ) => {
    await updateEvent(eventId, {
      isCancelled: !currentStatus,
      ...(!currentStatus ? { clubNotParticipating: false } : {}),
    });
  };

  const handleToggleNotParticipating = async (
    eventId: string,
    currentStatus: boolean
  ) => {
    await updateEvent(eventId, {
      clubNotParticipating: !currentStatus,
      ...(!currentStatus ? { isCancelled: false } : {}),
    });
  };

  const handleUpdateAttendees = async (
    eventId: string,
    attendees: Attendee[]
  ) => {
    await updateAttendees(eventId, attendees);
  };

  const openEditDialog = (event: ScheduleEvent) => {
    setSelectedEvent(event);
    setEditDialogOpen(true);
  };

  const closeAttendeesDialog = () => {
    setAttendeesDialogOpen(false);
    if (searchParams.get("eventId")) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("eventId");
      router.replace(`?${params.toString()}`, { scroll: false });
    }
  };

  const openDeleteDialog = (eventId: string) => {
    setEventToDeleteId(eventId);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (eventToDeleteId) {
      await deleteEvent(eventToDeleteId);
    }
    setDeleteDialogOpen(false);
    setEventToDeleteId(null);
  };

  const membersMap = useMemo(() => {
    const map: Record<string, Member> = {};
    (members as Member[]).forEach((m) => {
      map[m.id] = m;
    });
    return map;
  }, [members]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredEvents = useMemo(() => {
    const filtered = (events || [])
      .filter(
        (event) =>
          event.startDate && !isNaN(new Date(event.startDate).getTime())
      )
      .filter((event) => {
        if (filterType !== "all" && event.type !== filterType) return false;

        if (normalizedSearch) {
          const typeLabel = eventTypeTranslations[event.type] || "";
          const haystack = [
            event.title,
            event.location,
            event.description,
            typeLabel,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(normalizedSearch);
        }

        const eventDate = new Date(event.startDate);
        const endDate = new Date(event.endDate || event.startDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        switch (activeTab) {
          case "current":
            return eventDate < tomorrow && endDate >= today;
          case "upcoming":
            return eventDate >= tomorrow;
          case "past":
            return endDate < today;
          default:
            return true;
        }
      });

    return filtered.sort((a, b) => {
      const dateA = new Date(a.startDate).getTime();
      const dateB = new Date(b.startDate).getTime();
      return normalizedSearch || activeTab === "past"
        ? dateB - dateA
        : dateA - dateB;
    });
  }, [events, activeTab, filterType, normalizedSearch]);

  const paginatedEvents = useMemo(() => {
    if (normalizedSearch || activeTab !== "past") return filteredEvents;
    const startIndex = (currentPage - 1) * EVENTS_PER_PAGE;
    const endIndex = startIndex + EVENTS_PER_PAGE;
    return filteredEvents.slice(startIndex, endIndex);
  }, [filteredEvents, currentPage, activeTab, normalizedSearch]);

  const groupedEvents = useMemo(() => {
    const eventsToGroup =
      !normalizedSearch && activeTab === "past"
        ? paginatedEvents
        : filteredEvents;
    return (eventsToGroup || []).reduce(
      (acc: Record<string, ScheduleEvent[]>, event: ScheduleEvent) => {
        const date = new Date(event.startDate);
        const month =
          !normalizedSearch && activeTab === "current"
            ? "Днес"
            : date.toLocaleString("bg-BG", {
                month: "long",
                year: "numeric",
              });
        if (!acc[month]) {
          acc[month] = [];
        }
        acc[month].push(event);
        return acc;
      },
      {}
    );
  }, [filteredEvents, paginatedEvents, activeTab, normalizedSearch]);

  // Reservations handlers
  const goToPreviousDay = () => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() - 1);
    setCurrentDate(newDate);
  };

  const goToNextDay = () => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() + 1);
    setCurrentDate(newDate);
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  const handleSaveReservation = () => {
    setRefreshKey((prevKey) => prevKey + 1);
  };

  const handleViewInCalendar = (date: Date) => {
    setCurrentDate(date);
    setActiveReservationTab("schedule");
  };

  let errorObject: Error | null = null;
  if (error) {
    if (typeof error === "string") {
      errorObject = new Error(error);
    } else {
      errorObject = error;
    }
  }

  const getPageDescription = () => {
    if (isRecoveryZone)
      return "Управление на резервации за възстановителни процедури в recoveryzone.";
    if (activeMainTab === "courts")
      return "Управление на кортовете и заетостта в реално време.";
    if (activeMainTab === "recovery")
      return "Управление на резервации за възстановителни процедури.";
    return "Управление на тренировъчни графици, състезания и клубни събития.";
  };

  const renderEventsTabContent = () => {
    if (isLoading) {
      return (
        <div className="flex flex-col items-center justify-center space-y-6 py-40">
          <Loader2
            className="size-12 animate-spin text-primary opacity-20"
            strokeWidth={1}
          />
          <p className="text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase">
            Зареждане на събития...
          </p>
        </div>
      );
    }

    if (errorObject) {
      return (
        <div className="flex flex-col items-center py-40 text-center text-rose-500">
          <AlertTriangle className="mb-6 size-12 opacity-20" strokeWidth={1} />
          <p className="text-2xl font-light text-foreground">
            Грешка при зареждане
          </p>
          <p className="mt-2 text-sm font-light text-zinc-400">
            {errorObject.message}
          </p>
        </div>
      );
    }

    return (
      <>
        <TabsContent value="current" className="mt-0 outline-none">
          <EventsList
            eventsToShow={filteredEvents}
            grouped={groupedEvents}
            filterType={filterType}
            activeTab={activeTab}
            members={members as Member[]}
            membersMap={membersMap}
            openEditDialog={openEditDialog}
            openDeleteDialog={openDeleteDialog}
            openAttendeesDialog={(e) => {
              setSelectedEvent(e);
              if (e.type === "camp") {
                setCampManagerOpen(true);
              } else {
                setAttendeesDialogOpen(true);
              }
            }}
            onManageTrips={(e) => {
              setSelectedEvent(e);
              setTripsDialogOpen(true);
            }}
            onManageStandings={(e) => {
              setSelectedEvent(e);
              setStandingsDialogOpen(true);
            }}
            onToggleCancel={handleToggleCancel}
            onToggleNotParticipating={handleToggleNotParticipating}
            triggerPrint={triggerPrint}
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
          />
        </TabsContent>
        <TabsContent value="upcoming" className="mt-0 outline-none">
          <EventsList
            eventsToShow={filteredEvents}
            grouped={groupedEvents}
            filterType={filterType}
            activeTab={activeTab}
            members={members as Member[]}
            membersMap={membersMap}
            openEditDialog={openEditDialog}
            openDeleteDialog={openDeleteDialog}
            openAttendeesDialog={(e) => {
              setSelectedEvent(e);
              if (e.type === "camp") {
                setCampManagerOpen(true);
              } else {
                setAttendeesDialogOpen(true);
              }
            }}
            onManageTrips={(e) => {
              setSelectedEvent(e);
              setTripsDialogOpen(true);
            }}
            onManageStandings={(e) => {
              setSelectedEvent(e);
              setStandingsDialogOpen(true);
            }}
            onToggleCancel={handleToggleCancel}
            onToggleNotParticipating={handleToggleNotParticipating}
            triggerPrint={triggerPrint}
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
          />
        </TabsContent>
        <TabsContent value="past" className="mt-0 outline-none">
          <EventsList
            eventsToShow={paginatedEvents}
            grouped={groupedEvents}
            totalEvents={filteredEvents.length}
            filterType={filterType}
            activeTab={activeTab}
            members={members as Member[]}
            membersMap={membersMap}
            openEditDialog={openEditDialog}
            openDeleteDialog={openDeleteDialog}
            openAttendeesDialog={(e) => {
              setSelectedEvent(e);
              if (e.type === "camp") {
                setCampManagerOpen(true);
              } else {
                setAttendeesDialogOpen(true);
              }
            }}
            onManageTrips={(e) => {
              setSelectedEvent(e);
              setTripsDialogOpen(true);
            }}
            onManageStandings={(e) => {
              setSelectedEvent(e);
              setStandingsDialogOpen(true);
            }}
            onToggleCancel={handleToggleCancel}
            onToggleNotParticipating={handleToggleNotParticipating}
            triggerPrint={triggerPrint}
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
          />
        </TabsContent>
      </>
    );
  };

  // Dynamic PageHeader actions based on active main tab
  const headerActions = useMemo(() => {
    if (
      activeMainTab === "courts" ||
      activeMainTab === "recovery" ||
      isRecoveryZone
    ) {
      const mode =
        activeMainTab === "recovery" || isRecoveryZone ? "recovery" : "courts";
      return (
        <div className="flex w-full flex-col sm:flex-row items-center gap-2 sm:gap-3 sm:w-auto">
          <ReservationDialog
            mode={mode}
            onSave={handleSaveReservation}
            defaultOpen={createReservationParam === "1"}
            initialData={
              createReservationParam === "1"
                ? {
                    clientName: inquiryNameParam || "",
                    clientPhone: inquiryPhoneParam || "",
                  }
                : undefined
            }
          >
            <Button className="h-11 sm:h-12 w-full sm:w-auto rounded-xl bg-primary px-5 sm:px-8 text-[11px] font-medium tracking-widest text-white uppercase shadow-none transition-all hover:bg-primary/90">
              <Plus className="mr-2 sm:mr-3 size-4" strokeWidth={2.5} /> Нова
              Резервация {mode === "recovery" ? "на ПРОЦЕДУРА" : "на КОРТ"}
            </Button>
          </ReservationDialog>
          {!isRecoveryZone && activeBranch === "bkgalabovo" && (
            <BlockSlotDialog
              onSave={handleSaveReservation}
              courtCount={COURT_COUNT}
            >
              <Button
                variant="outline"
                className="h-11 sm:h-12 w-full sm:w-auto rounded-xl border-zinc-200 bg-white px-5 sm:px-6 text-[11px] font-medium tracking-widest uppercase shadow-none transition-all hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
              >
                <ShieldAlert
                  className="mr-2 sm:mr-3 size-4 text-zinc-400"
                  strokeWidth={1.5}
                />
                Блокирай
              </Button>
            </BlockSlotDialog>
          )}
        </div>
      );
    } else {
      return (
        <div className="flex w-full flex-col sm:flex-row items-center gap-2 sm:gap-4 sm:w-auto">
          <Button
            variant="outline"
            onClick={() => setMonthlyDialogOpen(true)}
            className="h-11 sm:h-12 w-full sm:w-auto rounded-xl border-zinc-200 bg-white px-5 sm:px-6 text-[11px] font-medium tracking-widest uppercase shadow-none transition-all hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            <Repeat className="mr-2 sm:mr-3 size-4" strokeWidth={1.5} />{" "}
            Шаблонен график
          </Button>
          <Button
            onClick={() => setCreateDialogOpen(true)}
            className="h-11 sm:h-12 w-full sm:w-auto rounded-xl bg-primary px-5 sm:px-8 text-[11px] font-medium tracking-widest text-white uppercase shadow-none transition-all hover:bg-primary/90"
          >
            <PlusCircle className="mr-2 sm:mr-3 size-4" strokeWidth={1.5} />{" "}
            Създай събитие
          </Button>
        </div>
      );
    }
  }, [
    activeMainTab,
    isRecoveryZone,
    activeBranch,
    createReservationParam,
    inquiryNameParam,
    inquiryPhoneParam,
  ]);

  return (
    <div className="space-y-8 duration-500 animate-in fade-in">
      <PageHeader
        title={!isRecoveryZone ? "График" : "Резервации & Релакс"}
        description={getPageDescription()}
        breadcrumbs={[
          { label: "Начало", href: "/dashboard" },
          { label: !isRecoveryZone ? "График" : "Резервации & Релакс" },
        ]}
      >
        {headerActions}
      </PageHeader>

      {/* Top-Level Main Tabs (Hidden in Recovery Zone) */}
      {!isRecoveryZone && (
        <nav
          aria-label="Навигация в график"
          className="no-scrollbar mb-4 flex gap-8 overflow-x-auto border-b border-border"
        >
          {SCHEDULE_SECTIONS.map((section) => (
            <Link
              key={section.id}
              href={getScheduleSectionHref(section.id)}
              title={section.tooltip}
              aria-current={activeMainTab === section.id ? "page" : undefined}
              className={cn(
                "relative border-b-2 pb-4 text-xs font-semibold tracking-widest whitespace-nowrap uppercase transition-all",
                activeMainTab === section.id
                  ? "border-primary text-zinc-950 dark:text-white"
                  : "border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
              )}
            >
              {section.label}
            </Link>
          ))}
        </nav>
      )}

      {/* Conditional Content Rendering */}
      {activeMainTab === "events" && !isRecoveryZone ? (
        <div className="space-y-4">
          {competitionsNeedingStandings.length > 0 && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-200/90 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <Trophy className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Напомняне: {competitionsNeedingStandings.length}{" "}
                  {competitionsNeedingStandings.length === 1
                    ? "приключило състезание няма качено класиране"
                    : "приключили състезания нямат качено класиране"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {competitionsNeedingStandings.slice(0, 3).map((comp) => (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => {
                      setSelectedEvent(comp);
                      setStandingsDialogOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 shadow-2xs transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-900/50"
                  >
                    <span>+ {comp.title}</span>
                  </button>
                ))}
                {competitionsNeedingStandings.length > 3 && (
                  <span className="text-[11px] text-amber-700 dark:text-amber-300">
                    и още {competitionsNeedingStandings.length - 3}
                  </span>
                )}
              </div>
            </div>
          )}
          <Tabs
            value={activeTab}
            onValueChange={handleTabChange}
            defaultValue="current"
            className="w-full"
          >
            <div className="mb-3 flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
              <TabsList className="w-full rounded-xl border border-zinc-100 bg-zinc-100 p-1 md:w-fit dark:border-zinc-800 dark:bg-zinc-900">
                <TabsTrigger
                  value="current"
                  className="rounded-lg px-4 py-1.5 text-[10px] sm:text-xs font-medium tracking-wider uppercase transition-all data-[state=active]:bg-white data-[state=active]:text-primary data-[state=active]:shadow-2xs dark:data-[state=active]:bg-zinc-800"
                >
                  Текущи
                </TabsTrigger>
                <TabsTrigger
                  value="upcoming"
                  className="rounded-lg px-4 py-1.5 text-[10px] sm:text-xs font-medium tracking-wider uppercase transition-all data-[state=active]:bg-white data-[state=active]:text-primary data-[state=active]:shadow-2xs dark:data-[state=active]:bg-zinc-800"
                >
                  <span className="flex items-center gap-1.5">
                    Предстоящи
                    {isUpcomingLoading && (
                      <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                    )}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value="past"
                  className="rounded-lg px-4 py-1.5 text-[10px] sm:text-xs font-medium tracking-wider uppercase transition-all data-[state=active]:bg-white data-[state=active]:text-primary data-[state=active]:shadow-2xs dark:data-[state=active]:bg-zinc-800"
                >
                  <span className="flex items-center gap-1.5">
                    Минали
                    {isPastLoading && (
                      <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                    )}
                  </span>
                </TabsTrigger>
              </TabsList>

              <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center md:w-auto">
                <div className="relative w-full sm:w-64 md:w-72">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                    strokeWidth={1.75}
                  />
                  <Input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Търси заглавие, турнир, място..."
                    aria-label="Търсене на събитие във всички периоди"
                    className="h-9 rounded-xl border-border bg-muted/40 pr-8 pl-9 text-xs shadow-none focus-visible:ring-primary"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Изчисти търсенето"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex w-full items-center gap-2 sm:w-52">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-muted">
                    <Filter
                      className="size-3.5 text-muted-foreground"
                      strokeWidth={1.5}
                    />
                  </div>
                  <Select
                    onValueChange={(value: string) =>
                      setFilterType(value as ScheduleEventType | "all")
                    }
                    defaultValue="all"
                  >
                    <SelectTrigger
                      aria-label="Филтрирай по тип събитие"
                      className="h-9 rounded-xl border-border bg-muted/40 text-xs font-light shadow-none focus:ring-primary"
                    >
                      <SelectValue placeholder="Филтрирай по тип" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-popover shadow-none">
                      <SelectItem
                        value="all"
                        className="rounded-lg text-xs font-light"
                      >
                        Всички типове
                      </SelectItem>
                      {Object.entries(eventTypeTranslations).map(
                        ([key, value]) => (
                          <SelectItem
                            key={key}
                            value={key}
                            className="rounded-lg text-xs font-light"
                          >
                            {value}
                          </SelectItem>
                        )
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="space-y-4">{renderEventsTabContent()}</div>
          </Tabs>
        </div>
      ) : (
        /* Courts Reservations Grid Layout */
        <Tabs
          value={activeReservationTab}
          onValueChange={setActiveReservationTab}
          className="w-full space-y-4"
        >
          <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-zinc-100 bg-white p-2 sm:px-4 shadow-2xs md:flex-row dark:border-zinc-900 dark:bg-zinc-950">
            <TabsList className="h-9 rounded-xl border border-zinc-200/50 bg-zinc-100/50 p-1 dark:border-zinc-800/50 dark:bg-zinc-900/50">
              <TabsTrigger
                value="schedule"
                className="flex h-full items-center gap-2 rounded-lg px-4 text-[10px] font-bold tracking-wider uppercase transition-all data-[state=active]:bg-white data-[state=active]:shadow-2xs dark:data-[state=active]:bg-zinc-800"
              >
                <LayoutGrid className="size-3.5" />
                Дневен График
              </TabsTrigger>
              <TabsTrigger
                value="history"
                className="flex h-full items-center gap-2 rounded-lg px-4 text-[10px] font-bold tracking-wider uppercase transition-all data-[state=active]:bg-white data-[state=active]:shadow-2xs dark:data-[state=active]:bg-zinc-800"
              >
                <History className="size-3.5" />
                История
              </TabsTrigger>
            </TabsList>

            {activeReservationTab === "schedule" && (
              <div className="flex flex-col items-center gap-6 md:flex-row">
                <div className="flex items-center gap-4 border-r border-zinc-100 pr-6 dark:border-zinc-900">
                  <div className="flex size-10 items-center justify-center rounded-xl border border-primary/10 bg-primary/5 text-primary">
                    <CalendarIcon className="size-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                      {currentDate.toLocaleDateString("bg-BG", {
                        day: "2-digit",
                        month: "long",
                        year: "numeric",
                      })}
                      {new Date().toDateString() ===
                        currentDate.toDateString() && (
                        <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[8px] font-bold tracking-wider text-primary uppercase">
                          Днес
                        </span>
                      )}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-1 rounded-2xl border border-zinc-100 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={goToPreviousDay}
                    className="size-10 rounded-xl transition-all hover:bg-white hover:shadow-sm dark:hover:bg-zinc-800"
                    aria-label="Предишен ден"
                  >
                    <ChevronLeft className="size-4" strokeWidth={2} />
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={goToToday}
                    className="h-10 rounded-xl px-6 text-[10px] font-bold tracking-widest uppercase transition-all hover:bg-white hover:shadow-sm dark:hover:bg-zinc-800"
                  >
                    Днес
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={goToNextDay}
                    className="size-10 rounded-xl transition-all hover:bg-white hover:shadow-sm dark:hover:bg-zinc-800"
                    aria-label="Следващ ден"
                  >
                    <ChevronRight className="size-4" strokeWidth={2} />
                  </Button>
                </div>
              </div>
            )}
          </div>

          <TabsContent value="schedule" className="mt-0 outline-none">
            <BentoCard className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-none dark:border-zinc-800 dark:bg-zinc-950">
              <div className="bg-background">
                <AgendaView
                  key={`${currentDate.toISOString()}-${refreshKey}-${activeMainTab}`}
                  refreshKey={refreshKey}
                  date={currentDate}
                  courtCount={COURT_COUNT}
                  mode={
                    activeMainTab === "recovery" || isRecoveryZone
                      ? "recovery"
                      : "courts"
                  }
                />
              </div>
            </BentoCard>
          </TabsContent>

          <TabsContent value="history" className="mt-0 outline-none">
            <ReservationHistory
              onViewInCalendar={handleViewInCalendar}
              mode={
                activeMainTab === "recovery" || isRecoveryZone
                  ? "recovery"
                  : "courts"
              }
            />
          </TabsContent>
        </Tabs>
      )}

      {/* Scheduler Dialogs */}
      <CreateEventDialog
        isOpen={isCreateDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onAddEvent={handleAddEvent}
      />
      <EditEventDialog
        isOpen={isEditDialogOpen}
        onClose={() => setEditDialogOpen(false)}
        event={selectedEvent}
        onUpdateEvent={handleUpdateEvent}
      />
      <AttendeesDialog
        isOpen={isAttendeesDialogOpen}
        onClose={closeAttendeesDialog}
        event={selectedEvent}
        onUpdateAttendees={handleUpdateAttendees}
        members={members as Member[]}
      />
      <CampManagerDialog
        isOpen={isCampManagerOpen}
        onClose={() => setCampManagerOpen(false)}
        event={selectedEvent}
        members={members as Member[]}
        onUpdateEvent={handleUpdateEvent}
        onUpdateAttendees={handleUpdateAttendees}
      />
      <MonthlyScheduleDialog
        isOpen={isMonthlyDialogOpen}
        onClose={() => setMonthlyDialogOpen(false)}
        onGenerate={handleGenerateMonthly}
      />
      {selectedEvent && (
        <BusinessTripManagerDialog
          open={isTripsDialogOpen}
          onOpenChange={setTripsDialogOpen}
          event={selectedEvent}
        />
      )}
      <EventStandingsDialog
        isOpen={isStandingsDialogOpen}
        onClose={() => setStandingsDialogOpen(false)}
        event={selectedEvent}
        onUpdateEvent={handleUpdateEvent}
      />

      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent className="flex max-h-[90dvh] sm:max-h-[85vh] w-[calc(100%-1.25rem)] sm:w-full sm:max-w-md flex-col gap-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white p-0 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
          {/* Fixed Sticky Header */}
          <div className="shrink-0 border-b border-zinc-100 bg-zinc-50/50 px-4 py-3 sm:px-5 sm:py-3.5 pr-10 dark:border-zinc-800 dark:bg-zinc-900/40">
            <AlertDialogTitle className="text-base sm:text-lg font-bold text-foreground">
              Наистина ли искате да изтриете това събитие?
            </AlertDialogTitle>
          </div>

          {/* Scrollable Body Container */}
          <div className="custom-scrollbar flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-4.5 min-h-0">
            <AlertDialogDescription className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
              Това действие не може да бъде отменено. Записът ще бъде премахнат
              окончателно от базата данни.
            </AlertDialogDescription>
          </div>

          {/* Fixed Sticky Footer */}
          <div className="shrink-0 flex items-center justify-end gap-2 border-t border-zinc-100 bg-zinc-50/80 px-4 py-2.5 sm:px-5 sm:py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <AlertDialogCancel className="h-9 rounded-xl border-zinc-200 px-4 text-xs font-semibold dark:border-zinc-800">
              Отказ
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="h-9 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
            >
              Изтрий
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

interface EventsListProps {
  eventsToShow: ScheduleEvent[];
  grouped: Record<string, ScheduleEvent[]>;
  totalEvents?: number;
  filterType: string;
  activeTab: string;
  members: Member[];
  membersMap: Record<string, Member>;
  openEditDialog: (event: ScheduleEvent) => void;
  openDeleteDialog: (id: string) => void;
  openAttendeesDialog: (event: ScheduleEvent) => void;
  onManageTrips: (event: ScheduleEvent) => void;
  onManageStandings: (event: ScheduleEvent) => void;
  onToggleCancel: (eventId: string, currentStatus: boolean) => void;
  onToggleNotParticipating: (eventId: string, currentStatus: boolean) => void;
  triggerPrint: (event: ScheduleEvent) => void;
  currentPage: number;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
}

function EventsList({
  eventsToShow,
  grouped,
  totalEvents,
  filterType,
  activeTab,
  members,
  membersMap,
  openEditDialog,
  openDeleteDialog,
  openAttendeesDialog,
  onManageTrips,
  onManageStandings,
  onToggleCancel,
  onToggleNotParticipating,
  triggerPrint,
  currentPage,
  setCurrentPage,
}: EventsListProps) {
  const finalTotalEvents = totalEvents ?? eventsToShow.length;

  if (finalTotalEvents === 0) {
    return (
      <BentoCard className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-200/80 bg-zinc-50/30 py-10 sm:py-14 text-center shadow-none dark:border-zinc-800 dark:bg-zinc-900/10">
        <div className="mb-4 flex size-14 sm:size-16 items-center justify-center rounded-full border border-zinc-200 bg-white transition-all hover:scale-105 dark:border-zinc-800 dark:bg-zinc-900">
          <CalendarDays
            className="size-6 sm:size-7 text-zinc-300 dark:text-zinc-600"
            strokeWidth={1.5}
          />
        </div>
        <h3 className="text-base sm:text-lg font-medium text-foreground">
          {filterType === "all"
            ? `Няма ${tabTranslations[activeTab]} събития`
            : `Няма ${tabTranslations[activeTab]} събития от тип "${eventTypeTranslations[filterType as ScheduleEventType]}"`}
        </h3>
        <p className="mt-1.5 max-w-sm leading-relaxed text-xs sm:text-sm font-light text-zinc-400">
          Можете да промените филтрите или да създадете ново събитие, за да
          започнете.
        </p>
      </BentoCard>
    );
  }

  return (
    <div className="space-y-12">
      <div className="space-y-10">
        {Object.entries(grouped).map(([month, monthEvents]) => (
          <div key={month} className="space-y-8">
            <div className="flex items-center gap-6 px-1">
              <h2 className="shrink-0 text-[11px] font-medium tracking-[0.4em] text-zinc-600 uppercase dark:text-zinc-400">
                {month}
              </h2>
              <div className="h-px w-full bg-zinc-100 dark:bg-zinc-900"></div>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {(monthEvents as ScheduleEvent[]).map((event: ScheduleEvent) => (
                <EventListItem
                  key={event.id}
                  event={event}
                  members={members}
                  membersMap={membersMap}
                  onEdit={openEditDialog}
                  onDelete={openDeleteDialog}
                  onManageAttendees={openAttendeesDialog}
                  onManageTrips={onManageTrips}
                  onManageStandings={onManageStandings}
                  onToggleCancel={onToggleCancel}
                  onToggleNotParticipating={onToggleNotParticipating}
                  onPrint={triggerPrint}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {activeTab === "past" && finalTotalEvents > EVENTS_PER_PAGE && (
        <div className="mx-auto mt-16 flex w-fit items-center justify-center gap-8 rounded-2xl border border-zinc-100 bg-white p-2 shadow-none dark:border-zinc-900 dark:bg-zinc-950">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
            disabled={currentPage === 1}
            aria-label="Предишна страница"
            className="size-12 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900"
          >
            <ChevronLeft className="size-5" strokeWidth={1.5} />
          </Button>
          <span className="px-4 text-[11px] font-medium tracking-widest text-zinc-600 uppercase dark:text-zinc-400">
            Страница {currentPage}{" "}
            <span className="mx-4 text-zinc-200 dark:text-zinc-800">/</span>{" "}
            {Math.ceil(finalTotalEvents / EVENTS_PER_PAGE)}
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCurrentPage((prev) => prev + 1)}
            disabled={currentPage * EVENTS_PER_PAGE >= finalTotalEvents}
            aria-label="Следваща страница"
            className="size-12 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900"
          >
            <ChevronRight className="size-5" strokeWidth={1.5} />
          </Button>
        </div>
      )}
    </div>
  );
}
