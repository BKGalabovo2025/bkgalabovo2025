import {
  BGN_PER_EUR,
  type MmsClubPassport,
  type MmsLiveSystemContext,
  type MmsProtocolDraft,
  type MmsYearProject,
} from "@/types/mms.types";

export function toBgn(eur: number): number {
  return Number((Number(eur || 0) * BGN_PER_EUR).toFixed(2));
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(raw: string): string {
  return (raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
}

export function exportProtocolToWord(
  protocol: MmsProtocolDraft,
  passport: MmsClubPassport,
  year: number
) {
  const html = `<!DOCTYPE html>
<html lang="bg">
<head>
<meta charset="utf-8" />
<title>Протокол ${protocol.protocolNumber}</title>
<style>
  body { font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.5; margin: 2cm; color: #000; }
  .center { text-align: center; }
  .bold { font-weight: bold; }
  .mt { margin-top: 14pt; }
</style>
</head>
<body>
  <div class="center bold" style="letter-spacing: 3px; font-size: 14pt;">П Р О Т О К О Л</div>
  <div class="center bold mt">№ ${escapeHtml(protocol.protocolNumber || "...")} / ${escapeHtml(protocol.protocolDate || "...")} г.</div>
  <div class="center bold">от заседание на Управителния съвет<br/>на ${escapeHtml(passport.clubName)}</div>

  <p class="mt" style="text-indent: 1cm;">
    Днес ${escapeHtml(protocol.protocolDate || "...")} г. в ${escapeHtml(protocol.location)} с начален час ${escapeHtml(protocol.startTime)} часа се проведе заседание на Управителния съвет на ${escapeHtml(passport.clubName)}.
  </p>
  <p>
    Заседанието бе открито и председателствано от Председателя на Управителния съвет – ${escapeHtml(protocol.chairperson)}, а за протоколист беше избран ${escapeHtml(protocol.secretary)}.
  </p>
  <p>
    В работата на Управителния съвет участваха ${protocol.membersPresent} от общо ${protocol.membersTotal} членове на управителния орган.
    От броя на участниците се установи наличие на необходимия кворум за провеждане на заседанието.
  </p>
  <p>Председателят на УС обяви следния</p>

  <div class="center bold mt" style="letter-spacing: 2px;">Д Н Е В Е Н &nbsp; Р Е Д :</div>
  <p class="mt"><span class="bold">Точка 1.:</span> ${escapeHtml(protocol.agendaItem)}</p>
  <p>По т. 1 и единствена от дневния ред Председателят на УС запозна присъстващите с документите на сдружението ${escapeHtml(passport.clubName)} за ${year} година.</p>
  <p>След изслушване и обсъждане Управителният съвет взе единодушно следното</p>

  <div class="center bold mt" style="letter-spacing: 2px;">Р Е Ш Е Н И Е &nbsp; № ${escapeHtml(protocol.decisionNumber || "...")} :</div>
  <p class="mt">${escapeHtml(protocol.decisionText)}</p>

  <table style="width: 100%; margin-top: 36pt; border-collapse: collapse;">
    <tr>
      <td style="width: 50%;">Председател на УС:<br/><br/>............................<br/>/ ${escapeHtml(protocol.chairperson)} /</td>
      <td style="width: 50%; text-align: right;">Протоколист:<br/><br/>............................<br/>/ ${escapeHtml(protocol.secretary)} /</td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(["\ufeff", html], {
    type: "application/msword;charset=utf-8",
  });
  downloadBlob(
    blob,
    `Protokol_US_${protocol.purpose === "application" ? "Kandidatstvane" : "Otchet"}_${year}.doc`
  );
}

export function exportMmsSectionsToWord(
  title: string,
  passport: MmsClubPassport,
  sections: Array<{ title: string; content: string; sourceLabel: string }>,
  fileName: string
) {
  const sectionsHtml = sections
    .map(
      (s) => `
      <h2 style="font-size: 13pt; margin-top: 16pt; border-bottom: 1px solid #ccc; padding-bottom: 4pt;">${escapeHtml(s.title)}</h2>
      <p style="font-size: 9pt; color: #555;"><em>Източник: ${escapeHtml(s.sourceLabel)}</em></p>
      <p style="white-space: pre-wrap;">${escapeHtml(s.content || "[ЛИПСВА В СИСТЕМАТА]")}</p>
    `
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="bg">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: "Times New Roman", serif; font-size: 11.5pt; line-height: 1.45; margin: 2cm; color: #111; }
</style>
</head>
<body>
  <h1 style="font-size: 15pt; text-align: center;">${escapeHtml(title)}</h1>
  <p style="text-align: center;"><strong>${escapeHtml(passport.clubName)}</strong> · ЕИК: ${escapeHtml(passport.eik)} · ${escapeHtml(passport.zfvsRegNumber)}</p>
  ${sectionsHtml}
</body>
</html>`;

  const blob = new Blob(["\ufeff", html], {
    type: "application/msword;charset=utf-8",
  });
  downloadBlob(blob, fileName);
}

export async function exportMmsApplicationExcel(
  project: MmsYearProject,
  passport: MmsClubPassport,
  liveContext: MmsLiveSystemContext
) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();

  // Sheet 1: Таблица № 1 Спортисти
  const ws1 = wb.addWorksheet("Табл 1 Спортисти");
  ws1.columns = [
    { header: "№", key: "no", width: 6 },
    { header: "Име и фамилия", key: "name", width: 28 },
    { header: "Възрастова група", key: "ageGroup", width: 18 },
    { header: "Картотека БФБ", key: "licensed", width: 15 },
    { header: "Национален съст.", key: "national", width: 16 },
    { header: "Спортно училище", key: "school", width: 16 },
    { header: "Договор за средства", key: "contract", width: 20 },
  ];
  ws1.getRow(1).font = { bold: true };
  liveContext.athletes
    .filter((a) => a.isLicensed || !a.isCoach || a.name.includes("Мира"))
    .forEach((a, idx) => {
      ws1.addRow({
        no: idx + 1,
        name: a.name,
        ageGroup: a.ageGroup,
        licensed: a.isLicensed ? "Да" : "Не",
        national: a.isNationalTeamAthlete
          ? `Да (${a.nationalTeamYear || project.year})`
          : "Не",
        school: a.enteredSportsSchool
          ? `Да (${a.sportsSchoolYear || ""})`
          : "Не",
        contract: "Няма",
      });
    });

  // Sheet 2: Таблица № 2 Треньори
  const ws2 = wb.addWorksheet("Табл 2 Треньори");
  ws2.columns = [
    { header: "Име и фамилия", key: "name", width: 28 },
    { header: "Длъжност", key: "role", width: 18 },
    { header: "Рег. № ЗФВС", key: "reg", width: 22 },
    { header: "Квалификация", key: "qual", width: 22 },
    { header: "Вид договор / №", key: "contract", width: 24 },
    { header: "Месечно (EUR)", key: "eur", width: 15 },
    { header: "Месечно (BGN)", key: "bgn", width: 15 },
    { header: "Месеци", key: "months", width: 10 },
    { header: "Общо (EUR)", key: "totalEur", width: 15 },
    { header: "Общо (BGN)", key: "totalBgn", width: 15 },
  ];
  ws2.getRow(1).font = { bold: true };
  for (const c of passport.coaches) {
    const tot = Number(c.monthlyGrossEur || 0) * Number(c.months || 0);
    ws2.addRow({
      name: c.name,
      role: c.role,
      reg: c.zfvsRegNumber,
      qual: c.qualification,
      contract: `${c.contractType} № ${c.contractNumber}`,
      eur: c.monthlyGrossEur,
      bgn: toBgn(c.monthlyGrossEur),
      months: c.months,
      totalEur: tot,
      totalBgn: toBgn(tot),
    });
  }

  // Sheet 3: ДСК и МСК
  const wsComp = wb.addWorksheet("Табл 4-5 ДСК и МСК");
  wsComp.columns = [
    { header: "Категория", key: "cat", width: 14 },
    { header: "Състезание", key: "title", width: 38 },
    { header: "Период", key: "period", width: 18 },
    { header: "Място", key: "location", width: 24 },
    { header: "Възраст", key: "age", width: 16 },
    { header: "Спортисти", key: "ath", width: 11 },
    { header: "Дни", key: "days", width: 8 },
    { header: "Пансионат (EUR)", key: "board", width: 15 },
    { header: "Такси (EUR)", key: "fee", width: 13 },
    { header: "Транспорт (EUR)", key: "trans", width: 15 },
    { header: "Застраховки (EUR)", key: "ins", width: 16 },
    { header: "Общо (EUR)", key: "totEur", width: 14 },
    { header: "Общо (BGN)", key: "totBgn", width: 14 },
  ];
  wsComp.getRow(1).font = { bold: true };
  for (const comp of project.application.plannedCompetitions) {
    const tot =
      Number(comp.boardingPerDayEur || 0) *
        Number(comp.days || 1) *
        (Number(comp.athletesCount || 0) +
          Number(comp.coachesCount || 0) +
          Number(comp.officialsCount || 0)) +
      Number(comp.participationFeeEur || 0) +
      Number(comp.transportTotalEur || 0) +
      Number(comp.insuranceTotalEur || 0);
    wsComp.addRow({
      cat: comp.category.toUpperCase(),
      title: comp.title,
      period: comp.period,
      location: comp.location,
      age: comp.ageGroup,
      ath: comp.athletesCount,
      days: comp.days,
      board: comp.boardingPerDayEur,
      fee: comp.participationFeeEur,
      trans: comp.transportTotalEur,
      ins: comp.insuranceTotalEur,
      totEur: Number(tot.toFixed(2)),
      totBgn: toBgn(tot),
    });
  }

  // Sheet 4: Таблица № 9 Предходно финансиране
  const wsPrev = wb.addWorksheet("Табл 9 Предходно фин");
  wsPrev.columns = [
    { header: "Година", key: "year", width: 12 },
    { header: "ММС (EUR)", key: "mms", width: 15 },
    { header: "Община (EUR)", key: "mun", width: 15 },
    { header: "БФ Бадминтон (EUR)", key: "fed", width: 20 },
    { header: "Спонсори (EUR)", key: "spon", width: 16 },
    { header: "Общо (EUR)", key: "tot", width: 15 },
    { header: "Общо (BGN)", key: "totBgn", width: 15 },
  ];
  wsPrev.getRow(1).font = { bold: true };
  for (const row of passport.previousFunding) {
    const tot =
      Number(row.mmsAmountEur || 0) +
      Number(row.municipalityAmountEur || 0) +
      Number(row.federationAmountEur || 0) +
      Number(row.sponsorsAmountEur || 0);
    wsPrev.addRow({
      year: row.year,
      mms: row.mmsAmountEur,
      mun: row.municipalityAmountEur,
      fed: row.federationAmountEur,
      spon: row.sponsorsAmountEur,
      tot,
      totBgn: toBgn(tot),
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `MMS_Kandidatstvane_BK_Galabovo_${project.year}.xlsx`
  );
}

export async function exportMmsReportExcel(
  project: MmsYearProject,
  passport: MmsClubPassport,
  liveContext: MmsLiveSystemContext
) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();

  // Sheet 1: Приложение 3, т. 1 — Списък на спортистите
  const wsP1 = wb.addWorksheet("Прил 3 т.1 Спортисти");
  wsP1.columns = [
    { header: "№", key: "no", width: 6 },
    { header: "Име и фамилия", key: "name", width: 28 },
    { header: "Възрастова група", key: "ageGroup", width: 18 },
    { header: "Дисциплина/стил/категория", key: "disc", width: 26 },
    { header: "Включени в нац. отбори (да/не)", key: "nat", width: 24 },
    {
      header: "Централизирана подготовка (дата/място)",
      key: "prep",
      width: 32,
    },
  ];
  wsP1.getRow(1).font = { bold: true };
  liveContext.athletes
    .filter((a) => a.isLicensed || !a.isCoach)
    .forEach((a, idx) => {
      wsP1.addRow({
        no: idx + 1,
        name: a.name,
        ageGroup: a.ageGroup,
        disc: "Бадминтон",
        nat: a.isNationalTeamAthlete ? "да" : "не",
        prep: a.isNationalTeamAthlete ? a.nationalTeamYear || "" : "",
      });
    });

  // Sheet 2: Приложение 3, т. 2 — Участия в ДСК и Национални
  const wsP2 = wb.addWorksheet("Прил 3 т.2 ДСК и Нац");
  wsP2.columns = [
    { header: "Вид на състезанието", key: "tour", width: 36 },
    { header: "Име на спортиста", key: "ath", width: 26 },
    { header: "Място на провеждане/спортен обект", key: "loc", width: 26 },
    { header: "Период на провеждане (от-до)", key: "per", width: 22 },
    { header: "Възрастова група", key: "age", width: 16 },
    { header: "Дисциплина/стил/категория", key: "disc", width: 22 },
    { header: "Класиране", key: "place", width: 12 },
    { header: "Конкуренция", key: "comp", width: 14 },
  ];
  wsP2.getRow(1).font = { bold: true };
  for (const s of liveContext.standings.filter((x) => x.category !== "msk")) {
    wsP2.addRow({
      tour: s.tournamentTitle,
      ath: s.partnerName
        ? `${s.athleteName} / ${s.partnerName}`
        : s.athleteName,
      loc: s.location || "",
      per: s.period || s.tournamentDate,
      age: s.ageGroup,
      disc: s.discipline,
      place: s.place,
      comp: s.competitionCount || "",
    });
  }

  // Sheet 3: Приложение 3, т. 3 — Участия в МСК
  const wsP3 = wb.addWorksheet("Прил 3 т.3 МСК");
  wsP3.columns = [
    { header: "Вид на състезанието", key: "tour", width: 36 },
    { header: "Период на провеждане (от-до)", key: "per", width: 22 },
    { header: "Място на провеждане", key: "loc", width: 24 },
    { header: "Име на спортиста", key: "ath", width: 26 },
    { header: "Възрастова група", key: "age", width: 16 },
    { header: "Дисциплина/стил/категория", key: "disc", width: 22 },
    { header: "Класиране", key: "place", width: 12 },
    { header: "Конкуренция", key: "comp", width: 14 },
  ];
  wsP3.getRow(1).font = { bold: true };
  for (const s of liveContext.standings.filter((x) => x.category === "msk")) {
    wsP3.addRow({
      tour: s.tournamentTitle,
      per: s.period || s.tournamentDate,
      loc: s.location || "",
      ath: s.partnerName
        ? `${s.athleteName} / ${s.partnerName}`
        : s.athleteName,
      age: s.ageGroup,
      disc: s.discipline,
      place: s.place,
      comp: s.competitionCount || "",
    });
  }

  // Sheet 4: Приложение 3, т. 6-7 — Треньори и Спортна база
  const wsP6 = wb.addWorksheet("Прил 3 т.6-7 Треньори База");
  wsP6.addRow(["т. 6. Възнаграждения на треньори и длъжностни лица"]).font = {
    bold: true,
  };
  wsP6.addRow(["Име", "Рег. № ЗФВС чл. 9, ал. 1, т. 4", "Брой месеци"]);
  for (const c of passport.coaches) {
    wsP6.addRow([c.name, c.zfvsRegNumber, c.months]);
  }
  wsP6.addRow([]);
  wsP6.addRow(["т. 7. Наеми и консумативи на спортни обекти"]).font = {
    bold: true,
  };
  wsP6.addRow([
    "Наименование на спортната база",
    "Период / брой дни/месеци",
    "Вид на мероприятието",
  ]);
  for (const f of passport.facilityContracts) {
    wsP6.addRow([
      f.facilityName,
      `${f.validFrom || ""} – ${f.validTo || ""}`,
      "Целогодишен тренировъчен процес",
    ]);
  }

  // Sheet 5: Опис на документи (Приложение 4)
  const ws1 = wb.addWorksheet("Прил 4 Опис документи");
  ws1.columns = [
    { header: "№ по ред", key: "no", width: 10 },
    { header: "Дейност", key: "act", width: 24 },
    { header: "Вид документ", key: "type", width: 18 },
    { header: "№ Документ", key: "num", width: 16 },
    { header: "Дата", key: "date", width: 14 },
    { header: "Доставчик", key: "sup", width: 28 },
    { header: "Описание", key: "desc", width: 34 },
    { header: "Сума (EUR)", key: "eur", width: 14 },
    { header: "Сума (BGN)", key: "bgn", width: 14 },
    { header: "Платежен документ", key: "pay", width: 24 },
    { header: "Източник", key: "src", width: 24 },
  ];
  ws1.getRow(1).font = { bold: true };
  for (const r of project.report.documentRegistry) {
    ws1.addRow({
      no: r.orderNo,
      act: `${r.activityCode} ${r.activityLabel}`,
      type: r.docType,
      num: r.docNumber,
      date: r.docDate,
      sup: r.supplier,
      desc: r.description,
      eur: r.amountEur,
      bgn: toBgn(r.amountEur),
      pay: r.hasPaymentProof ? r.paymentDocInfo || "Да" : "ЛИПСВА ПЛАТЕЖНО",
      src: r.sourceLabel,
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `MMS_Otchet_BK_Galabovo_${project.year}.xlsx`
  );
}

/**
 * Generates a full client-side ZIP package containing the MMS application,
 * narrative report, document registry CSV, and summary README (0 server cost).
 */
export async function exportMmsZipPackage(
  project: MmsYearProject,
  passport: MmsClubPassport,
  liveContext?: MmsLiveSystemContext | null
) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const folder = zip.folder(`MMS_BK_Galabovo_${project.year}`);
  if (!folder) return;

  const renderSectionsDoc = (
    title: string,
    sections: Array<{ title: string; content: string; sourceLabel: string }>
  ) =>
    "\ufeff" +
    `<!DOCTYPE html><html lang="bg"><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title></head><body>` +
    `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(passport.clubName)} • ЕИК ${escapeHtml(passport.eik || "...")}</p>` +
    sections
      .map(
        (s) =>
          `<h2>${escapeHtml(s.title)}</h2><p><em>Източник: ${escapeHtml(s.sourceLabel)}</em></p><p>${escapeHtml(s.content || "[ЛИПСВА В СИСТЕМАТА]")}</p>`
      )
      .join("") +
    `</body></html>`;

  folder.file(
    `01_Kandidatstvane_${project.year}.doc`,
    renderSectionsDoc(
      `Проект за кандидатстване ММС — ${project.year} г.`,
      project.application.textSections || []
    )
  );
  folder.file(
    `02_Otchet_${project.year}.doc`,
    renderSectionsDoc(
      `Съдържателен отчет ММС — ${project.year} г.`,
      project.report.textSections || []
    )
  );

  const registryCsvRows = [
    "No;Дейност;Документ;Номер;Дата;Доставчик;Описание;Сума EUR;Сума BGN;Платежно доказателство",
    ...(project.report.documentRegistry || []).map((r) =>
      [
        r.orderNo,
        r.activityLabel,
        r.docType,
        r.docNumber,
        r.docDate,
        r.supplier,
        r.description,
        r.amountEur.toFixed(2),
        toBgn(r.amountEur).toFixed(2),
        r.hasPaymentProof ? "Да" : "Не",
      ]
        .map((v) => String(v || "").replace(/;/g, ","))
        .join(";")
    ),
  ];
  folder.file(
    `03_Opis_Dokumenti_${project.year}.csv`,
    "\ufeff" + registryCsvRows.join("\n")
  );

  const summary = [
    `ММС ПАКЕТ — ${passport.clubName} (${project.year} г.)`,
    `ЕИК: ${passport.eik || "—"}`,
    `Договор №: ${project.rules.contractNumber || "—"}`,
    `Одобрен бюджет: ${project.rules.approvedTotalEur || 0} EUR (${toBgn(project.rules.approvedTotalEur || 0)} BGN)`,
    `Брой документи в описа: ${(project.report.documentRegistry || []).length}`,
    liveContext
      ? `Членове: ${liveContext.athletes.length} • Командировки: ${liveContext.trips.length}`
      : "",
    `Генериран на: ${new Date().toLocaleString("bg-BG")}`,
  ]
    .filter(Boolean)
    .join("\n");
  folder.file("README.txt", "\ufeff" + summary);

  const blob = await zip.generateAsync({ type: "blob" });
  downloadBlob(blob, `MMS_Paket_BK_Galabovo_${project.year}.zip`);
}
