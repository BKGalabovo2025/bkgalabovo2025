import { ArrowLeft, Calendar, FileText, MapPin, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";

export const dynamic = "force-dynamic";

interface ScheduleEventDoc {
  id: string;
  title?: string;
  type?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  description?: string;
  isCancelled?: boolean;
  clubNotParticipating?: boolean;
  attendees?: Array<{
    memberId?: string;
    name?: string;
    attended?: boolean;
    paymentStatus?: string;
  }>;
  standingsAttachments?: Array<{
    id?: string;
    name?: string;
    url?: string;
  }>;
}

interface LinkedTrip {
  id: string;
  title?: string;
  orderNumber?: number;
}

async function getEventAndTrips(id: string): Promise<{
  event: ScheduleEventDoc | null;
  trips: LinkedTrip[];
}> {
  try {
    const db = getAdminDb();
    const doc = await db.collection("events").doc(id).get();
    if (!doc.exists) return { event: null, trips: [] };
    const event = serializeFirestoreData({
      id: doc.id,
      ...doc.data(),
    }) as ScheduleEventDoc;

    const tripsSnap = await db
      .collection("business_trips")
      .where("eventId", "==", id)
      .get();
    const trips = tripsSnap.docs.map((d) => ({
      id: d.id,
      title: d.data().title as string | undefined,
      orderNumber: d.data().orderNumber as number | undefined,
    }));
    return { event, trips };
  } catch (err) {
    console.error("Error loading schedule event:", err);
    return { event: null, trips: [] };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { event } = await getEventAndTrips(id);
  return {
    title: event?.title
      ? `${event.title} | График - БК Гълъбово`
      : "Събитие | График - БК Гълъбово",
  };
}

export default async function ScheduleEventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { event, trips } = await getEventAndTrips(id);
  if (!event) notFound();

  const attended = (event.attendees || []).filter((a) => a.attended);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild className="rounded-xl">
          <Link href="/schedule">
            <ArrowLeft className="mr-2 size-4" />
            Назад към Графика
          </Link>
        </Button>
        <Badge variant="outline" className="font-mono text-xs">
          ID: {event.id}
        </Badge>
      </div>

      <Card className="border-border">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {event.type && <Badge variant="secondary">{event.type}</Badge>}
            {event.isCancelled && <Badge variant="destructive">Отменено</Badge>}
            {event.clubNotParticipating && (
              <Badge variant="outline">Без участие на клуба</Badge>
            )}
          </div>
          <CardTitle className="text-xl sm:text-2xl">
            {event.title || "Събитие без заглавие"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Calendar className="size-4 text-primary" />
              <span>
                {event.startDate
                  ? new Date(event.startDate).toLocaleString("bg-BG", {
                      timeZone: "Europe/Sofia",
                    })
                  : "—"}
                {event.endDate && event.endDate !== event.startDate
                  ? ` – ${new Date(event.endDate).toLocaleString("bg-BG", {
                      timeZone: "Europe/Sofia",
                    })}`
                  : ""}
              </span>
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <MapPin className="size-4 text-primary" />
              <span>{event.location || "Не е посочено място"}</span>
            </div>
          </div>

          {event.description && (
            <p className="rounded-xl border border-border bg-muted/40 p-3 text-foreground/90 whitespace-pre-wrap">
              {event.description}
            </p>
          )}
        </CardContent>
      </Card>

      {trips.length > 0 && (
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Свързани командировки</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {trips.map((trip) => (
              <Button
                key={trip.id}
                variant="outline"
                size="sm"
                asChild
                className="rounded-xl"
              >
                <Link href={`/accounting/trips/${trip.id}`}>
                  Командировка № {trip.orderNumber || "—"}:{" "}
                  {trip.title || trip.id}
                </Link>
              </Button>
            ))}
          </CardContent>
        </Card>
      )}

      {event.standingsAttachments && event.standingsAttachments.length > 0 && (
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-4 text-primary" />
              Качени класирания и протоколи
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {event.standingsAttachments.map((att, idx) => (
              <div
                key={att.id || idx}
                className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm"
              >
                <span className="truncate">{att.name || "Документ"}</span>
                {att.url && (
                  <a
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-3 shrink-0 text-xs font-semibold text-primary hover:underline"
                  >
                    Отвори
                  </a>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="border-border">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" />
            Присъстващи ({attended.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {attended.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Няма отбелязани присъстващи.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {attended.map((a, idx) => (
                <Link
                  key={`${a.memberId || "guest"}-${idx}`}
                  href={a.memberId ? `/members/${a.memberId}/attendance` : "#"}
                  className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm transition-colors hover:bg-muted"
                >
                  <span className="truncate font-medium">
                    {a.name || a.memberId || "Участник"}
                  </span>
                  <Badge
                    variant={
                      a.paymentStatus === "paid" ? "default" : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {a.paymentStatus === "paid" ? "Платено" : "Неплатено"}
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
