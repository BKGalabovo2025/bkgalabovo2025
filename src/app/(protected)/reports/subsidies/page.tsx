import type { Metadata } from "next";

import { SubsidiesSectionView } from "@/components/reports/views/SubsidiesSectionView";

export const metadata: Metadata = {
  title: "Отчет по субсидии | Справки | БК Гълъбово",
  description:
    "Конструктор за финансов отчет по общински и министерски субсидии с автоматично комбиниране на командировки до 0.00 €.",
};

export default function ReportsSubsidiesPage() {
  return <SubsidiesSectionView />;
}
