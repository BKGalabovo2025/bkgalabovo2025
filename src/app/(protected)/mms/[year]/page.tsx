import type { Metadata } from "next";

import { MmsWorkspaceClient } from "@/components/mms/MmsWorkspaceClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<Metadata> {
  const { year } = await params;
  return {
    title: `ММС ${year} | Бадминтон клуб Гълъбово`,
  };
}

export default async function MmsYearPage({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  await params;
  return <MmsWorkspaceClient />;
}
