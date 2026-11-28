import { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { getSiteConfig } from "@/config/sites";
import { getAllDeclarationsAction } from "@/lib/actions/declarations";
import { getAuthUserFromSessionCookie } from "@/lib/auth-utils";

import DeclarationsClient from "./DeclarationsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Подписани декларации | БК Гълъбово",
  description:
    "Подписани декларации за информирано съгласие с преглед, печат и връзка към профила на члена.",
};

export default async function DeclarationsPage() {
  const user = await getAuthUserFromSessionCookie();
  if (!user) {
    redirect("/login");
  }

  const cookieStore = await cookies();
  const activeBranch =
    cookieStore.get("activeBranch")?.value ||
    getSiteConfig().id ||
    "bkgalabovo";

  const res = await getAllDeclarationsAction(activeBranch);
  const initialDeclarations = res.success && res.data ? res.data : [];

  return <DeclarationsClient initialDeclarations={initialDeclarations} />;
}
