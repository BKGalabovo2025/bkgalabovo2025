import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function NewRecoverySessionRedirectPage() {
  redirect("/catalogs/recovery/new");
}
