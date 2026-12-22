import type ExcelJS from "exceljs";

import { getDefaultPointCodeForCategory } from "@/lib/subsidy-points";
import type {
  SubsidyExpenseItem,
  SubsidyReport,
  SubsidyTripOption,
} from "@/types/subsidy.types";

const CLUB_NAME = 'СНЦ "БАДМИНТОН КЛУБ ГЪЛЪБОВО"';
const CLUB_SPORT = "БАДМИНТОН";
const MMS_REG_NO = "148-022 / 10.01.2020 година";
const DEFAULT_CONTRACT = "36-00-1025/14.08.2026";

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin" },
  left: { style: "thin" },
  bottom: { style: "thin" },
  right: { style: "thin" },
};

const GREEN_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFCCFFCC" },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF1F5F9" },
};

const EUR_FMT = '#,##0.00 "€"';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

type SectionKey =
  "2.1" | "2.1.1" | "2.2" | "2.3" | "2.4" | "2.5" | "2.6" | "2.7";

function resolveSectionKey(item: SubsidyExpenseItem): SectionKey {
  const code =
    item.subsidyPoint || getDefaultPointCodeForCategory(item.category);
  if (code.startsWith("4.1.6") || code === "4.1.7") return "2.1.1";
  if (code.startsWith("4.1")) return "2.1";
  if (code.startsWith("4.2")) return "2.2";
  if (code.startsWith("4.3")) return "2.3";
  if (code.startsWith("4.4")) return "2.4";
  if (code.startsWith("4.5")) return "2.5";
  if (code.startsWith("4.6")) return "2.6";
  if (code.startsWith("4.7")) return "2.7";
  if (item.category === "mto") return "2.4";
  if (item.category === "rent" || item.category === "utility") return "2.5";
  if (item.category === "salary") return "2.6";
  return "2.7";
}

function fmtDate(iso?: string): string {
  if (!iso) return "";
  const day = iso.split("T")[0];
  const parts = day.split("-");
  if (parts.length !== 3) return day;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function formatContractLabel(report: SubsidyReport): string {
  const m = report.title.match(/№\s*[\d\-/]+/);
  if (m) return m[0];
  if (report.year === 2026) return `№ ${DEFAULT_CONTRACT}`;
  return `№ ${report.title || "—"}`;
}

interface RegistryRow {
  activity: string;
  description: string;
  payee: string;
  docNumber: string;
  docDate: string;
  qty: number;
  unitEUR: number;
  totalEUR: number;
}

function buildRowsBySection(
  report: SubsidyReport,
  selectedTrips: SubsidyTripOption[]
): Record<SectionKey, RegistryRow[]> {
  const buckets: Record<SectionKey, RegistryRow[]> = {
    "2.1": [],
    "2.1.1": [],
    "2.2": [],
    "2.3": [],
    "2.4": [],
    "2.5": [],
    "2.6": [],
    "2.7": [],
  };

  for (const item of report.externalExpenses || []) {
    const key = resolveSectionKey(item);
    const amt = round2(Number(item.amountEUR) || 0);
    if (Math.abs(amt) < 0.005) continue;
    buckets[key].push({
      activity:
        item.subsidyPoint || getDefaultPointCodeForCategory(item.category),
      description: item.description || "",
      payee: "",
      docNumber: item.documentNumber || "",
      docDate: fmtDate(item.documentDate),
      qty: 1,
      unitEUR: amt,
      totalEUR: amt,
    });
  }

  // Selected business trips go into section 2.3 (ДСК)
  for (const trip of selectedTrips) {
    const period =
      trip.startDate && trip.endDate
        ? `${fmtDate(trip.startDate)} – ${fmtDate(trip.endDate)}`
        : fmtDate(trip.startDate);
    const tripDesc = [trip.title, period, trip.destination]
      .filter(Boolean)
      .join(" / ");

    if (trip.perDiemTotal > 0) {
      const amt = round2(trip.perDiemTotal);
      buckets["2.3"].push({
        activity: "Командировъчни разходи (дневни пари за храна)",
        description: tripDesc,
        payee: `Ръководител и състезатели съгласно обща ведомост № ${trip.statementNumber || trip.orderNumber}`,
        docNumber: trip.statementNumber || `${trip.orderNumber}-ВД`,
        docDate: fmtDate(trip.endDate || trip.startDate),
        qty: 1,
        unitEUR: amt,
        totalEUR: amt,
      });
    }

    const detailedExpenses = trip.expenses || [];
    if (detailedExpenses.length > 0) {
      for (const exp of detailedExpenses) {
        const amt = round2(Number(exp.amountEUR) || 0);
        if (amt <= 0) continue;
        buckets["2.3"].push({
          activity: exp.expenseType || "Разход по командировка",
          description: tripDesc,
          payee: exp.supplierName || "",
          docNumber: exp.documentNumber || "",
          docDate: fmtDate(exp.documentDate),
          qty: 1,
          unitEUR: amt,
          totalEUR: amt,
        });
      }
    } else {
      const fallbackEntries: Array<[string, number]> = [
        ["Нощувки", trip.accomTotal],
        ["Гориво / транспорт", trip.fuelTotal],
        ["Стартови такси", trip.entryTotal],
        ["Други разходи по командировка", trip.otherTotal],
      ];
      for (const [label, rawAmt] of fallbackEntries) {
        const amt = round2(rawAmt || 0);
        if (amt <= 0) continue;
        buckets["2.3"].push({
          activity: label,
          description: tripDesc,
          payee: "",
          docNumber: trip.orderNumber,
          docDate: fmtDate(trip.endDate || trip.startDate),
          qty: 1,
          unitEUR: amt,
          totalEUR: amt,
        });
      }
    }
  }

  return buckets;
}

/**
 * Generates an official MMS Appendix 4 Excel workbook ("Финансов отчет" + "Опис документи")
 * with live Excel SUM/difference formulas populated from the active subsidy report.
 */
export async function exportSubsidyAppendix4Excel(
  report: SubsidyReport,
  selectedTrips: SubsidyTripOption[]
): Promise<void> {
  const { default: ExcelJSRuntime } = await import("exceljs");
  const wb = new ExcelJSRuntime.Workbook();
  const year = report.year || new Date().getFullYear();
  const contractLabel = formatContractLabel(report);
  const buckets = buildRowsBySection(report, selectedTrips);

  const sumBucket = (key: SectionKey) =>
    round2(buckets[key].reduce((acc, r) => acc + r.totalEUR, 0));

  // ── Sheet 1: Финансов отчет (Приложение 4) ──────────────────────────────
  const ws1 = wb.addWorksheet("Финансов отчет");
  ws1.columns = [
    { key: "no", width: 11 },
    { key: "label", width: 64 },
    { key: "amount", width: 20 },
  ];

  ws1.getCell("C1").value = "Приложение 4";
  ws1.getCell("C1").font = { italic: true, size: 11 };
  ws1.getCell("C1").alignment = { horizontal: "right" };

  ws1.mergeCells("A2:C2");
  ws1.getCell("A2").value = "ФИНАНСОВ ОТЧЕТ";
  ws1.getCell("A2").font = { bold: true, size: 14 };
  ws1.getCell("A2").alignment = { horizontal: "center", vertical: "middle" };

  ws1.mergeCells("A3:C4");
  ws1.getCell("A3").value =
    `за изпълнение на проект по Програмата за развитие на спортните клубове за ${year} г.`;
  ws1.getCell("A3").font = { bold: true, size: 11 };
  ws1.getCell("A3").alignment = {
    horizontal: "center",
    vertical: "middle",
    wrapText: true,
  };

  ws1.getCell("A5").value = `По договор ${contractLabel}`;
  ws1.getCell("A6").value = `Наименование на Спортен клуб : ${CLUB_NAME}`;
  ws1.getCell("A7").value = `спорт:                      ${CLUB_SPORT}`;
  ws1.getCell("A8").value = `№ в Регистъра на ММС : ${MMS_REG_NO}`;
  ws1.mergeCells("A9:C9");
  ws1.getCell("A9").value =
    "Сдружението се задължава да разходва финансовите средства единствено за дейностите и до техните размери, включени в одобрения Проект, Финансов план към Договора и отговарящи на условията на Програмата";
  ws1.getCell("A9").alignment = { wrapText: true, vertical: "middle" };
  ws1.getCell("A9").font = { italic: true, size: 10 };
  ws1.getRow(9).height = 36;

  const h11 = ws1.getRow(11);
  h11.values = ["№ по ред", "Приходи / разходи", "Сума\n(в евро)"];
  h11.font = { bold: true };
  h11.height = 30;
  h11.eachCell((c) => {
    c.fill = HEADER_FILL;
    c.border = THIN_BORDER;
    c.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
  });

  // Row 12: Income
  const r12 = ws1.getRow(12);
  r12.values = [
    "1.",
    "П Р И Х О Д И (получено финансово подпомагане от ММС) - ОБЩО:",
    round2(Number(report.totalAmountEUR) || 0),
  ];
  r12.font = { bold: true };
  r12.eachCell((c, col) => {
    c.border = THIN_BORDER;
    if (col === 3) {
      c.numFmt = EUR_FMT;
      c.fill = GREEN_FILL;
      c.alignment = { horizontal: "right", vertical: "middle" };
    }
  });

  // Row 13: Total Expenses (=SUM(C14:C21))
  const r13 = ws1.getRow(13);
  r13.values = ["2.", "Р А З Х О Д И - ОБЩО:", { formula: "SUM(C14:C21)" }];
  r13.font = { bold: true };
  r13.eachCell((c, col) => {
    c.border = THIN_BORDER;
    if (col === 3) {
      c.numFmt = EUR_FMT;
      c.fill = GREEN_FILL;
      c.alignment = { horizontal: "right", vertical: "middle" };
    }
  });

  const expenseLines: Array<[string, string, number]> = [
    ["2.1.", "Подготовка и възстановяване", sumBucket("2.1")],
    [
      "2.1.1",
      "Средства за дейности, свързани с процеса на подготовка и възстановяване на спортистите /само при представен договор към проекта/",
      sumBucket("2.1.1"),
    ],
    ["2.2.", "Международен спортен календар /МСК/", sumBucket("2.2")],
    ["2.3.", "Държавен спортен календар /ДСК/", sumBucket("2.3")],
    ["2.4.", "МТО", sumBucket("2.4")],
    ["2.5.", "Наеми и консумативи", sumBucket("2.5")],
    ["2.6.", "Възнаграждения на треньори и длъжностни лица", sumBucket("2.6")],
    [
      "2.7.",
      "Организационни разходи пряко свързани с изпълнението на проекта",
      sumBucket("2.7"),
    ],
  ];

  expenseLines.forEach(([num, label, val], idx) => {
    const row = ws1.getRow(14 + idx);
    row.values = [num, label, val];
    row.eachCell((c, col) => {
      c.border = THIN_BORDER;
      if (col === 1) c.alignment = { horizontal: "center", vertical: "middle" };
      if (col === 2) c.alignment = { wrapText: true, vertical: "middle" };
      if (col === 3) {
        c.numFmt = EUR_FMT;
        c.alignment = { horizontal: "right", vertical: "middle" };
      }
    });
  });

  // Row 22: Balance (=C12-C13)
  const r22 = ws1.getRow(22);
  r22.values = [
    "3.",
    "НЕИЗРАЗХОДВАНИ СРЕДСТВА (сума за възстановяване): (т.1 - т.2)",
    { formula: "C12-C13" },
  ];
  r22.font = { bold: true };
  r22.eachCell((c, col) => {
    c.border = THIN_BORDER;
    if (col === 3) {
      c.numFmt = EUR_FMT;
      c.fill = GREEN_FILL;
      c.alignment = { horizontal: "right", vertical: "middle" };
    }
  });

  ws1.mergeCells("A24:C24");
  ws1.getCell("A24").value =
    "Приложение: Опис и заверени копия от разходо-оправдателни документи по описаните по-горе разходи.";
  ws1.getCell("A24").alignment = { wrapText: true };

  ws1.getCell("A27").value =
    "Име, фамилия, подпис на лицето, изготвило финансовия отчет: ";
  ws1.getCell("A28").value =
    "Телефон за връзка на лицето, изготвило финансовия отчет: ……………………";

  // ── Sheet 2: Опис документи ──────────────────────────────────────────────
  const ws2 = wb.addWorksheet("Опис документи");
  ws2.columns = [
    { width: 6 },
    { width: 32 },
    { width: 34 },
    { width: 28 },
    { width: 16 },
    { width: 14 },
    { width: 10 },
    { width: 15 },
    { width: 15 },
  ];

  ws2.mergeCells("B1:I1");
  ws2.getCell("B1").value = "ПРИЛОЖЕНИЕ КЪМ ФИНАНСОВ ОТЧЕТ";
  ws2.getCell("B1").font = { bold: true, size: 13 };
  ws2.getCell("B1").alignment = { horizontal: "center" };

  ws2.mergeCells("B2:I2");
  ws2.getCell("B2").value =
    `за изпълнение на проект по Програмата за развитие на спортните клубове за ${year} г.`;
  ws2.getCell("B2").alignment = { horizontal: "center" };

  ws2.mergeCells("B5:I5");
  ws2.getCell("B5").value =
    `ОПИС НА ПЪРВИЧНИТЕ СЧЕТОВОДНИ ДОКУМЕНТИ, СЪСТАВЕНИ ПРИ ИЗВЪРШВАНЕ\nНА РАЗХОДИТЕ ПО ДОГОВОР ${contractLabel} ЗА ${year} г.`;
  ws2.getCell("B5").font = { bold: true, size: 11 };
  ws2.getCell("B5").alignment = {
    horizontal: "center",
    vertical: "middle",
    wrapText: true,
  };
  ws2.getRow(5).height = 34;

  ws2.getCell("B6").value = `Наименование на Спортен клуб ${CLUB_NAME}`;
  ws2.getCell("B7").value = `спорт ${CLUB_SPORT}`;
  ws2.getCell("B8").value =
    `за периода от 01.01.${year} г. до 31.12.${year} г.`;

  const hdr = ws2.getRow(10);
  hdr.values = [
    "",
    "Да се посочи за коя дейност е направен разхода, съгласно Раздел V, т.4 от Програмата",
    "*Да се посочи конкретно за какво е направен разхода, в рамките на посочената дейност**",
    "На кого е изплатено",
    "Документ №",
    "Дата на документа",
    "Брой/Количество",
    "Единична стойност (в евро)",
    "Обща стойност (в евро)",
  ];
  hdr.font = { bold: true, size: 9 };
  hdr.height = 46;
  for (let c = 2; c <= 9; c++) {
    const cell = hdr.getCell(c);
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
  }

  const sectionDefs: Array<{
    num: string;
    title: string;
    hint: string;
    key: SectionKey;
  }> = [
    {
      num: "1",
      title:
        "подготовка на спортисти, треньори, дл. лица и възстановяване за спортистите",
      hint: "тренировъчен лагер /място, период на провеждане/",
      key: "2.1",
    },
    {
      num: "1.1",
      title:
        "Средства за дейности, свързани с процеса на подготовка и възстановяване на спортистите***",
      hint: "период / имена на състезателя",
      key: "2.1.1",
    },
    {
      num: "2",
      title: "МСК",
      hint: "вид на състезанието/ период/място",
      key: "2.2",
    },
    {
      num: "3",
      title: "ДСК",
      hint: "вид на състезанието/ период/място",
      key: "2.3",
    },
    {
      num: "4",
      title: "МТО",
      hint: "описание на закупени спортни уреди, пособия и консумативи",
      key: "2.4",
    },
    {
      num: "5",
      title:
        "Наеми и консумативи на спортни обекти и съоръжения за периода на подготовката",
      hint: "",
      key: "2.5",
    },
    {
      num: "6",
      title: "Възнаграждения на треньори и длъжностни лица***",
      hint: "период / име/длъжност",
      key: "2.6",
    },
    {
      num: "7",
      title: "Организационни разходи, пряко свързани с изпълнението на проекта",
      hint: "",
      key: "2.7",
    },
  ];

  let curRow = 11;
  let totalDocsCount = 0;

  for (const sec of sectionDefs) {
    const sr = ws2.getRow(curRow);
    sr.values = [sec.num, sec.title, sec.hint, "", "", "", "", "", ""];
    sr.font = { bold: true, size: 9.5 };
    for (let c = 1; c <= 9; c++) {
      const cell = sr.getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = HEADER_FILL;
      cell.alignment = { wrapText: true, vertical: "middle" };
    }
    curRow++;

    const rows = buckets[sec.key];
    for (const item of rows) {
      const r = ws2.getRow(curRow);
      r.values = [
        "",
        item.activity,
        item.description,
        item.payee,
        item.docNumber,
        item.docDate,
        item.qty,
        item.unitEUR,
        item.totalEUR,
      ];
      for (let c = 1; c <= 9; c++) {
        const cell = r.getCell(c);
        cell.border = THIN_BORDER;
        cell.font = { size: 9 };
        cell.alignment = { wrapText: true, vertical: "middle" };
      }
      r.getCell(7).alignment = { horizontal: "center", vertical: "middle" };
      r.getCell(8).numFmt = EUR_FMT;
      r.getCell(9).numFmt = EUR_FMT;
      totalDocsCount++;
      curRow++;
    }
  }

  const lastDataRow = Math.max(curRow - 1, 11);
  const totRow = ws2.getRow(curRow);
  totRow.values = [
    "",
    "",
    "",
    "",
    "ВСИЧКО:",
    "",
    { formula: `SUM(G11:G${lastDataRow})` },
    "",
    { formula: `SUM(I11:I${lastDataRow})` },
  ];
  totRow.font = { bold: true };
  for (let c = 2; c <= 9; c++) {
    const cell = totRow.getCell(c);
    cell.border = THIN_BORDER;
    if (c === 7 || c === 9) cell.fill = GREEN_FILL;
  }
  totRow.getCell(9).numFmt = EUR_FMT;

  curRow += 2;
  ws2.mergeCells(`B${curRow}:H${curRow}`);
  ws2.getCell(`B${curRow}`).value =
    `Предоставяме копия на първичните счетоводни документи или други документи с еквивалентна доказателствена стойност от описаните ${totalDocsCount} броя първични счетоводни документи и платежни документи към всеки от тях за разходи, извършени и платени в периода от 01.01.${year} г. до 31.12.${year} г.`;
  ws2.getCell(`B${curRow}`).alignment = { wrapText: true };
  ws2.getRow(curRow).height = 34;

  curRow += 2;
  ws2.mergeCells(`B${curRow}:I${curRow}`);
  ws2.getCell(`B${curRow}`).value =
    "ДЕКЛАРИРАМЕ, ЧЕ ОРИГИНАЛИТЕ НА ПЪРВИЧНИТЕ СЧЕТОВОДНИ ДОКУМЕНТИ СА НА СЪХРАНЕНИЕ В КЛУБА";
  ws2.getCell(`B${curRow}`).font = { bold: true };

  curRow += 2;
  ws2.getCell(`B${curRow}`).value =
    "Счетоводител:\n\n.....................\n(име, фамилия и подпис)";
  ws2.getCell(`B${curRow}`).alignment = { wrapText: true };
  ws2.mergeCells(`H${curRow}:I${curRow}`);
  ws2.getCell(`H${curRow}`).value =
    "Представляващ:\n\n.....................\n(име, фамилия и подпис)";
  ws2.getCell(`H${curRow}`).alignment = { wrapText: true };
  ws2.getRow(curRow).height = 56;

  curRow += 2;
  ws2.getCell(`B${curRow}`).value = "дата: ";

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Prilozhenie_4_Finansov_Otchet_BK_Galabovo_${year}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
