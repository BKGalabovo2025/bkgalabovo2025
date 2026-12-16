import type { Metadata } from "next";

import { StandingsSectionView } from "@/components/reports/views/StandingsSectionView";

export const metadata: Metadata = {
  title: "Класирания на състезатели | Справки | БК Гълъбово",
  description:
    "Пълен отчет на всички класирания на клубните състезатели по възрастови групи, дисциплини и заети места.",
};

export default function ReportsStandingsPage() {
  return <StandingsSectionView />;
}
