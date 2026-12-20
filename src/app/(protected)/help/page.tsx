import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  Calendar,
  Compass,
  FileText,
  HelpCircle,
  Landmark,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Ръководство и Помощ | БК Гълъбово",
  description:
    "Карта на модулите, 4-стъпково въвеждане на нов администратор и речник на термините.",
};

const ONBOARDING_STEPS = [
  {
    step: "Стъпка 1",
    title: "Ден 1 — Ориентация и звено",
    description:
      "Изберете активното звено от горния превключвател (БК Гълъбово или Recovery Zone), прегледайте Таблото за текущите KPI и проверете данните на клуба в Настройки → Общи.",
    links: [
      { label: "Начално табло", href: "/dashboard" },
      { label: "Общи настройки", href: "/settings" },
    ],
  },
  {
    step: "Стъпка 2",
    title: "Ежедневна административна работа",
    description:
      "Обработвайте нови запитвания, поддържайте картотеката на членовете, отбелязвайте присъствия в Графика и отразявайте постъпленията в Дневник продажби.",
    links: [
      { label: "Членове", href: "/members" },
      { label: "График", href: "/schedule" },
      { label: "Дневник продажби", href: "/sales" },
    ],
  },
  {
    step: "Стъпка 3",
    title: "Състезателен и отчетен цикъл (ММС)",
    description:
      "Турнирът се планира в Графика → отчита се като Командировка с фактури в Счетоводство → протоколите се качват в Класирания → разходите се разпределят в Субсидии → обобщават се в ММС.",
    links: [
      { label: "Счетоводство", href: "/accounting" },
      { label: "Класирания", href: "/reports/standings" },
      { label: "Субсидии", href: "/reports/subsidies" },
      { label: "Модул ММС", href: "/mms" },
    ],
  },
  {
    step: "Стъпка 4",
    title: "Критични и необратими действия",
    description:
      "Изтриването на записи, управлението на потребителски роли, одитният лог и архивирането (Backup) са отделени в системните настройки. Винаги проверявайте активното звено преди редакция.",
    links: [
      { label: "Екип и роли", href: "/settings/team" },
      { label: "Архивиране", href: "/settings/backup" },
    ],
  },
];

const WORKFLOW_CHAINS = [
  {
    icon: Trophy,
    title: "Спортен цикъл и ММС отчетност",
    chain:
      "График (Турнир) → Счетоводство (Командировка + Фактури) → Класирания (Протоколи) → Субсидии → ММС",
    note: "Модул ММС извлича автоматично данни от картотеката, графика, класиранията и субсидиите, без да ги дублира.",
  },
  {
    icon: Users,
    title: "Членове, Родителски портал и Декларации",
    chain:
      "Запитване → Член / Семейство → Родителски достъп → Декларации / Документи → Присъствия",
    note: "Одобрените родителски заявки и подписани декларации се свързват директно с профила на състезателя.",
  },
  {
    icon: Briefcase,
    title: "Финансова верига и справки",
    chain:
      "Каталози / Цени → Дневник продажби → Отчети (Финансов / Задължения / Годишен)",
    note: "Дневникът събира текущите продажби, а Отчетите агрегират приходите, задълженията и наличностите.",
  },
];

const GLOSSARY = [
  {
    term: "РСК",
    meaning:
      "Програма за развитие на спортните клубове към Министерството на младежта и спорта (ММС).",
  },
  {
    term: "ДСК",
    meaning:
      "Държавен спортен календар — ДЛШ, ДОП, Зони и утвърдени национални турнири по бадминтон.",
  },
  {
    term: "МСК",
    meaning:
      "Международен спортен календар — международни турнири с участие на клубни или национални състезатели.",
  },
  {
    term: "ЗФВС",
    meaning:
      "Закон за физическото възпитание и спорта — регистрация на клуба и треньорите в регистъра на ММС.",
  },
  {
    term: "Картотека",
    meaning:
      "Официално картотекирани състезатели на клуба за съответната състезателна година в БФ Бадминтон.",
  },
  {
    term: "Командировка (НКС)",
    meaning:
      "Заповед, протокол на УС, ведомост за дневни/пътни/нощувки и доклад по Наредбата за командировките в страната.",
  },
];

export default function HelpPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <HelpCircle className="size-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Ръководство и Помощ за администратори
            </h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Кратък ориентир за структурата на системата, връзките между модулите
            и безопасната ежедневна работа.
          </p>
        </div>
        <Badge variant="outline" className="w-fit gap-1.5 px-3 py-1 text-xs">
          <Compass className="size-3.5 text-primary" />
          БК Гълъбово &amp; Recovery Zone
        </Badge>
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="size-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">
            Въвеждане на нов администратор (4 стъпки)
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {ONBOARDING_STEPS.map((item) => (
            <Card key={item.step} className="border-border/80">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <Badge variant="secondary" className="text-[11px]">
                    {item.step}
                  </Badge>
                </div>
                <CardTitle className="mt-1 text-base">{item.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p className="leading-relaxed">{item.description}</p>
                <div className="flex flex-wrap gap-2">
                  {item.links.map((lnk) => (
                    <Link
                      key={lnk.href}
                      href={lnk.href}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      {lnk.label}
                      <ArrowRight className="size-3" />
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Landmark className="size-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">
            Как са свързани основните модули
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {WORKFLOW_CHAINS.map((wf) => {
            const Icon = wf.icon;
            return (
              <Card key={wf.title} className="border-border/80">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Icon className="size-4 text-primary" />
                    {wf.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <p className="rounded-lg bg-muted/60 p-2.5 font-medium text-foreground">
                    {wf.chain}
                  </p>
                  <p className="leading-relaxed text-muted-foreground">
                    {wf.note}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="border-border/80 lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-4 text-primary" />
              Речник на термините и съкращенията
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2">
              {GLOSSARY.map((g) => (
                <div
                  key={g.term}
                  className="rounded-xl border border-border/60 bg-muted/30 p-3"
                >
                  <dt className="text-sm font-semibold text-foreground">
                    {g.term}
                  </dt>
                  <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {g.meaning}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-foreground">
              <ShieldCheck className="size-4 text-amber-600 dark:text-amber-400" />
              Безопасна работа
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-start gap-2">
              <Calendar className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Винаги проверявайте активното звено горе вляво (БК Гълъбово или
                Recovery Zone) преди въвеждане на данни.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Необратими действия като изтриване на проект за ММС, промяна на
                роли или възстановяване на бекъп изискват изрично потвърждение.
              </span>
            </div>
          </CardContent>
        </Card>
      </section>

      <section>
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Compass className="size-4 text-primary" />
              Споделени под-маршрути и пренасочвания
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
                <dt className="text-sm font-semibold text-foreground">
                  /sales, /sales/paid, /sales/pending
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Една и съща таблица за продажби с предварително приложен
                  филтър по статус (Всички / Платени / Чакащи).
                </dd>
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
                <dt className="text-sm font-semibold text-foreground">
                  /inquiries и под-статусите
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Филтрирани табове (Нови, Свързани, Записани, Архивирани) върху
                  общия списък със запитвания.
                </dd>
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
                <dt className="text-sm font-semibold text-foreground">
                  Пренасочени стари адреси
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  /finances/recovery/* → /catalogs/recovery/*, /finances/prices
                  → /catalogs, /families → /members/families.
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
