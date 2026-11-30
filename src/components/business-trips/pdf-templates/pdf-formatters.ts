import type React from "react";

// ─── Constants ────────────────────────────────────────────────────────────────
export const EUR_BGN = 1.95583;

// ─── Currency helpers ─────────────────────────────────────────────────────────
export const fmtEUR = (eur: number) => `€${eur.toFixed(2)} EUR`;
export const roundEUR = (eur: number) => Math.round(eur * 100) / 100;
export const eurToBgn = (eur: number) => roundEUR(eur * EUR_BGN);

// ─── Bulgarian number to words (for Словом) ───────────────────────────────────
const _ones = [
  "",
  "един",
  "два",
  "три",
  "четири",
  "пет",
  "шест",
  "седем",
  "осем",
  "девет",
  "десет",
  "единадесет",
  "дванадесет",
  "тринадесет",
  "четиринадесет",
  "петнадесет",
  "шестнадесет",
  "седемнадесет",
  "осемнадесет",
  "деветнадесет",
];
const _tens = [
  "",
  "",
  "двадесет",
  "тридесет",
  "четиридесет",
  "петдесет",
  "шестдесет",
  "седемдесет",
  "осемдесет",
  "деветдесет",
];
const _hund = [
  "",
  "сто",
  "двеста",
  "триста",
  "четиристотин",
  "петстотин",
  "шестотин",
  "седемстотин",
  "осемстотин",
  "деветстотин",
];

function convertNumberToWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return _ones[n];
  if (n < 100) {
    const o = n % 10;
    const tensStr = _tens[Math.floor(n / 10)];
    return o !== 0 ? `${tensStr} и ${_ones[o]}` : tensStr;
  }
  if (n < 1000) {
    const r = n % 100;
    const hundStr = _hund[Math.floor(n / 100)];
    if (r !== 0) {
      return r <= 20 || r % 10 === 0
        ? `${hundStr} и ${convertNumberToWords(r)}`
        : `${hundStr} ${convertNumberToWords(r)}`;
    }
    return hundStr;
  }
  const th = Math.floor(n / 1000);
  const r = n % 1000;
  let ts = "";
  if (th === 1) ts = "хиляда";
  else if (th === 2) ts = "две хиляди";
  if (!ts) ts = `${convertNumberToWords(th)} хиляди`;
  if (r !== 0) {
    return r <= 20 || (r < 100 && r % 10 === 0) || r % 100 === 0
      ? `${ts} и ${convertNumberToWords(r)}`
      : `${ts} ${convertNumberToWords(r)}`;
  }
  return ts;
}

export function numToWordsBG(amount: number, isEur: boolean = false): string {
  if (amount <= 0) return isEur ? "нула евро" : "нула лева";
  const totalCents = Math.round(amount * 100);
  const i = Math.floor(totalCents / 100);
  const c = totalCents % 100;

  let w = convertNumberToWords(i) || "нула";

  if (isEur && i % 1000 < 10) {
    if (i % 10 === 1 && i % 100 !== 11) w = w.replace(/един$/, "едно");
    else if (i % 10 === 2 && i % 100 !== 12) w = w.replace(/два$/, "две");
  }

  const getBGNWord = (num: number) => (num === 1 ? "лев" : "лева");
  const getBGNCoins = (num: number) => (num === 1 ? "стотинка" : "стотинки");
  const getEURCoins = (num: number) => (num === 1 ? "цент" : "цента");

  const bw = isEur ? "евро" : getBGNWord(i);
  const cw = isEur ? getEURCoins(c) : getBGNCoins(c);

  return `${w} ${bw} и ${c} ${cw}`;
}

// ─── Shared styles ────────────────────────────────────────────────────────────
export const PAGE_A4_PAGE: React.CSSProperties = {
  width: "210mm",
  height: "297mm",
  minHeight: "297mm",
  maxHeight: "297mm",
  fontFamily:
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  fontSize: "9pt",
  lineHeight: 1.35,
  color: "#000",
  backgroundColor: "#fff",
  padding: "8mm 12mm",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  overflow: "hidden",
  position: "relative",
};

export const PAGE_LAND_PAGE: React.CSSProperties = {
  width: "297mm",
  height: "210mm",
  minHeight: "210mm",
  maxHeight: "210mm",
  fontFamily:
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  fontSize: "8pt",
  lineHeight: 1.25,
  color: "#000",
  backgroundColor: "#fff",
  padding: "6mm 8mm",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  overflow: "hidden",
  position: "relative",
};

export const TH: React.CSSProperties = {
  border: "1px solid #000",
  padding: "3.5pt 4.5pt",
  textAlign: "center",
  fontWeight: "600",
  verticalAlign: "middle",
  lineHeight: 1.25,
  fontSize: "7.5pt",
  backgroundColor: "#f8fafc",
  color: "#000",
  boxSizing: "border-box",
};

export const TD: React.CSSProperties = {
  border: "1px solid #000",
  padding: "3.5pt 4.5pt",
  verticalAlign: "middle",
  lineHeight: 1.25,
  fontSize: "7.5pt",
  color: "#000",
  boxSizing: "border-box",
};
