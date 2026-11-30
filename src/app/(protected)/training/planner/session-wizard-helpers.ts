import { v4 as uuidv4 } from "uuid";

import { getAllMembers } from "@/services/member-service";
import { getEventById } from "@/services/schedule-service";
import {
  Exercise,
  LocationType,
  PlannerSession,
  SessionBlock,
  SessionBlockItem,
  TrainingMode,
} from "@/types/planner.types";

export type WizardStep = 1 | 2 | 3;
export type SessionPhase = "warmup" | "main" | "cooldown";
export type StationPhaseType = "warmup" | "main" | "cooldown";

export const matchesCategoryFilter = (
  ex: Exercise,
  selectedCategory: string
) => {
  if (selectedCategory === "all") return true;
  if (selectedCategory === "beach")
    return Boolean(ex.location?.includes("beach"));
  if (selectedCategory === "circuit")
    return ex.name.toLowerCase().includes("станция");
  if (selectedCategory === "tactical")
    return (
      ex.category === "tactics" || ex.name.toLowerCase().includes("мулти-шатъл")
    );
  if (selectedCategory === "quiz")
    return (
      Boolean(ex.category?.toLowerCase().includes("quiz")) ||
      ex.name.toLowerCase().includes("викторина") ||
      ex.name.toLowerCase().includes("тест") ||
      ex.name.toLowerCase().includes("правилник")
    );
  return ex.category === selectedCategory;
};

export const getPhaseName = (phase: string) => {
  if (phase === "warmup") return "Загрявка";
  if (phase === "main") return "Основна част";
  return "Разпускане (Cooldown)";
};

export const getCategoryCount = (allExercises: Exercise[], cat: string) => {
  if (cat === "all") return allExercises.length;
  if (cat === "beach")
    return allExercises.filter((ex) => ex.location?.includes("beach")).length;
  if (cat === "circuit")
    return allExercises.filter((ex) =>
      ex.name.toLowerCase().includes("станция")
    ).length;
  if (cat === "tactical")
    return allExercises.filter(
      (ex) =>
        ex.category === "tactics" ||
        ex.name.toLowerCase().includes("мулти-шатъл")
    ).length;
  if (cat === "quiz")
    return allExercises.filter(
      (ex) =>
        Boolean(ex.category?.toLowerCase().includes("quiz")) ||
        ex.name.toLowerCase().includes("викторина") ||
        ex.name.toLowerCase().includes("тест") ||
        ex.name.toLowerCase().includes("правилник")
    ).length;
  return allExercises.filter((ex) => ex.category === cat).length;
};

export const computeTargetBlocks = (
  prev: SessionBlock[],
  totalDuration: number
): SessionBlock[] => {
  const isDedicatedQuiz = prev.some((b) =>
    b.items.some((i) => i.exercise?.category === "quiz")
  );

  if (isDedicatedQuiz) {
    return prev.map((b) => {
      if (b.phase === "main") {
        const quizMins = b.items.reduce((acc, i) => acc + i.durationMinutes, 0);
        return { ...b, targetDuration: quizMins || totalDuration };
      }
      return { ...b, targetDuration: 0 };
    });
  }

  const warmupTarget = Math.round(totalDuration * 0.1);
  const cooldownTarget = Math.round(totalDuration * 0.1);
  const mainTarget = totalDuration - warmupTarget - cooldownTarget;

  if (prev.length === 0) {
    return [
      {
        id: "warmup",
        phase: "warmup",
        targetDuration: warmupTarget,
        items: [],
      },
      { id: "main", phase: "main", targetDuration: mainTarget, items: [] },
      {
        id: "cooldown",
        phase: "cooldown",
        targetDuration: cooldownTarget,
        items: [],
      },
    ];
  }
  return prev.map((b) => {
    if (b.phase === "warmup") return { ...b, targetDuration: warmupTarget };
    if (b.phase === "main") return { ...b, targetDuration: mainTarget };
    if (b.phase === "cooldown") return { ...b, targetDuration: cooldownTarget };
    return b;
  });
};

export const applyHydrationBreaks = (
  blocks: SessionBlock[]
): SessionBlock[] => {
  return blocks.map((block) => {
    let cumulative = 0;
    const newItems: SessionBlockItem[] = [];
    block.items.forEach((item) => {
      newItems.push(item);
      cumulative += item.durationMinutes;
      if (cumulative >= 20 && !item.isHydrationBreak) {
        newItems.push({
          id: uuidv4(),
          type: "exercise",
          durationMinutes: 5,
          isHydrationBreak: true,
          exercise: {
            id: "hydration-" + uuidv4(),
            name: "💧 Пауза за хидратация",
            category: "cooldown",
            description: "5 минути почивка за вода и нормализиране на пулса.",
            durationMinutes: 5,
            coachingPoints: [],
            location: [],
            ageGroups: [],
            equipment: [],
            prerequisites: [],
            intensity: 1,
            complexityLevel: 1,
            siteId: "bkgalabovo",
            createdAt: "",
            updatedAt: "",
          },
        });
        cumulative = 0;
      }
    });
    return { ...block, items: newItems };
  });
};

export const applyRainyDay = (blocks: SessionBlock[]): SessionBlock[] => {
  return blocks.map((block) => ({
    ...block,
    items: block.items.map((item) => {
      if (
        item.type === "exercise" &&
        item.exercise &&
        item.exercise.location &&
        !item.exercise.location.includes("court") &&
        (item.exercise.location.includes("beach") ||
          item.exercise.location.includes("stadium"))
      ) {
        return {
          ...item,
          exercise: {
            ...item.exercise,
            name: "🌧️ (Резерва) Вътрешна ОФП / Мобилност",
            location: ["court"],
          },
        };
      }
      return item;
    }),
  }));
};

export const extractBlocksFromSession = (
  session: PlannerSession
): SessionBlock[] => {
  if (session.blocks && session.blocks.length > 0) {
    return session.blocks.map((b) => ({
      ...b,
      items: b.items.map((item) => ({
        ...item,
        exercise: item.exercise ? { ...item.exercise } : undefined,
      })),
    }));
  }
  if (session.groupedExercises && session.groupedExercises.length > 0) {
    return ["warmup", "main", "cooldown"].map((phase) => ({
      id: phase,
      phase: phase as SessionPhase,
      targetDuration: 0,
      items:
        session.groupedExercises
          ?.find((g) => g.ageGroup === "all")
          ?.exercises.map((ex) => ({
            id: uuidv4(),
            type: "exercise",
            durationMinutes: ex.durationMinutes || 5,
            exercise: ex,
            targetGroupId: undefined,
          })) || [],
    }));
  }
  return [];
};

export const fetchAvailableParticipants = async (
  initialCampId?: string
): Promise<{ id: string; name: string }[]> => {
  if (initialCampId) {
    const campEvent = await getEventById(initialCampId);
    if (campEvent?.attendees) {
      return campEvent.attendees.map((a) => ({
        id: a.memberId,
        name: a.name,
      }));
    }
    return [];
  }
  const allMembers = await getAllMembers();
  return allMembers
    .filter((m) => m.status === "active")
    .map((m) => ({
      id: m.id,
      name: `${m.firstName} ${m.lastName}`,
    }));
};

export const mapTemplateToBlocks = (
  tmplBlocks: {
    phase: string;
    durationMinutes: number;
    exercises: { exerciseId: string; durationMinutes: number }[];
  }[],
  allExercises: Exercise[]
): SessionBlock[] => {
  return tmplBlocks.map((tb) => {
    const items: SessionBlockItem[] = tb.exercises.map((te) => {
      const resolvedExercise = allExercises.find((e) => e.id === te.exerciseId);
      return {
        id: uuidv4(),
        type: "exercise",
        durationMinutes: te.durationMinutes,
        exercise: resolvedExercise,
        targetGroupId: undefined,
      };
    });
    return {
      id: tb.phase,
      phase: tb.phase as SessionPhase,
      targetDuration: tb.durationMinutes,
      items,
    };
  });
};

export const buildSessionPayload = (params: {
  date: string;
  startTime: string;
  endTime: string;
  mode: TrainingMode;
  location: LocationType;
  customLocation: string;
  title: string;
  coachNotes: string;
  campId?: string;
  blocks: SessionBlock[];
  totalKids: number;
  isAllGroupMode: boolean;
  availableParticipants: { id: string; name: string }[];
  groups: { id: string; name: string; memberIds: string[] }[];
}): Omit<PlannerSession, "id" | "siteId" | "createdAt" | "updatedAt"> => {
  const resolvedLocation: LocationType =
    params.location === "other" && params.customLocation.trim()
      ? (params.customLocation.trim() as LocationType)
      : params.location;

  const resolvedGroups = params.isAllGroupMode
    ? [
        {
          id: "all",
          name: "Всички",
          memberIds: params.availableParticipants.map((p) => p.id),
        },
      ]
    : params.groups;

  return {
    date: params.date,
    startTime: params.startTime,
    endTime: params.endTime,
    mode: params.mode,
    location: resolvedLocation,
    title: params.title,
    coachNotes: params.coachNotes,
    status: "planned",
    campId: params.campId,
    blocks: params.blocks,
    totalKids: params.totalKids,
    targetGroups: resolvedGroups.map((g) => g.name),
    sessionGroups: resolvedGroups,
  };
};

export const resolvePrefillGroups = (session?: PlannerSession) => {
  if (!session) {
    return [
      { id: "group-a", name: "Група А", memberIds: [] },
      { id: "group-b", name: "Група Б", memberIds: [] },
    ];
  }
  if (session.sessionGroups && session.sessionGroups.length > 0) {
    return session.sessionGroups.map((g) => ({
      id: g.id || uuidv4(),
      name: g.name,
      memberIds: g.memberIds || [],
    }));
  }
  if (session.targetGroups && session.targetGroups.length > 0) {
    return session.targetGroups.map((name, idx) => ({
      id: `group-${idx}`,
      name,
      memberIds: [],
    }));
  }
  if (session.groupedExercises && session.groupedExercises.length > 0) {
    return session.groupedExercises.map((ge, idx) => ({
      id: `group-${idx}`,
      name: ge.ageGroup || `Група ${idx + 1}`,
      memberIds: [],
    }));
  }
  return [
    { id: "group-a", name: "Група А", memberIds: [] },
    { id: "group-b", name: "Група Б", memberIds: [] },
  ];
};

export const buildPrefillState = (
  session: PlannerSession,
  initialDate?: string,
  initialCampId?: string
) => {
  if (session) {
    const isStandardLoc =
      session.location === "court" ||
      session.location === "stadium" ||
      session.location === "beach";
    const isAll =
      session.sessionGroups?.length === 1 &&
      session.sessionGroups[0].name === "Всички";
    return {
      title: session.title,
      date: session.date,
      startTime: session.startTime || "09:00",
      endTime: session.endTime || "10:30",
      mode: session.mode,
      location: isStandardLoc
        ? (session.location as LocationType)
        : ("other" as LocationType),
      customLocation: isStandardLoc ? "" : session.location || "",
      isAllGroupMode: isAll,
      totalDuration:
        session.blocks?.reduce((acc, b) => acc + b.targetDuration, 0) || 60,
      coachNotes: session.coachNotes || "",
      groups: resolvePrefillGroups(session),
      blocks: extractBlocksFromSession(session),
    };
  }
  return {
    title: "",
    date: initialDate || new Date().toISOString().slice(0, 10),
    startTime: "09:00",
    endTime: "10:30",
    mode: initialCampId ? ("camp" as TrainingMode) : ("season" as TrainingMode),
    location: initialCampId
      ? ("stadium" as LocationType)
      : ("court" as LocationType),
    customLocation: "",
    isAllGroupMode: false,
    totalDuration: 90,
    coachNotes: "",
    groups: resolvePrefillGroups(),
    blocks: [],
  };
};

export const appendExerciseToBlocks = (
  blocks: SessionBlock[],
  phase: StationPhaseType,
  exercise: Exercise,
  firstGroupId?: string
): SessionBlock[] => {
  return blocks.map((block) => {
    if (block.phase === phase) {
      return {
        ...block,
        items: [
          ...block.items,
          {
            id: uuidv4(),
            type: "exercise",
            durationMinutes: exercise.durationMinutes || 5,
            exercise,
            targetGroupId: firstGroupId,
          },
        ],
      };
    }
    return block;
  });
};

export const removeItemFromBlocks = (
  blocks: SessionBlock[],
  phase: StationPhaseType,
  itemId: string
): SessionBlock[] => {
  return blocks.map((block) => {
    if (block.phase === phase) {
      return {
        ...block,
        items: block.items.filter((item) => item.id !== itemId),
      };
    }
    return block;
  });
};

export const updateDurationInBlocks = (
  blocks: SessionBlock[],
  phase: StationPhaseType,
  itemId: string,
  newDuration: number
): SessionBlock[] => {
  return blocks.map((block) => {
    if (block.phase === phase) {
      return {
        ...block,
        items: block.items.map((item) =>
          item.id === itemId ? { ...item, durationMinutes: newDuration } : item
        ),
      };
    }
    return block;
  });
};

export const updateTargetGroupInBlocks = (
  blocks: SessionBlock[],
  phase: StationPhaseType,
  itemId: string,
  groupId: string
): SessionBlock[] => {
  return blocks.map((block) => {
    if (block.phase === phase) {
      return {
        ...block,
        items: block.items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                targetGroupId: groupId === "none" ? undefined : groupId,
              }
            : item
        ),
      };
    }
    return block;
  });
};

export const toggleMemberInGroupList = (
  groups: { id: string; name: string; memberIds: string[] }[],
  groupId: string,
  participantId: string
) => {
  return groups.map((g) => {
    if (g.id === groupId) {
      const hasMember = g.memberIds.includes(participantId);
      return {
        ...g,
        memberIds: hasMember
          ? g.memberIds.filter((id) => id !== participantId)
          : [...g.memberIds, participantId],
      };
    }
    return g;
  });
};
