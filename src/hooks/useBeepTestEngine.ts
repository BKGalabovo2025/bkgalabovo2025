import { useCallback, useEffect, useRef, useState } from "react";

export interface BeepTestState {
  level: number;
  shuttle: number;
  speedKmH: number;
  totalTimeMs: number;
  isPlaying: boolean;
  isFinished: boolean;
  timeToNextBeep: number;
}

const SHUTTLES_PER_LEVEL = [
  0, 7, 8, 8, 9, 9, 10, 10, 11, 11, 11, 12, 12, 13, 13, 13, 14, 14, 15, 15, 16,
  16,
];

// Plays a loud, piercing beep sound using a shared Web Audio API AudioContext
const playBeepWithContext = (
  ctx: AudioContext | null,
  type: "normal" | "levelUp" = "normal"
) => {
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (type === "normal") {
      osc.type = "square";
      osc.frequency.setValueAtTime(1000, ctx.currentTime);
      gainNode.gain.setValueAtTime(1, ctx.currentTime);
      osc.start(ctx.currentTime);
      gainNode.gain.setValueAtTime(1, ctx.currentTime + 0.4);
      gainNode.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.5);
      osc.stop(ctx.currentTime + 0.5);
    } else {
      osc.type = "square";
      osc.frequency.setValueAtTime(1000, ctx.currentTime);
      gainNode.gain.setValueAtTime(1, ctx.currentTime);
      osc.start(ctx.currentTime);
      osc.frequency.setValueAtTime(1300, ctx.currentTime + 0.3);
      osc.frequency.setValueAtTime(1600, ctx.currentTime + 0.6);
      gainNode.gain.setValueAtTime(1, ctx.currentTime + 1.0);
      gainNode.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 1.2);
      osc.stop(ctx.currentTime + 1.2);
    }
  } catch (e: unknown) {
    console.error("Audio API error", e);
  }
};

export function useBeepTestEngine() {
  const [state, setState] = useState<BeepTestState>({
    level: 1,
    shuttle: 1,
    speedKmH: 8.5,
    totalTimeMs: 0,
    isPlaying: false,
    isFinished: false,
    timeToNextBeep: 0,
  });

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);
  const nextBeepTimeRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const getOrCreateAudioContext = useCallback((): AudioContext | null => {
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        const AudioContextClass =
          window.AudioContext ||
          (
            window as unknown as {
              webkitAudioContext: typeof window.AudioContext;
            }
          ).webkitAudioContext;
        if (!AudioContextClass) return null;
        audioCtxRef.current = new AudioContextClass();
      }
      if (audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      }
    } catch {
      // Ignore if unsupported or denied
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    try {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    } catch {
      // ignore
    }
  }, []);

  const calculateShuttleTimeMs = (level: number) => {
    const speed = 8.0 + level * 0.5; // Level 1 = 8.5, Level 2 = 9.0
    const mps = speed / 3.6;
    return (20 / mps) * 1000;
  };

  const tick = useCallback(() => {
    if (!state.isPlaying) return;

    const now = Date.now();
    const elapsedTotal = now - startTimeRef.current;
    const timeRemaining = nextBeepTimeRef.current - now;

    if (timeRemaining <= 0) {
      // BEEP! Catch up through any missed shuttles if timer was throttled in background
      setState((prev) => {
        let tempNextBeep = nextBeepTimeRef.current;
        let newShuttle = prev.shuttle;
        let newLevel = prev.level;
        let isLevelUp = false;
        let isFinished = false;
        let safety = 0;

        while (tempNextBeep <= now && safety < 50) {
          safety++;
          newShuttle++;
          const maxShuttles = SHUTTLES_PER_LEVEL[newLevel] || 16;
          if (newShuttle > maxShuttles) {
            newLevel++;
            newShuttle = 1;
            isLevelUp = true;
          }
          if (newLevel >= SHUTTLES_PER_LEVEL.length) {
            isFinished = true;
            break;
          }
          tempNextBeep += calculateShuttleTimeMs(newLevel);
        }

        if (isFinished) {
          playBeepWithContext(audioCtxRef.current, "levelUp");
          releaseWakeLock();
          return {
            ...prev,
            isPlaying: false,
            isFinished: true,
            totalTimeMs: elapsedTotal,
            timeToNextBeep: 0,
          };
        }

        playBeepWithContext(
          audioCtxRef.current,
          isLevelUp ? "levelUp" : "normal"
        );

        const newSpeed = 8.0 + newLevel * 0.5;
        nextBeepTimeRef.current = tempNextBeep;

        return {
          ...prev,
          level: newLevel,
          shuttle: newShuttle,
          speedKmH: newSpeed,
          totalTimeMs: elapsedTotal,
          timeToNextBeep: Math.max(0, tempNextBeep - now),
        };
      });
    } else {
      // Just update times
      setState((prev) => ({
        ...prev,
        totalTimeMs: elapsedTotal,
        timeToNextBeep: timeRemaining,
      }));
    }

    timerRef.current = setTimeout(tick, 50); // High frequency check for accuracy
  }, [state.isPlaying, releaseWakeLock]);

  useEffect(() => {
    if (state.isPlaying) {
      timerRef.current = setTimeout(tick, 50);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [state.isPlaying, tick]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        if (audioCtxRef.current?.state === "suspended") {
          audioCtxRef.current.resume().catch(() => {});
        }
        if (state.isPlaying) {
          requestWakeLock();
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [state.isPlaying, requestWakeLock]);

  useEffect(() => {
    return () => {
      releaseWakeLock();
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [releaseWakeLock]);

  const start = () => {
    if (state.isFinished) return;
    const ctx = getOrCreateAudioContext();
    playBeepWithContext(ctx, "levelUp"); // Start sound (unlocks iOS AudioContext on user gesture)
    requestWakeLock();
    startTimeRef.current = Date.now() - state.totalTimeMs;

    if (state.timeToNextBeep === 0) {
      nextBeepTimeRef.current =
        Date.now() + calculateShuttleTimeMs(state.level);
    } else {
      nextBeepTimeRef.current = Date.now() + state.timeToNextBeep;
    }

    setState((prev) => ({ ...prev, isPlaying: true }));
  };

  const pause = () => {
    releaseWakeLock();
    setState((prev) => ({ ...prev, isPlaying: false }));
  };

  const reset = () => {
    releaseWakeLock();
    setState({
      level: 1,
      shuttle: 1,
      speedKmH: 8.5,
      totalTimeMs: 0,
      isPlaying: false,
      isFinished: false,
      timeToNextBeep: 0,
    });
  };

  return { state, start, pause, reset };
}
