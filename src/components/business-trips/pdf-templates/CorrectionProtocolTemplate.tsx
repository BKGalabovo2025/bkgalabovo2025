"use client";
/* eslint-disable react/forbid-dom-props */
/* eslint-disable @next/next/no-img-element */

import React from "react";

import { getSiteConfig } from "@/config/sites";
import type { calculateTripEarlyReturnCorrection } from "@/lib/business-trip-calc";
import { formatOrgName } from "@/lib/business-trip-protocol";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";

import type { AttendanceListTemplatePerson } from "./AttendanceListTemplate";
import { eurToBgn, PAGE_A4_PAGE, roundEUR, TD, TH } from "./pdf-formatters";

export interface CorrectionPersonCalc {
  pDays: number;
  pNights: number;
  isNoStay: boolean;
  pPerDiemRateEUR: number;
  pPerDiemRateBGN: number;
  pDiemEURpp: number;
  pDiemBGNpp: number;
  pAcomEURpp: number;
  pAcomBGNpp: number;
  personTransportEUR: number;
  personTransportBGN: number;
  personTotalEUR: number;
  personTotalBGN: number;
}

interface CorrectionProtocolTemplateProps {
  trip: BusinessTrip;
  event?: ScheduleEvent;
  site: ReturnType<typeof getSiteConfig>;
  idSuffix: string;
  earlyCorrection: ReturnType<typeof calculateTripEarlyReturnCorrection>;
  correctionNum: string | number;
  orderNum: string | number;
  orderDate: string;
  decisionNum: string;
  protocolNum: string | number;
  reportNum: string | number;
  statementNum: string | number;
  fuelNum: string | number;
  formatDecisionWithDate: (rawDecision?: string | null) => string;
  fmtDate: (d?: string) => string;
  destCity: string;
  isDailyCommute: boolean;
  hasPerDiem: boolean;
  hasFuel: boolean;
  accomExpenses: TripExpense[];
  actualAccomTotalEUR: number;
  allPeople: AttendanceListTemplatePerson[];
  allPersonCalcs: CorrectionPersonCalc[];
  coachName: string;
  effectiveCoachSig?: string;
  effectiveChairmanSig?: string;
  mol: string;
}

export function CorrectionProtocolTemplate({
  trip,
  event,
  site,
  idSuffix,
  earlyCorrection,
  correctionNum,
  orderNum,
  orderDate,
  decisionNum,
  protocolNum,
  reportNum,
  statementNum,
  fuelNum,
  formatDecisionWithDate,
  fmtDate,
  destCity,
  isDailyCommute,
  hasPerDiem,
  hasFuel,
  accomExpenses,
  actualAccomTotalEUR,
  allPeople,
  allPersonCalcs,
  coachName,
  effectiveCoachSig,
  effectiveChairmanSig,
  mol,
}: CorrectionProtocolTemplateProps) {
  if (!earlyCorrection.hasCorrection) return null;
  return (
    <div
      id={`pdf-correction-protocol-template${idSuffix}`}
      className="pdf-page bg-white text-black"
      style={PAGE_A4_PAGE}
    >
      <div>
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            borderBottom: "1.5px solid #000",
            paddingBottom: "6pt",
            marginBottom: "8pt",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8pt" }}>
            <img
              src="/icons/LOGO.jpg"
              alt="Logo"
              style={{ height: "34pt", objectFit: "contain" }}
            />
            <div>
              <p
                style={{
                  fontWeight: "700",
                  fontSize: "10.5pt",
                  margin: 0,
                  color: "#000",
                }}
              >
                {formatOrgName(site.shortName, true)}
              </p>
              {site.bulstat && (
                <p
                  style={{
                    fontSize: "7.5pt",
                    margin: "1pt 0 0 0",
                    color: "#000",
                  }}
                >
                  БУЛСТАТ: {site.bulstat} | {site.contact.address}
                </p>
              )}
            </div>
          </div>
          <div
            style={{
              textAlign: "right",
              fontSize: "7.5pt",
              color: "#000",
              lineHeight: 1.35,
            }}
          >
            <p style={{ margin: 0 }}>
              Нареждане № <strong>{orderNum}</strong> / {orderDate} г.
            </p>
            {formatDecisionWithDate(decisionNum) && (
              <p style={{ margin: 0 }}>
                Решение на УС {formatDecisionWithDate(decisionNum)}
              </p>
            )}
            <p style={{ margin: 0 }}>
              Доклад № <strong>{reportNum}</strong> | Ведомост №{" "}
              <strong>{statementNum}</strong>
            </p>
          </div>
        </div>

        {/* Title */}
        <div style={{ textAlign: "center", marginBottom: "8pt" }}>
          <p
            style={{
              fontWeight: "800",
              fontSize: "12pt",
              letterSpacing: "1.5px",
              margin: 0,
              color: "#000",
            }}
          >
            КОНСТАТИВЕН ПРОТОКОЛ № {correctionNum}
          </p>
          <p
            style={{
              fontSize: "8.5pt",
              fontWeight: "600",
              margin: "2pt 0 0 0",
              color: "#000",
            }}
          >
            за предсрочно приключване на командировка и корекция на разходите
          </p>
          <p
            style={{
              fontSize: "8pt",
              margin: "3pt 0 0 0",
              color: "#000",
            }}
          >
            гр. Гълъбово, {fmtDate(trip.endDate)} г.
          </p>
        </div>

        {/* Grounds */}
        <p
          style={{
            fontSize: "8.5pt",
            lineHeight: 1.4,
            textAlign: "justify",
            margin: "0 0 8pt 0",
            color: "#000",
          }}
        >
          Днес, {fmtDate(trip.endDate)} г., на основание Нареждане за
          командировка № {orderNum} от {orderDate} г., Протокол № {protocolNum}{" "}
          и Решение на Управителния съвет{" "}
          {formatDecisionWithDate(decisionNum) || `№ ${decisionNum}`}, във
          връзка с представения Доклад за извършената работа № {reportNum} и
          официалните резултати от спортна проява{" "}
          <strong>„{event?.title || trip.title}“</strong> в {destCity}, се
          констатира следната промяна между предварително планираните и реално
          отчетените параметри на командировката:
        </p>

        {/* Summary box */}
        <div
          style={{
            border: "1px solid #000",
            padding: "6pt 8pt",
            marginBottom: "8pt",
            backgroundColor: "#f8fafc",
            fontSize: "8pt",
            lineHeight: 1.4,
          }}
        >
          <p style={{ margin: "0 0 2pt 0" }}>
            • <strong>Продължителност:</strong> Планирани{" "}
            <strong>{earlyCorrection.plannedDays}</strong> дни (от{" "}
            {fmtDate(trip.startDate)} г. до {fmtDate(trip.endDate)} г.) → Реално
            отчетени <strong>{earlyCorrection.actualDays}</strong>{" "}
            {earlyCorrection.actualDays === 1 ? "ден" : "дни"} (причина:
            предсрочно приключване / отпадане от турнира съгласно Доклад №{" "}
            {reportNum}).
          </p>
          {isDailyCommute && earlyCorrection.plannedTripsCount > 0 && (
            <p style={{ margin: "0 0 2pt 0" }}>
              • <strong>Ежедневно пътуване (курсове и пробег):</strong>{" "}
              Планирани <strong>{earlyCorrection.plannedTripsCount}</strong>{" "}
              курса ({earlyCorrection.plannedDistKm} км) → Реално осъществени{" "}
              <strong>{earlyCorrection.actualTripsCount}</strong>{" "}
              {earlyCorrection.actualTripsCount === 1 ? "курс" : "курса"} (
              {earlyCorrection.actualDistKm} км), разлика:{" "}
              <strong>
                {earlyCorrection.tripsDiff > 0 ? "-" : ""}
                {Math.abs(earlyCorrection.tripsDiff)}
              </strong>{" "}
              {Math.abs(earlyCorrection.tripsDiff) === 1 ? "курс" : "курса"} /{" "}
              <strong>
                {earlyCorrection.distDiffKm > 0 ? "-" : ""}
                {Math.abs(earlyCorrection.distDiffKm)} км
              </strong>
              .
            </p>
          )}
          {earlyCorrection.plannedNights > 0 && (
            <p style={{ margin: "0 0 2pt 0" }}>
              • <strong>Нощувки и фактури за настаняване:</strong> Планирани по
              Решение/Нареждане до{" "}
              <strong>{earlyCorrection.plannedNights}</strong>{" "}
              {earlyCorrection.plannedNights === 1 ? "нощувка" : "нощувки"} →
              Реално осъществени <strong>{earlyCorrection.actualNights}</strong>{" "}
              {earlyCorrection.actualNights === 1 ? "нощувка" : "нощувки"}
              {accomExpenses.length > 0 && (
                <>
                  {" "}
                  (отчетени с{" "}
                  {accomExpenses
                    .map(
                      (e) =>
                        `фактура № ${e.documentNumber || "—"}${e.documentDate ? ` / ${fmtDate(e.documentDate)} г.` : ""}${e.stayDate ? ` за ${e.stayDate}` : ""} (€${e.amountEUR.toFixed(2)})`
                    )
                    .join("; ")}
                  )
                </>
              )}
              {earlyCorrection.nightsDiff > 0 &&
                `; разлика: -${earlyCorrection.nightsDiff} ${earlyCorrection.nightsDiff === 1 ? "нощувка" : "нощувки"} (неизползвана и нефактурирана поради предсрочното приключване)`}
              .
            </p>
          )}
          <p style={{ margin: 0 }}>
            • <strong>Финансов ефект върху дневните пари:</strong> Планирани €
            {earlyCorrection.plannedPerDiemTotalEUR.toFixed(2)} (
            {eurToBgn(earlyCorrection.plannedPerDiemTotalEUR).toFixed(2)} лв.) →
            Окончателно изплатени по Ведомост № {statementNum}: €
            {earlyCorrection.actualPerDiemTotalEUR.toFixed(2)} (
            {eurToBgn(earlyCorrection.actualPerDiemTotalEUR).toFixed(2)} лв.).
          </p>
        </div>

        {/* Comparative Table */}
        <p
          style={{
            fontWeight: "700",
            fontSize: "8.5pt",
            margin: "0 0 4pt 0",
            color: "#000",
          }}
        >
          Сравнителна таблица на разходите по лица (План – Отчет – Разлика):
        </p>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "7.5pt",
            marginBottom: "8pt",
          }}
        >
          <thead>
            <tr>
              <th style={{ ...TH, width: "20pt" }}>№</th>
              <th style={{ ...TH, textAlign: "left" }}>Име и фамилия</th>
              <th style={{ ...TH, width: "65pt" }}>Длъжност</th>
              <th style={{ ...TH, width: "75pt" }}>План (EUR)</th>
              <th style={{ ...TH, width: "75pt" }}>Отчет (EUR)</th>
              <th style={{ ...TH, width: "80pt" }}>
                Разлика / Неизплатено (EUR)
              </th>
            </tr>
          </thead>
          <tbody>
            {allPeople.map((p, idx) => {
              const calc = allPersonCalcs[idx];
              const plannedPersonDiemEUR = hasPerDiem
                ? roundEUR(calc.pPerDiemRateEUR * earlyCorrection.plannedDays)
                : 0;
              const actualPersonDiemEUR = calc.pDiemEURpp;
              const diffPersonDiemEUR = roundEUR(
                plannedPersonDiemEUR - actualPersonDiemEUR
              );
              return (
                <tr key={`corr_${p.ovKey}_${idx}`}>
                  <td style={{ ...TD, textAlign: "center" }}>{idx + 1}</td>
                  <td style={TD}>{p.name}</td>
                  <td style={{ ...TD, textAlign: "center" }}>{p.role}</td>
                  <td style={{ ...TD, textAlign: "right" }}>
                    {earlyCorrection.plannedDays} дн. × €
                    {calc.pPerDiemRateEUR.toFixed(2)} = €
                    {plannedPersonDiemEUR.toFixed(2)}
                  </td>
                  <td style={{ ...TD, textAlign: "right" }}>
                    {calc.pDays} дн. × €{calc.pPerDiemRateEUR.toFixed(2)} = €
                    {actualPersonDiemEUR.toFixed(2)}
                  </td>
                  <td
                    style={{
                      ...TD,
                      textAlign: "right",
                      fontWeight: "600",
                    }}
                  >
                    €{diffPersonDiemEUR.toFixed(2)} (
                    {eurToBgn(diffPersonDiemEUR).toFixed(2)} лв.)
                  </td>
                </tr>
              );
            })}
            <tr style={{ backgroundColor: "#f1f5f9", fontWeight: "700" }}>
              <td colSpan={3} style={{ ...TD, textAlign: "right" }}>
                ОБЩО ДНЕВНИ ПАРИ:
              </td>
              <td style={{ ...TD, textAlign: "right" }}>
                €{earlyCorrection.plannedPerDiemTotalEUR.toFixed(2)}
              </td>
              <td style={{ ...TD, textAlign: "right" }}>
                €{earlyCorrection.actualPerDiemTotalEUR.toFixed(2)}
              </td>
              <td style={{ ...TD, textAlign: "right" }}>
                €{earlyCorrection.perDiemDiffEUR.toFixed(2)} (
                {eurToBgn(earlyCorrection.perDiemDiffEUR).toFixed(2)} лв.)
              </td>
            </tr>
          </tbody>
        </table>

        {/* Accounting conclusion */}
        <p
          style={{
            fontSize: "8.2pt",
            lineHeight: 1.4,
            textAlign: "justify",
            margin: "0 0 8pt 0",
            color: "#000",
          }}
        >
          <strong>Счетоводно заключение:</strong> Окончателната Финансова
          ведомост № {statementNum}
          {hasFuel ? ` и Пътният лист (отчет за гориво) № ${fuelNum}` : ""} са
          съставени и осчетоводени единствено за реално отчетените{" "}
          {earlyCorrection.actualDays}{" "}
          {earlyCorrection.actualDays === 1 ? "ден" : "дни"}
          {isDailyCommute && earlyCorrection.actualTripsCount > 0
            ? ` (${earlyCorrection.actualTripsCount} ${earlyCorrection.actualTripsCount === 1 ? "курс" : "курса"} / ${earlyCorrection.actualDistKm} км)`
            : ""}
          {earlyCorrection.plannedNights > 0
            ? `. За настаняване се признават единствено реално ползваните ${earlyCorrection.actualNights} ${earlyCorrection.actualNights === 1 ? "нощувка" : "нощувки"} (€${actualAccomTotalEUR.toFixed(2)} / ${eurToBgn(actualAccomTotalEUR).toFixed(2)} лв.) съгласно представените разходооправдателни документи, вместо планираните до ${earlyCorrection.plannedNights} ${earlyCorrection.plannedNights === 1 ? "нощувка" : "нощувки"}`
            : ""}
          . Разликата в дневните пари в размер на{" "}
          <strong>
            €{earlyCorrection.perDiemDiffEUR.toFixed(2)} (
            {eurToBgn(earlyCorrection.perDiemDiffEUR).toFixed(2)} лв.)
          </strong>{" "}
          не е изплатена на командированите лица (или при предоставен
          предварителен аванс е възстановена в касата на клуба). Настоящият
          протокол е неразделна част от отчетната документация към{" "}
          счетоводството.
        </p>
      </div>

      {/* Signatures */}
      <div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: "12pt",
            marginTop: "12pt",
            paddingTop: "8pt",
            borderTop: "1px solid #000",
          }}
        >
          <div style={{ textAlign: "center", width: "32%" }}>
            <p
              style={{
                fontSize: "7.5pt",
                fontWeight: "700",
                margin: "0 0 4pt 0",
              }}
            >
              Съставил (Треньор / Ръководител):
            </p>
            <div
              style={{
                height: "28pt",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
              }}
            >
              {effectiveCoachSig ? (
                <img
                  src={effectiveCoachSig}
                  alt="signature"
                  style={{
                    height: "24pt",
                    objectFit: "contain",
                    backgroundColor: "transparent",
                    opacity: 0.82,
                  }}
                />
              ) : (
                <span style={{ fontSize: "7.5pt" }}>
                  ..................................
                </span>
              )}
            </div>
            <p style={{ fontSize: "7pt", margin: "2pt 0 0 0" }}>
              / {coachName} /
            </p>
          </div>

          <div style={{ textAlign: "center", width: "32%" }}>
            <p
              style={{
                fontSize: "7.5pt",
                fontWeight: "700",
                margin: "0 0 4pt 0",
              }}
            >
              Утвърдил (Председател на УС):
            </p>
            <div
              style={{
                height: "28pt",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
              }}
            >
              {effectiveChairmanSig ? (
                <img
                  src={effectiveChairmanSig}
                  alt="signature"
                  style={{
                    height: "24pt",
                    objectFit: "contain",
                    backgroundColor: "transparent",
                    opacity: 0.82,
                  }}
                />
              ) : (
                <span style={{ fontSize: "7.5pt" }}>
                  ..................................
                </span>
              )}
            </div>
            <p style={{ fontSize: "7pt", margin: "2pt 0 0 0" }}>/ {mol} /</p>
          </div>

          <div style={{ textAlign: "center", width: "32%" }}>
            <p
              style={{
                fontSize: "7.5pt",
                fontWeight: "700",
                margin: "0 0 4pt 0",
              }}
            >
              Приел (Счетоводител / Касиер):
            </p>
            <div
              style={{
                height: "28pt",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
              }}
            >
              <span style={{ fontSize: "7.5pt" }}>
                ..................................
              </span>
            </div>
            <p style={{ fontSize: "7pt", margin: "2pt 0 0 0" }}>
              / .................................. /
            </p>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "6.5pt",
            color: "#333",
            marginTop: "6pt",
            borderTop: "0.5px solid #ccc",
            paddingTop: "3pt",
          }}
        >
          <span>
            {trip.title} — {site.shortName}
          </span>
          <span>Констативен протокол № {correctionNum}</span>
        </div>
      </div>
    </div>
  );
}
