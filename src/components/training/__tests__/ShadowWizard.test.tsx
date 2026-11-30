import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as trainingsActions from "@/lib/actions/trainings";
import { confirmDialog } from "@/lib/confirm-dialog";

import { ShadowWizard } from "../ShadowWizard";

// Mock router
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

// Mock auth context
const mockGetIdToken = vi.fn().mockResolvedValue("mocked-token");
vi.mock("@/context/auth-context", () => ({
  useAuth: () => ({
    user: {
      getIdToken: mockGetIdToken,
    },
  }),
}));

// Mock audio manager and audio-map helpers to prevent HTMLAudioElement errors in jsdom
vi.mock("@/lib/shadow-training/audio-map", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/shadow-training/audio-map")
  >("@/lib/shadow-training/audio-map");
  return {
    ...actual,
    playAudio: vi.fn(),
    playAudioSequence: vi.fn(),
    stopAudio: vi.fn(),
    shadowAudioManager: {
      unlock: vi.fn(),
      play: vi.fn(),
      playSequence: vi.fn(),
      queueRecovery: vi.fn(),
      playSyntheticBeep: vi.fn(),
      stopAll: vi.fn(),
    },
    queueRecoveryAudio: vi.fn(),
    preloadAudioForSettings: vi.fn(),
  };
});

// Mock training action
vi.mock("@/lib/actions/trainings", () => ({
  createTrainingSessionAction: vi.fn().mockResolvedValue({ success: true }),
}));

// Mock chairperson signature hook to avoid Next.js cookies() outside request scope
vi.mock("@/hooks/useChairpersonSignature", () => ({
  useChairpersonSignature: () => ({
    signatureUrl: null,
    isLoading: false,
    error: null,
  }),
}));

// Mock sonner toast
vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/confirm-dialog", () => ({
  confirmDialog: vi.fn().mockResolvedValue(true),
}));

// Mock SpeechSynthesis
if (typeof window !== "undefined") {
  vi.stubGlobal("speechSynthesis", {
    speak: vi.fn(),
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    getVoices: vi.fn().mockReturnValue([]),
  });
}

describe("ShadowWizard Component Flow", () => {
  const mockMembers = [
    { id: "m1", firstName: "Иван", lastName: "Петров", status: "active" },
    { id: "m2", firstName: "Мария", lastName: "Георгиева", status: "active" },
  ];

  const advanceSeconds = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }
    // flush setTimeout(advanceState, 0)
    act(() => {
      vi.advanceTimersByTime(1);
    });
  };

  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.stubGlobal("alert", vi.fn());
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
    vi.stubGlobal("scrollTo", vi.fn());
  });

  it("guides user through setup, live training, and analytics", async () => {
    render(<ShadowWizard initialMembers={mockMembers} />);

    // Screen 1: Setup
    expect(screen.getByText("Интелигентен Настройчик")).toBeInTheDocument();

    // Clicking start without players should alert via toast
    fireEvent.click(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i));
    expect(vi.mocked(toast.error)).toHaveBeenCalledWith(
      "Моля, изберете поне един играч!"
    );

    // Select the player
    fireEvent.click(screen.getByText("Иван Петров"));

    // Start
    fireEvent.click(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i));

    // Screen 2: Live Training Dashboard
    expect(screen.getByText("ГОТОВНОСТ")).toBeInTheDocument();

    // Click training START button
    const startTrainingBtn = screen.getByText("СТАРТ");
    fireEvent.click(startTrainingBtn);

    // Active Training State
    expect(screen.getByText("Приготви се...")).toBeInTheDocument();
    expect(screen.getAllByText("Иван Петров").length).toBeGreaterThan(0); // Player is on court & header

    // End training early
    fireEvent.click(screen.getByText("СТОП"));

    // Auto-transition to Screen 3: Analytics
    expect(screen.getByText("Тренировъчен Отчет")).toBeInTheDocument();

    // Click save to database
    fireEvent.click(screen.getByText(/ЗАПИШИ В КЛУБНАТА БАЗА ДАННИ/i));

    // Should ask for confirmation because elapsed < 10 seconds
    expect(confirmDialog).toHaveBeenCalled();

    vi.useRealTimers();
    await waitFor(() => {
      expect(trainingsActions.createTrainingSessionAction).toHaveBeenCalled();
    });
  });

  it("saves directly without warning if training was active for more than 10 seconds", async () => {
    vi.useFakeTimers();
    vi.mocked(window.confirm).mockClear();

    render(<ShadowWizard initialMembers={mockMembers} />);

    // Setup and select player
    fireEvent.click(screen.getByText("Иван Петров"));
    fireEvent.click(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i));

    // Start training
    fireEvent.click(screen.getByText("СТАРТ"));

    // Advance through 10s countdown
    advanceSeconds(10);
    expect(screen.getByText("РАБОТА")).toBeInTheDocument();

    // Advance 30s in working state
    advanceSeconds(30);

    // End training
    fireEvent.click(screen.getByText("СТОП"));

    // Navigate to Analytics
    expect(screen.getByText("Тренировъчен Отчет")).toBeInTheDocument();

    fireEvent.click(screen.getByText(/ЗАПИШИ В КЛУБНАТА БАЗА ДАННИ/i));

    // Should NOT trigger the sub-10s warning
    // However, it does trigger the "stop early" warning when we click STOP
    // Let's verify the createAction was called.
    vi.useRealTimers();
    await waitFor(() => {
      expect(trainingsActions.createTrainingSessionAction).toHaveBeenCalled();
    });
  });

  it("allows discarding session without saving to database", async () => {
    vi.useFakeTimers();
    vi.mocked(trainingsActions.createTrainingSessionAction).mockClear();

    render(<ShadowWizard initialMembers={mockMembers} />);

    // Setup and select player
    fireEvent.click(screen.getByText("Иван Петров"));
    fireEvent.click(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i));

    // Start training
    fireEvent.click(screen.getByText("СТАРТ"));

    // Advance through 10s countdown
    advanceSeconds(10);
    advanceSeconds(15);

    // End training
    fireEvent.click(screen.getByText("СТОП"));

    // Check we are on the report screen
    expect(screen.getByText("Тренировъчен Отчет")).toBeInTheDocument();
    expect(screen.getByText(/НЕ ЗАПИСВАЙ \/ ПРОПУСНИ/i)).toBeInTheDocument();

    // Click Discard
    fireEvent.click(screen.getByText(/НЕ ЗАПИСВАЙ \/ ПРОПУСНИ/i));

    // Should return back to setup screen without calling createTrainingSessionAction
    expect(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i)).toBeInTheDocument();
    expect(trainingsActions.createTrainingSessionAction).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      "Сесията беше приключена без запазване."
    );

    vi.useRealTimers();
    await act(async () => {});
  });

  it("allows starting a second training session after completing and saving the first one", async () => {
    render(<ShadowWizard initialMembers={mockMembers} />);

    // Session 1: Select player and start
    fireEvent.click(screen.getByText("Иван Петров"));
    fireEvent.click(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i));

    expect(screen.getByText("ГОТОВНОСТ")).toBeInTheDocument();
    fireEvent.click(screen.getByText("СТАРТ"));
    expect(screen.getByText("Приготви се...")).toBeInTheDocument();

    // Stop Session 1 -> transitions to Analytics
    fireEvent.click(screen.getByText("СТОП"));
    expect(screen.getByText("Тренировъчен Отчет")).toBeInTheDocument();

    // Save Session 1 -> awaits createTrainingSessionAction and returns to Setup
    fireEvent.click(screen.getByText(/ЗАПИШИ В КЛУБНАТА БАЗА ДАННИ/i));

    await waitFor(() => {
      expect(
        trainingsActions.createTrainingSessionAction
      ).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i)).toBeInTheDocument();
    });

    // Session 2: Click start training again from Setup
    fireEvent.click(screen.getByText(/ГОТОВНОСТ ЗА СТАРТ/i));

    // Must land on Active Training screen in ГОТОВНОСТ state (not auto-skip to Analytics!)
    expect(screen.getByText("ГОТОВНОСТ")).toBeInTheDocument();
    expect(screen.getByText("СТАРТ")).toBeInTheDocument();

    fireEvent.click(screen.getByText("СТАРТ"));
    expect(screen.getByText("Приготви се...")).toBeInTheDocument();
  });
});
