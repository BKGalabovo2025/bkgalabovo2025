import { Exercise } from "@/types/planner.types";

export const COOLDOWN_EXERCISES: Omit<
  Exercise,
  "id" | "siteId" | "createdAt" | "updatedAt"
>[] = [
  {
    name: "Групово разтягане (BEC Cool-Down Protocol)",
    category: "cooldown",
    phase: "cooldown",
    source: "Badminton Europe Coach Manual",
    description:
      "Сядаме в кръг на пода. Хващаме си глезените и разтягаме вътрешната част на бедрата (Пеперуда). Дишаме дълбоко. Треньорът дава оценка на тренировката.",
    coachingPoints: [
      "BEC Насока: Cooldown не е само физическо, но и психологическо възстановяване.",
      "Дай обратна връзка кой се е справил добре и какво трябва да се подобри следващия път.",
    ],
    durationMinutes: 10,
    location: ["court", "stadium"],
    ageGroups: ["U9", "U11", "U13", "U15", "U17", "Мъже и Жени"],
    equipment: ["Ракети", "Пера"],
    intensity: 1,
    complexityLevel: 1,
    prerequisites: [],
  },
  {
    name: "Поза 'Котка и Крава' (BWF Core Stretching)",
    category: "cooldown",
    phase: "cooldown",
    source: "BWF Level 1 - Flexibility",
    description:
      "На четири крака. Извиваме гърба нагоре като ядосана котка, след това го отпускаме надолу като мързелива крава. Правим го 10 пъти много бавно.",
    coachingPoints: [
      "Разтяга гръбнака след многото скокове и навеждания.",
      "Изисквай правилно дишане (вдишване при извиване, издишване при отпускане).",
    ],
    durationMinutes: 5,
    location: ["court", "stadium"],
    ageGroups: ["U9", "U11", "U13", "U15"],
    equipment: ["Ракети", "Пера"],
    intensity: 1,
    complexityLevel: 1,
    prerequisites: [],
  },
  {
    name: "Разтягане на врата и раменете (BWF Shoulder Stretch)",
    category: "cooldown",
    phase: "cooldown",
    source: "BWF Flexibility",
    description:
      "В изправено положение, прекарваме едната ръка пред гърдите и я притискаме леко с другата. След това дърпаме лакътя зад главата. Бавно и с дълбоко дишане.",
    coachingPoints: [
      "Предотвратява мускулна треска в раменете, които са най-натоварени от ударите.",
    ],
    durationMinutes: 5,
    location: ["court", "stadium"],
    ageGroups: ["U13", "U15", "U17", "Мъже и Жени"],
    equipment: ["Ракети", "Пера"],
    intensity: 1,
    complexityLevel: 1,
    prerequisites: [],
  },
  {
    name: "Разпускане - Йога Поздрав към слънцето",
    category: "cooldown",
    phase: "cooldown",
    source: "General Fitness",
    description:
      "Изпълнява се основната последователност от йога за разтягане на цялото тяло - гръбнак, крака, рамене.",
    coachingPoints: [
      "Дишането трябва да е дълбоко и синхронизирано с движенията.",
      "Задържайте във всяка позиция по 3 секунди.",
    ],
    durationMinutes: 5,
    location: ["court", "beach", "stadium"],
    ageGroups: ["U15", "U17", "U19", "Мъже и Жени"],
    equipment: [],
    prerequisites: [],
    intensity: 1,
    complexityLevel: 2,
  },
];
