"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import LoginPage from "@/app/login/page";
import { AppSidebar } from "@/components/layout/sidebar";

const ParentNotificationsBell = dynamic(
  () =>
    import("@/components/layout/ParentNotificationsBell").then(
      (m) => m.ParentNotificationsBell
    ),
  { ssr: false }
);
import { UserNav } from "@/components/layout/user-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { getSafeRedirectForBranch } from "@/config/sites";
import { useAuth } from "@/context/auth-context";
import { useAppStore } from "@/store/use-app-store";

function GlobalHeader() {
  const { activeBranch, setActiveBranch } = useAppStore();
  const pathname = usePathname() || "";
  const router = useRouter();

  const handleBranchSwitch = (newBranch: string) => {
    if (newBranch === activeBranch) return;
    setActiveBranch(newBranch);
    const safeRedirect = getSafeRedirectForBranch(pathname, newBranch);
    if (safeRedirect !== pathname) {
      router.push(safeRedirect);
    }
  };

  const sites = [
    {
      id: "bkgalabovo",
      logo: "/icons/LOGO.jpg",
      title: "Бадминтон Клуб",
      subtitle: "Гълъбово",
      color: "blue",
      activeClasses: "border-blue-500/50 bg-blue-50/50 dark:bg-blue-950/20",
    },
    {
      id: "recoveryzone",
      logo: "/1.png",
      title: "RECOVERY ZONE",
      subtitle: "by ZM",
      color: "emerald",
      activeClasses:
        "border-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-950/20",
    },
  ];

  return (
    <header className="sticky top-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] w-full items-center justify-between border-b border-zinc-200 bg-white/90 px-[max(0.75rem,env(safe-area-inset-left))] sm:px-4 backdrop-blur-md transition-all dark:border-zinc-800 dark:bg-zinc-950/90">
      <div className="flex items-center gap-2 sm:gap-4 min-w-0">
        <SidebarTrigger className="size-10 shrink-0 rounded-xl border border-zinc-300 bg-white text-zinc-900 shadow-xs transition-all hover:bg-zinc-100 active:scale-95 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800" />

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {sites.map((site) => {
            const isActive = activeBranch === site.id;
            return (
              <button
                type="button"
                key={site.id}
                onClick={() => handleBranchSwitch(site.id)}
                aria-pressed={isActive}
                aria-label={`Превключи към ${site.title}`}
                className={`group flex items-center gap-1.5 sm:gap-2 rounded-xl p-1 sm:p-1.5 transition-all duration-300 ${
                  isActive
                    ? "bg-white opacity-100 shadow-xs sm:shadow-md ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800"
                    : "grayscale-0.5 opacity-60 hover:opacity-100 hover:grayscale-0"
                }`}
              >
                <div
                  className={`flex size-8 sm:size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border transition-all duration-300 ${
                    isActive
                      ? site.activeClasses
                      : "border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900"
                  }`}
                >
                  <div className="relative size-5 sm:size-6">
                    <Image
                      src={site.logo}
                      alt={site.title}
                      fill
                      sizes="32px"
                      className={`object-contain transition-transform duration-500 ${isActive ? "scale-110" : "scale-90 group-hover:scale-100"}`}
                    />
                  </div>
                </div>

                {!isActive && (
                  <span className="sr-only">
                    {site.title} {site.subtitle}
                  </span>
                )}
                {isActive && (
                  <div className="hidden sm:flex flex-col overflow-hidden pr-2 duration-300 animate-in fade-in slide-in-from-left-2">
                    <span className="truncate text-[10px] leading-tight font-bold tracking-wide text-zinc-900 uppercase dark:text-white">
                      {site.title}
                    </span>
                    <span
                      className={`truncate text-[8px] font-medium tracking-wider uppercase ${
                        site.id === "bkgalabovo"
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {site.subtitle}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {activeBranch === "bkgalabovo" && <ParentNotificationsBell />}
        <ThemeToggle />
        <UserNav />
      </div>
    </header>
  );
}

export default function ProtectedLayoutClient({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const { isSidebarOpen, setSidebarOpen, activeBranch } = useAppStore();
  const pathname = usePathname() || "";

  useEffect(() => {
    if (user && activeBranch) {
      const safeRedirect = getSafeRedirectForBranch(pathname, activeBranch);
      if (safeRedirect !== pathname) {
        router.replace(safeRedirect);
      }
    }
  }, [user, router, activeBranch, pathname]);

  const [hasClientSession, setHasClientSession] = useState(false);

  useEffect(() => {
    try {
      if (
        localStorage.getItem("firebase:hasAuth") === "1" ||
        document.cookie.split(";").some((c) => c.trim().startsWith("session="))
      ) {
        setHasClientSession(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  if (!user && !hasClientSession) {
    return <LoginPage />;
  }

  return (
    <SidebarProvider open={isSidebarOpen} onOpenChange={setSidebarOpen}>
      <div className="flex min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50/50 font-sans dark:bg-zinc-950/50">
        <AppSidebar key={`sidebar-${activeBranch}`} />
        <SidebarInset className="relative flex min-w-0 max-w-full flex-1 flex-col overflow-x-hidden border-l border-gray-100 bg-slate-50/50 dark:border-zinc-800 dark:bg-zinc-950/50">
          <a href="#main-content" className="skip-link">
            Към основното съдържание
          </a>

          <GlobalHeader key={`header-${activeBranch}`} />

          <div
            id="main-content"
            role="region"
            aria-label="Основно съдържание"
            className="flex-1 overflow-y-auto overflow-x-hidden min-w-0 max-w-full"
          >
            <div
              key={`content-${activeBranch}`}
              className="mx-auto max-w-full 2xl:max-w-7xl px-3 py-2.5 sm:px-4 sm:py-3 md:px-5 md:py-3.5 lg:px-6 lg:py-4"
            >
              {children}
            </div>
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
