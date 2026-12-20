"use client";

import {
  AlertCircle,
  Download,
  Filter,
  Loader2,
  Mail,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPrice } from "@/lib/currency";
import { exportToCSV } from "@/lib/export-utils";
import {
  generateDetailedLiabilityReport,
  type LiabilityReportDetail,
} from "@/services/report-service";
import { Member } from "@/types";

interface LiabilitiesReportProps {
  initialUnpaidMembers: Member[];
  initialYear: number;
  initialMonth: number;
}

const years = Array.from({ length: 5 }, (_, i) =>
  (new Date().getFullYear() - i).toString()
);

const months = [
  { value: "all", label: "Цялата година" },
  { value: "1", label: "Януари" },
  { value: "2", label: "Февруари" },
  { value: "3", label: "Март" },
  { value: "4", label: "Април" },
  { value: "5", label: "Май" },
  { value: "6", label: "Юни" },
  { value: "7", label: "Юли" },
  { value: "8", label: "Август" },
  { value: "9", label: "Септември" },
  { value: "10", label: "Октомври" },
  { value: "11", label: "Ноември" },
  { value: "12", label: "Декември" },
];

const SHORT_MONTHS = [
  "",
  "Яну",
  "Фев",
  "Мар",
  "Апр",
  "Май",
  "Юни",
  "Юли",
  "Авг",
  "Сеп",
  "Окт",
  "Ное",
  "Дек",
];

function toInitialDetails(
  members: Member[],
  initialMonth: number
): LiabilityReportDetail[] {
  return members.map((member) => ({
    member,
    unpaidMonths: [initialMonth],
    paidMonthsCount: 0,
    lastPaymentDate: null,
    lastPaymentAmount: null,
  }));
}

const LiabilitiesReport = ({
  initialUnpaidMembers,
  initialYear,
  initialMonth,
}: LiabilitiesReportProps) => {
  const [rows, setRows] = useState<LiabilityReportDetail[]>(() =>
    toInitialDetails(initialUnpaidMembers, initialMonth)
  );
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(true);

  const [year, setYear] = useState(initialYear.toString());
  const [month, setMonth] = useState(initialMonth.toString());

  const totalUnpaidMonths = rows.reduce(
    (sum, r) => sum + r.unpaidMonths.length,
    0
  );

  const handleGenerateReport = async () => {
    setIsLoading(true);
    setHasSearched(true);
    try {
      const reportData = await generateDetailedLiabilityReport(
        parseInt(year, 10),
        month === "all" ? "all" : parseInt(month, 10)
      );
      setRows(reportData);
    } catch (error) {
      console.error("Failed to generate liability report:", error);
      setRows([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExport = () => {
    const dataToExport = rows.map((row) => ({
      Име: row.member.firstName,
      Фамилия: row.member.lastName,
      Неплатени_месеци_брой: row.unpaidMonths.length,
      Неплатени_месеци: row.unpaidMonths
        .map((m) => SHORT_MONTHS[m] || String(m))
        .join(", "),
      Платени_месеци_в_периода: row.paidMonthsCount,
      Последно_плащане: row.lastPaymentDate
        ? new Date(row.lastPaymentDate).toLocaleDateString("bg-BG", {
            timeZone: "Europe/Sofia",
          })
        : "Няма",
      Последна_сума:
        row.lastPaymentAmount != null ? row.lastPaymentAmount.toFixed(2) : "—",
      Имейл: row.member.email || "Н/А",
      Телефон: row.member.phone || "Н/А",
    }));
    exportToCSV(dataToExport, `liability-report-${month}-${year}`);
  };

  return (
    <div className="space-y-6">
      {/* Filters Card */}
      <BentoCard className="rounded-2xl border border-border/80 bg-card p-3.5 sm:p-4.5 shadow-none">
        <div className="flex flex-col items-end gap-3 sm:gap-4 md:flex-row">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label
                htmlFor="liabilities-year"
                className="ml-1 text-[10px] sm:text-[11px] font-medium tracking-[0.2em] text-muted-foreground uppercase"
              >
                Година
              </Label>
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger
                  id="liabilities-year"
                  aria-label="Година"
                  className="h-10 rounded-xl border-border bg-muted/40 shadow-none"
                >
                  <SelectValue placeholder="Избери година" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border shadow-2xl">
                  {years.map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor="liabilities-month"
                className="ml-1 text-[10px] sm:text-[11px] font-medium tracking-[0.2em] text-muted-foreground uppercase"
              >
                Месец / Период
              </Label>
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger
                  id="liabilities-month"
                  aria-label="Месец или цялата година"
                  className="h-10 rounded-xl border-border bg-muted/40 shadow-none"
                >
                  <SelectValue placeholder="Избери месец" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border shadow-2xl">
                  {months.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex w-full gap-2.5 md:w-auto">
            <Button
              onClick={handleGenerateReport}
              disabled={isLoading}
              className="h-10 flex-1 rounded-xl bg-zinc-950 px-5 text-[10px] sm:text-[11px] font-medium tracking-widest text-white uppercase shadow-none transition-all hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 md:flex-none"
            >
              {isLoading ? (
                <Loader2 className="mr-2 size-3.5 animate-spin" />
              ) : (
                <Filter className="mr-2 size-3.5" strokeWidth={1.5} />
              )}
              Генерирай
            </Button>
            {rows.length > 0 && (
              <Button
                onClick={handleExport}
                variant="outline"
                className="h-10 rounded-xl border-border px-5 text-[10px] sm:text-[11px] font-medium tracking-widest uppercase transition-all hover:bg-muted/60"
              >
                <Download className="mr-2 size-3.5" strokeWidth={1.5} /> Експорт
              </Button>
            )}
          </div>
        </div>
      </BentoCard>

      {/* Summary Stat Cards */}
      {hasSearched && !isLoading && rows.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <BentoCard className="rounded-2xl border border-rose-200/80 bg-rose-50/20 p-3.5 sm:p-4 shadow-none dark:border-rose-900/50 dark:bg-rose-950/10">
            <div className="mb-1.5 flex items-center gap-2.5 text-rose-500">
              <AlertCircle className="size-4" strokeWidth={1.5} />
              <span className="text-[10px] sm:text-[11px] font-medium tracking-[0.2em] uppercase">
                Общо длъжници (
                {month === "all"
                  ? `цяла ${year}`
                  : `${months.find((m) => m.value === month)?.label} ${year}`}
                )
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-light tracking-tight text-rose-600">
              {rows.length} <span className="text-base sm:text-lg">души</span>
            </p>
          </BentoCard>

          <BentoCard className="rounded-2xl border border-amber-200/80 bg-amber-50/20 p-3.5 sm:p-4 shadow-none dark:border-amber-900/50 dark:bg-amber-950/10">
            <div className="mb-1.5 flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
              <Users className="size-4" strokeWidth={1.5} />
              <span className="text-[10px] sm:text-[11px] font-medium tracking-[0.2em] uppercase">
                Общо неплатени месеци
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-light tracking-tight text-amber-700 dark:text-amber-300">
              {totalUnpaidMonths}{" "}
              <span className="text-base sm:text-lg">месеца</span>
            </p>
          </BentoCard>
        </div>
      )}

      {/* Results Table Card */}
      <BentoCard className="overflow-hidden rounded-2xl border border-border/80 bg-card p-0 shadow-none">
        <div className="flex items-center justify-between border-b border-border p-3.5 sm:p-4">
          <h3 className="flex items-center gap-2 text-[10px] sm:text-[11px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
            <Users className="size-3.5 text-primary" strokeWidth={1.5} />
            Списък на длъжници
          </h3>
          {hasSearched && (
            <Badge
              variant={rows.length > 0 ? "destructive" : "outline"}
              className="rounded-full border-none px-3 py-0.5 text-[10px] font-medium tracking-widest uppercase"
            >
              {rows.length} длъжници
            </Badge>
          )}
        </div>

        {isLoading ? (
          <div className="p-8 sm:p-12 text-center">
            <Loader2
              className="mx-auto mb-3 size-8 animate-spin text-muted-foreground/60"
              strokeWidth={1.5}
            />
            <p className="text-[10px] sm:text-[11px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
              Проверка на плащания...
            </p>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-8 sm:p-12 text-center text-emerald-600">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/30">
              <Users className="size-6" strokeWidth={1.5} />
            </div>
            <p className="text-[10px] sm:text-[11px] font-medium tracking-[0.2em] uppercase">
              Браво! Всички са платили.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow className="h-14 border-none hover:bg-transparent">
                    <TableHead className="px-6 text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
                      Член
                    </TableHead>
                    <TableHead className="text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
                      Неплатени месеци
                    </TableHead>
                    <TableHead className="text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
                      Последно плащане
                    </TableHead>
                    <TableHead className="text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
                      Контакти
                    </TableHead>
                    <TableHead className="pr-6 text-right text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
                      Действие
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow
                      key={row.member.id}
                      className="border-border/70 transition-colors hover:bg-muted/40"
                    >
                      <TableCell className="px-6 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/members/${row.member.id}/sales`}
                            className="text-sm font-medium text-foreground hover:text-primary hover:underline"
                          >{`${row.member.firstName} ${row.member.lastName}`}</Link>
                          {row.member.familyId && (
                            <Badge variant="outline" className="text-[10px]">
                              Семеен
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-[10px] font-light tracking-widest text-rose-500 uppercase dark:text-rose-400">
                          {row.unpaidMonths.length} неплатени мес.
                        </p>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1 max-w-60">
                          {row.unpaidMonths.map((m) => (
                            <Badge
                              key={m}
                              variant="secondary"
                              className="text-[10px] font-medium"
                            >
                              {SHORT_MONTHS[m] || m}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.lastPaymentDate ? (
                          <div>
                            <p className="font-medium text-foreground">
                              {new Date(row.lastPaymentDate).toLocaleDateString(
                                "bg-BG",
                                { timeZone: "Europe/Sofia" }
                              )}
                            </p>
                            {row.lastPaymentAmount != null && (
                              <p>{formatPrice(row.lastPaymentAmount)}</p>
                            )}
                          </div>
                        ) : (
                          <span>Няма плащане</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Mail
                              className="size-3.5 text-muted-foreground/60"
                              strokeWidth={1.5}
                            />
                            {row.member.email || "—"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {row.member.phone || "—"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="pr-6 text-right">
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          className="h-9 rounded-xl px-4 text-[10px] font-medium tracking-widest text-muted-foreground uppercase transition-all hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                        >
                          <Link
                            href={`/marketing/composer?memberId=${row.member.id}`}
                          >
                            Напомняне
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-col divide-y divide-border md:hidden">
              {rows.map((row) => (
                <div key={row.member.id} className="flex flex-col gap-3 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/members/${row.member.id}/sales`}
                      className="text-sm font-medium text-foreground hover:text-primary hover:underline"
                    >{`${row.member.firstName} ${row.member.lastName}`}</Link>
                    <Badge variant="destructive" className="text-[10px]">
                      {row.unpaidMonths.length} мес.
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {row.unpaidMonths.map((m) => (
                      <Badge
                        key={m}
                        variant="secondary"
                        className="text-[10px]"
                      >
                        {SHORT_MONTHS[m] || m}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-col gap-1 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
                    <span>
                      Последно плащане:{" "}
                      {row.lastPaymentDate
                        ? `${new Date(row.lastPaymentDate).toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia" })} (${formatPrice(row.lastPaymentAmount || 0)})`
                        : "Няма плащане"}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Mail className="size-3.5" />
                      {row.member.email || "—"}
                    </span>
                    <span>{row.member.phone || "—"}</span>
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-10 w-full rounded-xl text-[10px] font-medium tracking-widest uppercase"
                  >
                    <Link
                      href={`/marketing/composer?memberId=${row.member.id}`}
                    >
                      Напомняне
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}
      </BentoCard>
    </div>
  );
};

export default LiabilitiesReport;
