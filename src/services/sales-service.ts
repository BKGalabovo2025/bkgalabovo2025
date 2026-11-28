import {
  deleteDoc,
  doc,
  DocumentSnapshot,
  getDoc,
  getDocs,
  limit,
  query,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

import { getSiteConfig } from "@/config/sites";
import { getSaleByIdAction } from "@/lib/actions/sales";
import { getSalesCollection, getSalesQuery } from "@/lib/firebase-collections";
import { Sale } from "@/types";

export const docToSale = (doc: DocumentSnapshot): Sale | null => {
  if (!doc.id || !doc.exists()) {
    return null;
  }
  const data = doc.data();

  try {
    let saleDate = new Date();
    if (data.saleDate) {
      if (typeof data.saleDate.toDate === "function") {
        saleDate = data.saleDate.toDate();
      } else if (
        typeof data.saleDate === "string" ||
        typeof data.saleDate === "number"
      ) {
        saleDate = new Date(data.saleDate);
      }
    }

    let createdAt = new Date();
    if (data.createdAt) {
      if (typeof data.createdAt.toDate === "function") {
        createdAt = data.createdAt.toDate();
      } else if (
        typeof data.createdAt === "string" ||
        typeof data.createdAt === "number"
      ) {
        createdAt = new Date(data.createdAt);
      }
    }

    if (isNaN(saleDate.getTime())) saleDate = new Date();
    if (isNaN(createdAt.getTime())) createdAt = new Date();

    return {
      id: doc.id,
      siteId: data.siteId,
      memberId: data.memberId,
      saleDate: saleDate.toISOString(),
      items: data.items || [],
      status: data.status || "completed",
      currency: data.currency || "EUR",
      totalAmount: Number(data.totalAmount) || 0,
      isPaid: typeof data.isPaid === "boolean" ? data.isPaid : true,
      paymentMethod: data.paymentMethod || "В брой",
      note: data.note || "",
      type: data.type || "inventory",
      targetMonths: Array.isArray(data.targetMonths)
        ? data.targetMonths
        : undefined,
      memberIdsForAttendance: Array.isArray(data.memberIdsForAttendance)
        ? data.memberIdsForAttendance
        : undefined,
      createdAt: createdAt.toISOString(),
    };
  } catch (error) {
    console.error("Error parsing sale %s", doc.id, error);
    return null;
  }
};

export const getSales = async (): Promise<Sale[]> => {
  const q = query(getSalesQuery(), limit(1000));
  const querySnapshot = await getDocs(q);
  const sales = querySnapshot.docs.map(docToSale).filter(Boolean) as Sale[];
  return sales.sort(
    (a, b) => new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
  );
};

export const getSalesByMemberIds = async (
  memberIds: string[]
): Promise<Sale[]> => {
  if (!memberIds || memberIds.length === 0) return [];

  const q1 = query(
    getSalesQuery(),
    where("memberId", "in", memberIds.slice(0, 30))
  );
  const q2 = query(
    getSalesQuery(),
    where(
      "memberIdsForAttendance",
      "array-contains-any",
      memberIds.slice(0, 10)
    )
  );

  const [snapshot1, snapshot2] = await Promise.all([getDocs(q1), getDocs(q2)]);

  const map = new Map<string, Sale>();

  snapshot1.docs.forEach((doc) => {
    const sale = docToSale(doc);
    if (sale) map.set(sale.id, sale);
  });

  snapshot2.docs.forEach((doc) => {
    const sale = docToSale(doc);
    if (sale) map.set(sale.id, sale);
  });

  const sales = Array.from(map.values());
  return sales.sort(
    (a, b) => new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
  );
};

export const getSalesByMemberId = async (memberId: string): Promise<Sale[]> => {
  if (!memberId) return [];

  const q1 = query(
    getSalesQuery(),
    where("memberId", "==", memberId),
    limit(500)
  );
  const q2 = query(
    getSalesQuery(),
    where("memberIdsForAttendance", "array-contains", memberId),
    limit(500)
  );

  const [snapshot1, snapshot2] = await Promise.all([getDocs(q1), getDocs(q2)]);

  const map = new Map<string, Sale>();

  snapshot1.docs.forEach((doc) => {
    const sale = docToSale(doc);
    if (sale) map.set(sale.id, sale);
  });

  snapshot2.docs.forEach((doc) => {
    const sale = docToSale(doc);
    if (sale) map.set(sale.id, sale);
  });

  const sales = Array.from(map.values());
  return sales.sort(
    (a, b) => new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
  );
};

function getSofiaYearMonth(dateInput: string | Date): {
  year: number;
  month: number;
} {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return { year: 0, month: 0 };
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Sofia",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  return {
    year: Number(parts.find((p) => p.type === "year")?.value || "0"),
    month: Number(parts.find((p) => p.type === "month")?.value || "0"),
  };
}

export function doesSaleCoverMonth(
  sale: Sale,
  year: number,
  month: number
): boolean {
  if (sale.isPaid === false || sale.status === "cancelled") return false;
  const monthStr = `${year}-${String(month).padStart(2, "0")}`;
  const targetMonths = (sale as { targetMonths?: string[] }).targetMonths;
  if (Array.isArray(targetMonths) && targetMonths.length > 0) {
    return targetMonths.includes(monthStr);
  }
  const isPureInventorySale =
    sale.type === "inventory" &&
    Array.isArray(sale.items) &&
    sale.items.length > 0 &&
    sale.items.every(
      (item) =>
        Boolean((item as { productId?: string }).productId) &&
        !(item as { serviceId?: string }).serviceId
    );
  if (isPureInventorySale) return false;
  const { year: saleYear, month: saleMonth } = getSofiaYearMonth(sale.saleDate);
  return saleYear === year && saleMonth === month;
}

export const hasMemberPaidForMonth = async (
  memberId: string,
  year: number,
  month: number
): Promise<boolean> => {
  const sales = await getSalesByMemberId(memberId);
  return sales.some((sale) => doesSaleCoverMonth(sale, year, month));
};

export const getSaleById = async (id: string): Promise<Sale | null> => {
  if (!id) return null;
  try {
    const saleRef = doc(getSalesCollection(), id);
    const docSnap = await getDoc(saleRef);
    if (docSnap.exists()) {
      const sale = docToSale(docSnap);
      if (sale) return sale;
    }
  } catch (clientErr) {
    console.warn(
      "Client getSaleById failed, falling back to server action:",
      clientErr
    );
  }

  // Resilient fallback via Server Action with automatic dual-DB failover
  try {
    const res = await getSaleByIdAction(id);
    if (res.success && res.data) {
      return res.data;
    }
  } catch (serverErr) {
    console.error("Server fallback getSaleByIdAction also failed:", serverErr);
  }

  return null;
};

export const updateSale = async (
  id: string,
  data: Partial<Omit<Sale, "id" | "createdAt">>
): Promise<void> => {
  if (!id) throw new Error("Sale ID is required for update.");
  const saleRef = doc(getSalesCollection(), id);

  const dataToUpdate: { [key: string]: unknown } = { ...data };
  if (data.saleDate) {
    dataToUpdate.saleDate = Timestamp.fromDate(new Date(data.saleDate));
  }

  // Only set siteId if not already present in the update data
  // This preserves the original siteId of the sale document
  if (!dataToUpdate.siteId) {
    const activeSiteId = getSiteConfig().id;
    dataToUpdate.siteId = activeSiteId;
  }

  await updateDoc(saleRef, dataToUpdate);
};

export const deleteSale = async (id: string): Promise<void> => {
  if (!id) throw new Error("Sale ID is required for deletion.");
  const saleRef = doc(getSalesCollection(), id);
  await deleteDoc(saleRef);
};
