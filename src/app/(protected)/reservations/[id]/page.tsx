import { ArrowLeft, Calendar, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPrice } from "@/lib/currency";
import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";

export const dynamic = "force-dynamic";

interface ReservationDoc {
  id: string;
  clientName?: string;
  clientPhone?: string;
  courtId?: string;
  sessionId?: string;
  serviceName?: string;
  startTime?: string;
  endTime?: string;
  status?: string;
  price?: number;
  notes?: string;
  siteId?: string;
}

async function getReservation(id: string): Promise<ReservationDoc | null> {
  try {
    const db = getAdminDb();
    const doc = await db.collection("reservations").doc(id).get();
    if (!doc.exists) return null;
    return serializeFirestoreData({
      id: doc.id,
      ...doc.data(),
    }) as ReservationDoc;
  } catch (err) {
    console.error("Error loading reservation:", err);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const reservation = await getReservation(id);
  return {
    title: reservation?.clientName
      ? `Резервация: ${reservation.clientName} | БК Гълъбово`
      : "Резервация | БК Гълъбово",
  };
}

export default async function ReservationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const reservation = await getReservation(id);
  if (!reservation) notFound();

  const backHref = reservation.courtId
    ? "/schedule/courts"
    : "/schedule/recovery";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild className="rounded-xl">
          <Link href={backHref}>
            <ArrowLeft className="mr-2 size-4" />
            Назад към Графика
          </Link>
        </Button>
        <Badge variant="outline" className="font-mono text-xs">
          ID: {reservation.id}
        </Badge>
      </div>

      <Card className="border-border">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {reservation.courtId ? "Корт" : "Възстановяване"}
              </Badge>
              {reservation.status && (
                <Badge variant="outline">{reservation.status}</Badge>
              )}
            </div>
            <CardTitle className="text-xl sm:text-2xl">
              {reservation.clientName || "Резервация"}
            </CardTitle>
            {reservation.serviceName && (
              <p className="text-sm text-muted-foreground">
                {reservation.serviceName}
              </p>
            )}
          </div>
          {typeof reservation.price === "number" && (
            <p className="text-xl font-bold text-foreground">
              {formatPrice(reservation.price)}
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 p-3">
              <Calendar className="size-4 text-primary" />
              <span>
                {reservation.startTime
                  ? new Date(reservation.startTime).toLocaleDateString(
                      "bg-BG",
                      {
                        timeZone: "Europe/Sofia",
                      }
                    )
                  : "—"}
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 p-3">
              <Clock className="size-4 text-primary" />
              <span>
                {reservation.startTime
                  ? new Date(reservation.startTime).toLocaleTimeString(
                      "bg-BG",
                      {
                        timeZone: "Europe/Sofia",
                        hour: "2-digit",
                        minute: "2-digit",
                      }
                    )
                  : "—"}
                {reservation.endTime
                  ? ` – ${new Date(reservation.endTime).toLocaleTimeString(
                      "bg-BG",
                      {
                        timeZone: "Europe/Sofia",
                        hour: "2-digit",
                        minute: "2-digit",
                      }
                    )}`
                  : ""}
              </span>
            </div>
          </div>

          {reservation.clientPhone && (
            <p className="text-muted-foreground">
              Телефон:{" "}
              <strong className="text-foreground">
                {reservation.clientPhone}
              </strong>
            </p>
          )}

          {reservation.notes && (
            <p className="rounded-xl border border-border bg-muted/30 p-3 text-foreground/90 whitespace-pre-wrap">
              {reservation.notes}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
