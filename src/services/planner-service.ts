import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import { INITIAL_BWF_EXERCISES } from "@/lib/badminton-exercises";
import { db } from "@/lib/firebase";
import {
  AnnualPlan,
  Exercise,
  PlannerSession,
  SessionAttendance,
  TrainingTemplate,
} from "@/types/planner.types";

const EXERCISES_COLLECTION = "exercises";
const SESSIONS_COLLECTION = "planner_sessions";
const ATTENDANCE_COLLECTION = "training_attendance";
const FOCUS_TAGS_COLLECTION = "focus_tags";
const ANNUAL_PLANS_COLLECTION = "annual_plans";
const TRAINING_TEMPLATES_COLLECTION = "training_templates";

export const plannerService = {
  // ================= EXERCISES =================
  async getExercises(siteId: string): Promise<Exercise[]> {
    const q = query(
      collection(db, EXERCISES_COLLECTION),
      where("siteId", "==", siteId),
      orderBy("createdAt", "desc")
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) => ({ id: doc.id, ...doc.data() }) as Exercise
    );
  },

  async addExercise(
    siteId: string,
    data: Omit<Exercise, "id" | "siteId" | "createdAt" | "updatedAt">
  ): Promise<string> {
    const newDocRef = doc(collection(db, EXERCISES_COLLECTION));
    const exercise: Omit<Exercise, "id"> = {
      ...data,
      siteId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(newDocRef, exercise);
    return newDocRef.id;
  },

  async updateExercise(id: string, data: Partial<Exercise>): Promise<void> {
    const docRef = doc(db, EXERCISES_COLLECTION, id);
    await updateDoc(docRef, { ...data, updatedAt: new Date().toISOString() });
  },

  async deleteExercise(id: string): Promise<void> {
    await deleteDoc(doc(db, EXERCISES_COLLECTION, id));
  },

  async injectSeedExercises(siteId: string): Promise<number> {
    // First, fetch existing to avoid duplicates
    const existing = await this.getExercises(siteId);
    const existingNames = new Set(existing.map((e) => e.name));

    const batch = writeBatch(db);
    let addedCount = 0;

    INITIAL_BWF_EXERCISES.forEach((ex) => {
      if (!existingNames.has(ex.name)) {
        const docRef = doc(collection(db, EXERCISES_COLLECTION));
        batch.set(docRef, {
          ...ex,
          siteId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        addedCount++;
      }
    });

    if (addedCount > 0) {
      await batch.commit();
    }

    return addedCount;
  },

  // ================= SESSIONS =================
  async getSessions(siteId: string): Promise<PlannerSession[]> {
    const q = query(
      collection(db, SESSIONS_COLLECTION),
      where("siteId", "==", siteId),
      orderBy("date", "desc")
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) => ({ id: doc.id, ...doc.data() }) as PlannerSession
    );
  },

  async getSessionsByCampId(
    siteId: string,
    campId: string
  ): Promise<PlannerSession[]> {
    const q = query(
      collection(db, SESSIONS_COLLECTION),
      where("siteId", "==", siteId),
      where("campId", "==", campId),
      orderBy("date", "asc")
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) => ({ id: doc.id, ...doc.data() }) as PlannerSession
    );
  },

  async addSession(
    siteId: string,
    data: Omit<PlannerSession, "id" | "siteId" | "createdAt" | "updatedAt">
  ): Promise<string> {
    const newDocRef = doc(collection(db, SESSIONS_COLLECTION));
    const session: Omit<PlannerSession, "id"> = JSON.parse(
      JSON.stringify({
        ...data,
        siteId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    );
    await setDoc(newDocRef, session);
    return newDocRef.id;
  },

  async updateSession(
    id: string,
    data: Partial<PlannerSession>
  ): Promise<void> {
    const docRef = doc(db, SESSIONS_COLLECTION, id);
    const sanitized = JSON.parse(
      JSON.stringify({ ...data, updatedAt: new Date().toISOString() })
    );
    await updateDoc(docRef, sanitized);
  },

  async deleteSession(id: string): Promise<void> {
    const docRef = doc(db, SESSIONS_COLLECTION, id);
    await deleteDoc(docRef);
  },

  // ================= ATTENDANCE =================
  async saveAttendanceBatch(
    siteId: string,
    sessionId: string,
    attendanceData: Omit<
      SessionAttendance,
      "id" | "siteId" | "sessionId" | "createdAt" | "updatedAt"
    >[]
  ): Promise<void> {
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();
    attendanceData.forEach((att) => {
      const docRef = doc(
        db,
        ATTENDANCE_COLLECTION,
        `${sessionId}_${att.memberId}`
      );
      batch.set(docRef, {
        ...att,
        sessionId,
        siteId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    });
    await batch.commit();

    // Bidirectional sync: if this planner_session is linked to a schedule event, mirror attendance to events.attendees
    try {
      const sessionSnap = await getDoc(doc(db, SESSIONS_COLLECTION, sessionId));
      const scheduleEventId = sessionSnap.exists()
        ? (sessionSnap.data()?.scheduleEventId as string | undefined)
        : undefined;
      if (scheduleEventId) {
        const eventRef = doc(db, "events", scheduleEventId);
        const eventSnap = await getDoc(eventRef);
        if (eventSnap.exists()) {
          const existingAttendees: Array<Record<string, unknown>> =
            eventSnap.data()?.attendees || [];
          const byMemberId = new Map<string, Record<string, unknown>>();
          existingAttendees.forEach((a) => {
            if (typeof a.memberId === "string") {
              byMemberId.set(a.memberId, a);
            }
          });
          await Promise.all(
            attendanceData.map(async (att) => {
              const prev = byMemberId.get(att.memberId) || {};
              let resolvedName = (prev.name as string) || "";
              if (!resolvedName) {
                try {
                  const memberSnap = await getDoc(
                    doc(db, "members", att.memberId)
                  );
                  if (memberSnap.exists()) {
                    const m = memberSnap.data() as {
                      firstName?: string;
                      lastName?: string;
                      name?: string;
                    };
                    resolvedName =
                      `${m.firstName || ""} ${m.lastName || ""}`.trim() ||
                      m.name ||
                      "";
                  }
                } catch {
                  // Ignore member lookup failure
                }
              }
              byMemberId.set(att.memberId, {
                ...prev,
                memberId: att.memberId,
                name: resolvedName || att.memberId,
                attended: true,
                paymentStatus: (prev.paymentStatus as string) || "unpaid",
              });
            })
          );
          const mergedAttendees = Array.from(byMemberId.values()).filter(
            (a) => a.attended
          );
          await updateDoc(eventRef, {
            attendees: mergedAttendees,
            attendeeMemberIds: mergedAttendees.map((a) => a.memberId),
          });
        }
      }
    } catch (syncErr) {
      console.warn("Schedule event attendance sync warning:", syncErr);
    }

    // Auto-evaluate skill levels asynchronously.
    // We pass data directly to avoid circular import chains.
    import("./skill-evaluation-service")
      .then(({ evaluateMemberSkillLevelFromData }) => {
        attendanceData.forEach(async (att) => {
          try {
            // Load beep tests and assessments for this member
            const [beepMod, assessMod] = await Promise.all([
              import("./beep-test-service"),
              import("./assessment-service"),
            ]);
            const [allAtt, beepTests, assessments] = await Promise.all([
              plannerService.getMemberAttendance(siteId, att.memberId),
              beepMod.beepTestService.getMemberResults(siteId, att.memberId),
              assessMod.getAssessmentsByMemberId(att.memberId),
            ]);
            await evaluateMemberSkillLevelFromData(
              att.memberId,
              allAtt,
              beepTests,
              assessments
            );
          } catch (err) {
            console.error("skill-eval error for", att.memberId, err);
          }
        });
      })
      .catch(console.error);
  },

  async getMemberAttendance(
    siteId: string,
    memberId: string
  ): Promise<SessionAttendance[]> {
    const q = query(
      collection(db, ATTENDANCE_COLLECTION),
      where("siteId", "==", siteId),
      where("memberId", "==", memberId),
      orderBy("date", "desc")
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) => ({ id: doc.id, ...doc.data() }) as SessionAttendance
    );
  },

  async getAttendanceBySite(siteId: string): Promise<SessionAttendance[]> {
    const q = query(
      collection(db, ATTENDANCE_COLLECTION),
      where("siteId", "==", siteId)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) => ({ id: doc.id, ...doc.data() }) as SessionAttendance
    );
  },

  // ================= ANNUAL PLANS & TEMPLATES =================
  async getAnnualPlans(siteId: string): Promise<AnnualPlan[]> {
    const q = query(
      collection(db, ANNUAL_PLANS_COLLECTION),
      where("siteId", "==", siteId)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) => ({ id: doc.id, ...doc.data() }) as AnnualPlan
    );
  },

  async updateAnnualPlan(id: string, data: Partial<AnnualPlan>): Promise<void> {
    const docRef = doc(db, ANNUAL_PLANS_COLLECTION, id);
    await updateDoc(docRef, { ...data, updatedAt: new Date().toISOString() });
  },

  async getTrainingTemplates(siteId: string): Promise<TrainingTemplate[]> {
    const q = query(
      collection(db, TRAINING_TEMPLATES_COLLECTION),
      where("siteId", "==", siteId)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) => ({ id: doc.id, ...doc.data() }) as TrainingTemplate
    );
  },

  // ================= SETTINGS / TAGS =================
  async getFocusTags(siteId: string): Promise<string[]> {
    try {
      const q = query(
        collection(db, FOCUS_TAGS_COLLECTION),
        where("siteId", "==", siteId)
      );
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        return [
          "Обща Подготовка",
          "Clear",
          "Smash",
          "Drop",
          "Мрежа",
          "Защита",
          "Двойки",
          "Сингъл",
          "ОФП",
        ];
      }

      // Assuming documents have a 'name' field
      return snapshot.docs.map((doc) => doc.data().name as string);
    } catch {
      return [
        "Обща Подготовка",
        "Clear",
        "Smash",
        "Drop",
        "Мрежа",
        "Защита",
        "Двойки",
        "Сингъл",
        "ОФП",
      ];
    }
  },
};
