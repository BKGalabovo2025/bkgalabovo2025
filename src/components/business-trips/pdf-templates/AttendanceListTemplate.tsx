"use client";
/* eslint-disable react/forbid-dom-props */
/* eslint-disable @next/next/no-img-element */

import React from "react";

import { getSiteConfig } from "@/config/sites";
import { formatOrgName } from "@/lib/business-trip-protocol";
import { BusinessTrip } from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";

import { PAGE_A4_PAGE } from "./pdf-formatters";

export interface AttendanceListTemplatePerson {
  name: string;
  role: string;
  ovKey: string;
  member?: Member;
}

interface AttendanceListTemplateProps {
  trip: BusinessTrip;
  event?: ScheduleEvent;
  allPeople: AttendanceListTemplatePerson[];
  coachName: string;
  coachRole: string;
  coach?: Member;
  attendanceNum: string | number;
  orderNum: string | number;
  orderDate: string;
  isSameDay: boolean;
  fmtDate: (d?: string) => string;
  destCity: string;
  totalPeople: number;
  effectiveCoachSig?: string;
  idSuffix: string;
  site: ReturnType<typeof getSiteConfig>;
}

export function AttendanceListTemplate({
  trip,
  event,
  allPeople,
  coachName,
  coachRole,
  coach,
  attendanceNum,
  orderNum,
  orderDate,
  isSameDay,
  fmtDate,
  destCity,
  totalPeople,
  effectiveCoachSig,
  idSuffix,
  site,
}: AttendanceListTemplateProps) {
  const otherAthletes = allPeople.filter(
    (p) =>
      p.ovKey !== "coach" &&
      !p.role.includes("Треньор") &&
      !p.role.includes("Ръководител")
  );
  const athletes = trip.coachIsAthlete
    ? [
        {
          name: `${coachName} (${coachRole.toLowerCase()})`,
          role: coachRole,
          ovKey: "coach",
          member: coach,
        },
        ...otherAthletes,
      ]
    : otherAthletes;
  const isTwoCols = athletes.length > 7;

  return (
    <div
      id={`pdf-attendance-template${idSuffix}`}
      className="pdf-page bg-white text-black"
      style={PAGE_A4_PAGE}
    >
      <div>
        {/* Хедър с лого и данни за клуба */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "2px solid #000",
            paddingBottom: "8pt",
            marginBottom: "10pt",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10pt" }}>
            <img
              src="/icons/LOGO.jpg"
              alt="Logo"
              style={{ height: "40pt", objectFit: "contain" }}
            />
            <div>
              <p
                style={{
                  fontWeight: "700",
                  fontSize: "13pt",
                  margin: 0,
                  color: "#000",
                }}
              >
                {formatOrgName(site.shortName, true)}
              </p>
              {site.bulstat && (
                <p
                  style={{
                    fontSize: "8.5pt",
                    margin: "2pt 0 0 0",
                    color: "#000",
                  }}
                >
                  БУЛСТАТ: {site.bulstat} | {site.contact.address}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Заглавие на списъка */}
        <div style={{ textAlign: "center", marginBottom: "8pt" }}>
          <p
            style={{
              fontWeight: "800",
              fontSize: "12.5pt",
              letterSpacing: "2px",
              margin: 0,
              color: "#000",
            }}
          >
            С П И С Ъ К № {attendanceNum}
          </p>
          <p
            style={{
              fontSize: "10.5pt",
              marginTop: "2pt",
              marginBottom: 0,
              color: "#000",
              fontWeight: "600",
            }}
          >
            на състезателите от {formatOrgName(site.shortName, true)}
          </p>
          <p
            style={{
              fontSize: "8.5pt",
              marginTop: "2pt",
              marginBottom: 0,
              color: "#000",
            }}
          >
            към Нареждане за командировка № {orderNum} от {orderDate} г.
          </p>
          <p
            style={{
              fontSize: "9.5pt",
              marginTop: "2pt",
              marginBottom: 0,
              color: "#000",
            }}
          >
            участници на{" "}
            <strong style={{ color: "#000" }}>
              {event?.title || trip.title}
            </strong>
          </p>
          <p
            style={{
              fontSize: "9pt",
              marginTop: "2pt",
              marginBottom: 0,
              color: "#000",
            }}
          >
            {isSameDay
              ? `${fmtDate(trip.startDate)} г.`
              : `${fmtDate(trip.startDate)} г. - ${fmtDate(trip.endDate)} г.`}{" "}
            — {destCity}
          </p>
        </div>

        {/* Организатор и клуб домакин */}
        <div
          style={{
            marginBottom: "8pt",
            fontSize: "9pt",
            lineHeight: "1.35",
          }}
        >
          <p style={{ margin: "1.5pt 0" }}>
            <strong>Организатор:</strong>{" "}
            {trip.organizer ||
              "..............................................."}
          </p>
          <p style={{ margin: "1.5pt 0" }}>
            <strong>Клуб домакин:</strong>{" "}
            {trip.hostClub || "..............................................."}
          </p>
        </div>

        {/* Подзаглавие Списък на участниците */}
        <p
          style={{
            fontWeight: "700",
            fontSize: "9.5pt",
            margin: "0 0 4pt 0",
            color: "#000",
          }}
        >
          СПИСЪК НА УЧАСТНИЦИТЕ
        </p>

        {/* Списък със състезатели */}
        {isTwoCols ? (
          <div
            style={{
              marginBottom: "8pt",
              fontSize: athletes.length > 12 ? "8pt" : "9pt",
              lineHeight: "1.3",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              columnGap: "24pt",
              alignItems: "start",
            }}
          >
            <div>
              {athletes.slice(0, Math.ceil(athletes.length / 2)).map((p, i) => (
                <p
                  key={i}
                  style={{
                    margin: athletes.length > 14 ? "0.5pt 0" : "1pt 0",
                  }}
                >
                  {i + 1}. {p.name}
                </p>
              ))}
            </div>
            <div>
              {athletes.slice(Math.ceil(athletes.length / 2)).map((p, i) => {
                const num = Math.ceil(athletes.length / 2) + i + 1;
                return (
                  <p
                    key={num}
                    style={{
                      margin: athletes.length > 14 ? "0.5pt 0" : "1pt 0",
                    }}
                  >
                    {num}. {p.name}
                  </p>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            style={{
              marginBottom: "8pt",
              fontSize: "9pt",
              lineHeight: "1.3",
            }}
          >
            {athletes.map((p, i) => (
              <p key={i} style={{ margin: "1.5pt 0" }}>
                {i + 1}. {p.name}
              </p>
            ))}
          </div>
        )}

        {/* Удостоверение от ръководителя */}
        <div style={{ marginBottom: "10pt", fontSize: "9.5pt" }}>
          <p
            style={{
              fontWeight: "700",
              fontSize: "9.5pt",
              margin: "0 0 4pt 0",
              color: "#000",
            }}
          >
            УДОСТОВЕРЕНИЕ ОТ РЪКОВОДИТЕЛЯ НА ГРУПАТА
          </p>
          <p style={{ margin: "2pt 0" }}>
            Общ брой присъствали лица: <strong>{totalPeople}</strong>
          </p>
          <p style={{ margin: "2pt 0" }}>от които:</p>
          <ul style={{ margin: "2pt 0 2pt 18pt", padding: 0 }}>
            {(() => {
              const coachesCount = allPeople.filter(
                (p) =>
                  p.role.includes("Треньор") || p.role.includes("Ръководител")
              ).length;
              return (
                <>
                  <li style={{ margin: "1pt 0" }}>
                    Треньорски състав / Ръководители:{" "}
                    <strong>{coachesCount}</strong>
                    {trip.coachIsAthlete
                      ? " (играещ ръководител — включен и като състезател)"
                      : ""}
                  </li>
                  <li style={{ margin: "1pt 0" }}>
                    {trip.coachIsAthlete ? (
                      <>
                        Други състезатели:{" "}
                        <strong>{otherAthletes.length}</strong> (общо{" "}
                        {athletes.length} състезатели вкл. играещия ръководител)
                      </>
                    ) : (
                      <>
                        Състезатели: <strong>{athletes.length}</strong>
                      </>
                    )}
                  </li>
                </>
              );
            })()}
          </ul>
        </div>
      </div>

      {/* Подписи в долната част */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: "auto",
          paddingTop: "8pt",
          fontSize: "9pt",
        }}
      >
        <div>
          <p style={{ margin: "0 0 2pt 0" }}>
            Дата: {fmtDate(trip.startDate || trip.endDate)} г.
          </p>
          <p style={{ margin: 0 }}>гр. Гълъбово</p>
          <div style={{ marginTop: "6pt" }}>
            <p style={{ margin: "0 0 2pt 0", fontWeight: "600" }}>
              Ръководител на групата / Треньор:
            </p>
            <p style={{ margin: "0 0 6pt 0" }}>Име и фамилия: {coachName}</p>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <span style={{ marginRight: "8pt" }}>Подпис:</span>
              {effectiveCoachSig ? (
                <img
                  src={effectiveCoachSig}
                  alt="signature"
                  style={{ height: "28pt", objectFit: "contain" }}
                />
              ) : (
                <span style={{ color: "#000" }}>
                  ..................................
                </span>
              )}
            </div>
          </div>
        </div>

        <div
          style={{
            width: "250pt",
            borderLeft: "2px dashed #000",
            paddingLeft: "16pt",
          }}
        >
          <p style={{ margin: "0 0 6pt 0", fontWeight: "600" }}>
            Главен съдия / Клуб Домакин / или Организатор:
          </p>
          <p style={{ margin: "0 0 6pt 0" }}>
            Дата: {fmtDate(trip.startDate || trip.endDate)} г.
          </p>
          <p style={{ margin: "0 0 12pt 0" }}>
            Подпис: ............................................
          </p>
          <p style={{ margin: "0 0 3pt 0" }}>
            Печат: ............................................
          </p>
          <p
            style={{
              margin: 0,
              fontSize: "7.5pt",
              color: "#000",
              lineHeight: "1.2",
            }}
          >
            (печат се поставя само ако се подписва от{" "}
            {trip.hostClub || "клуба домакин"} или представител на{" "}
            {trip.organizer || "организацията"}. При подпис от гл.съдия - печат
            не се изисква.)
          </p>
        </div>
      </div>
    </div>
  );
}
