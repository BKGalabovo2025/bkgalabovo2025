"use client";

import { useEffect, useState } from "react";

import { getClubFeeServicesAction } from "@/lib/actions/services";
import { ClubFeeOption, DEFAULT_CLUB_FEES } from "@/lib/services-fees";

/**
 * Hook that provides formatted training and membership fee options.
 * Fetches dynamic fees via cached Server Action (zero redundant client reads).
 */
export function useClubFeeServices() {
  const [feeOptions, setFeeOptions] =
    useState<ClubFeeOption[]>(DEFAULT_CLUB_FEES);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    // Load the latest fee options via cached Server Action (zero redundant client reads)
    getClubFeeServicesAction()
      .then((res) => {
        if (!isCancelled && res?.success && res.data && res.data.length > 0) {
          setFeeOptions(res.data);
        }
      })
      .catch(() => {
        // Fallback to default club fees silently
      })
      .finally(() => {
        if (!isCancelled) setLoading(false);
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  return {
    feeOptions,
    loading,
    /** Filtered subset: only monthly subscriptions */
    monthlySubscriptions: feeOptions.filter((f) => f.type === "Абонамент"),
    /** Filtered subset: one-time visits and personal sessions */
    oneTimeAndPersonal: feeOptions.filter(
      (f) => f.type === "Еднократно плащане"
    ),
  };
}
