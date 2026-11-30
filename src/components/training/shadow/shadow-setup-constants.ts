export type SetupSectionId =
  "all" | "params" | "logistics" | "court" | "players";

export const SETUP_SECTIONS: {
  id: SetupSectionId;
  label: string;
  shortLabel: string;
}[] = [
  { id: "all", label: "Всички секции (Bento)", shortLabel: "Всички" },
  { id: "params", label: "1. Категория & Темпо", shortLabel: "1. Категория" },
  {
    id: "logistics",
    label: "2. Логистика & Режим",
    shortLabel: "2. Логистика",
  },
  { id: "court", label: "3. Корт & Зони", shortLabel: "3. Корт" },
  {
    id: "players",
    label: "4. Състезатели & Кортове",
    shortLabel: "4. Състезатели",
  },
];

export function updateUrlParams(
  mutator: (params: URLSearchParams) => void,
  hash?: string
) {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    mutator(url.searchParams);
    if (hash !== undefined) {
      url.hash = hash;
    }
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  } catch {
    // Ignore history/URL errors in jsdom
  }
}
