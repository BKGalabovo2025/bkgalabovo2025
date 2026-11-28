import {
  addDoc,
  CollectionReference,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";

import {
  getMembersCollection,
  getMembersQuery,
} from "@/lib/firebase-collections";
import { docToMember } from "@/mappers/member.mapper";
import { Member } from "@/types/member.types";

/**
 * Fetches a single member by their ID from Firestore.
 */
export const fetchMemberById = async (id: string): Promise<Member | null> => {
  const memberRef = doc(getMembersCollection(), id);
  const docSnap = await getDoc(memberRef);
  return docToMember(docSnap);
};

/**
 * Fetches all members from Firestore, sorted by lastName.
 * @param siteId - Optional siteId to filter by (uses active site config if not provided)
 */
export const fetchAllMembers = async (siteId?: string): Promise<Member[]> => {
  const membersCollection = getMembersCollection();
  const q =
    siteId === "recoveryzone"
      ? query(
          membersCollection,
          where("isRecoveryMember", "==", true),
          orderBy("lastName", "asc"),
          limit(1000)
        )
      : siteId
        ? query(
            membersCollection,
            where("siteId", "==", siteId),
            orderBy("lastName", "asc"),
            limit(1000)
          )
        : query(getMembersQuery(), orderBy("lastName", "asc"), limit(1000));

  const querySnapshot = await getDocs(q);

  return querySnapshot.docs.map(docToMember).filter(Boolean) as Member[];
};

/**
 * Adds a new member document to Firestore.
 */
export const createMemberDocument = async (
  data: Record<string, unknown>
): Promise<string> => {
  const cleanData: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      cleanData[k] = v;
    }
  }
  const docRef = await addDoc(
    getMembersCollection() as CollectionReference<unknown>,
    cleanData
  );
  return docRef.id;
};

/**
 * Updates an existing member document in Firestore.
 */
export const updateMemberDocument = async (
  id: string,
  data: Record<string, unknown>
): Promise<void> => {
  const cleanData: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      cleanData[k] = v;
    }
  }
  const memberRef = doc(getMembersCollection(), id);
  await updateDoc(memberRef, cleanData);
};

/**
 * Deletes a member document from Firestore.
 */
export const deleteMemberDocument = async (id: string): Promise<void> => {
  const memberRef = doc(getMembersCollection(), id);
  await deleteDoc(memberRef);
};

/**
 * Helper to get raw member data (e.g. for avatar check before update)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const fetchRawMemberData = async (id: string): Promise<any | null> => {
  const memberRef = doc(getMembersCollection(), id);
  const docSnap = await getDoc(memberRef);
  return docSnap.exists() ? docSnap.data() : null;
};
