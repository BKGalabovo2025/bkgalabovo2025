import { CheckCircle2, FileText, Sparkles, Users, Wand2 } from "lucide-react";

export const WIZARD_STEPS = [
  {
    id: 1,
    title: "AI Prompt Studio",
    icon: Wand2,
    desc: "Тип, аудитория & AI фон",
  },
  {
    id: 2,
    title: "Адаптивен Layout",
    icon: Sparkles,
    desc: "Ориентация, рамка & цветове",
  },
  {
    id: 3,
    title: "Гръб & Специфики",
    icon: FileText,
    desc: "Двустранност & ваучери",
  },
  {
    id: 4,
    title: "Подписи & Партньори",
    icon: Users,
    desc: "Институции, печати & спонсори",
  },
  {
    id: 5,
    title: "Преглед & Запис",
    icon: CheckCircle2,
    desc: "Заглавие, тест & запис",
  },
];

export interface GeneratedBatchVariant {
  imageUrl: string;
  providerUsed: string;
  variantIndex: number;
  note?: string;
}

// Curated Luxury Color Palettes
export const CURATED_PALETTES = [
  {
    id: "royal_gold",
    name: "Кралско синьо & Злато",
    text: "#FFFFFF",
    accent: "#F59E0B",
  },
  {
    id: "luxury_dark",
    name: "Тъмен Луксозен Гланц",
    text: "#F8FAFC",
    accent: "#D97706",
  },
  {
    id: "emerald_spa",
    name: "Изумруд & Спа Уелнес",
    text: "#ECFDF5",
    accent: "#10B981",
  },
  {
    id: "sports_energetic",
    name: "Спортно Синьо & Червено",
    text: "#FFFFFF",
    accent: "#EF4444",
  },
  {
    id: "classic_navy",
    name: "Чисто Бяло & Тъмен Текст",
    text: "#0F172A",
    accent: "#2563EB",
  },
];
