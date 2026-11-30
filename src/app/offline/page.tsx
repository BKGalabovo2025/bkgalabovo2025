"use client";

import { RefreshCw, WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <main
      id="main-content"
      className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-6 text-center text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100"
    >
      <div className="max-w-md space-y-5 rounded-3xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
          <WifiOff className="size-7" />
        </div>
        <h1 className="text-xl font-bold">Няма интернет връзка</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          В момента устройството ви е офлайн. Моля, проверете връзката и
          опитайте отново, за да заредите актуалните данни.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          <RefreshCw className="size-4" />
          Опитай отново
        </button>
      </div>
    </main>
  );
}
