import { Exercise } from "@/types/planner.types";

import { COOLDOWN_EXERCISES } from "./categories/cooldown";
import { GAMES_EXERCISES } from "./categories/games";
import { PHYSICAL_EXERCISES } from "./categories/physical";
import { QUIZ_EXERCISES } from "./categories/quiz";
import { TACTICS_EXERCISES } from "./categories/tactics";
import { TECHNIQUE_EXERCISES } from "./categories/technique";

export const ALL_EXERCISES: Omit<
  Exercise,
  "id" | "siteId" | "createdAt" | "updatedAt"
>[] = [
  ...TECHNIQUE_EXERCISES,
  ...TACTICS_EXERCISES,
  ...PHYSICAL_EXERCISES,
  ...GAMES_EXERCISES,
  ...COOLDOWN_EXERCISES,
  ...QUIZ_EXERCISES,
];
