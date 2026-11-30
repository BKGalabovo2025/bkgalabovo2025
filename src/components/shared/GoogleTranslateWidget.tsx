"use client";

import Script from "next/script";
import { useEffect, useState } from "react";

import { getCookieConsent } from "@/components/shared/CookieConsentBanner";

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement?: new (
          options: {
            pageLanguage: string;
            includedLanguages: string;
            layout?: unknown;
            autoDisplay: boolean;
          },
          elementId: string
        ) => unknown;
      };
    };
  }
}

export function GoogleTranslateWidget() {
  const [isClient, setIsClient] = useState(false);
  const [currentLang, setCurrentLang] = useState("bg");

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (getCookieConsent() !== "accepted") return;
    const match = document.cookie.match(/googtrans=\/bg\/([a-z]{2})/);
    if (match && match[1] === "en") {
      setCurrentLang("en");
      setIsClient(true);
    }
  }, []);

  useEffect(() => {
    if (!isClient) return;

    const ensureSelectAttributes = () => {
      const select =
        document.querySelector<HTMLSelectElement>(".goog-te-combo");
      if (select) {
        if (!select.id) select.id = "google_translate_select";
        if (!select.name) select.name = "google_translate_select";
        if (!select.getAttribute("aria-label")) {
          select.setAttribute(
            "aria-label",
            "Избор на език / Language selection"
          );
        }
        if (!select.title) {
          select.title = "Избор на език / Language selection";
        }
        if (!select.getAttribute("autocomplete")) {
          select.setAttribute("autocomplete", "off");
        }
        if (!document.getElementById("google_translate_label")) {
          const lbl = document.createElement("label");
          lbl.id = "google_translate_label";
          lbl.htmlFor = "google_translate_select";
          lbl.className = "sr-only";
          lbl.textContent = "Избор на език / Language selection";
          select.parentNode?.insertBefore(lbl, select);
        }
      }
    };

    ensureSelectAttributes();

    if (currentLang === "en") {
      window.googleTranslateElementInit = () => {
        const TranslateElement = window.google?.translate?.TranslateElement;
        if (!TranslateElement) return;
        // eslint-disable-next-line sonarjs/constructor-for-side-effects
        new TranslateElement(
          {
            pageLanguage: "bg",
            includedLanguages: "bg,en",
            autoDisplay: false,
          },
          "google_translate_element"
        );
        ensureSelectAttributes();
      };
    }

    const observer = new MutationObserver(() => {
      ensureSelectAttributes();
    });

    const target = document.getElementById("google_translate_element");
    if (target) {
      observer.observe(target, { childList: true, subtree: true });
    }

    return () => {
      observer.disconnect();
    };
  }, [isClient, currentLang]);

  const switchLanguage = (lang: string) => {
    if (lang === currentLang) return;

    if (lang === "bg") {
      // Clear cookies across all possible host/domain variations to restore original language
      const domains = [
        window.location.hostname,
        `.${window.location.hostname}`,
        "",
      ];
      domains.forEach((d) => {
        const domainStr = d ? `; domain=${d}` : "";
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/${domainStr};`;
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=${window.location.pathname}${domainStr};`;
      });
      try {
        sessionStorage.removeItem("googtrans");
        localStorage.removeItem("googtrans");
      } catch {
        // Ignore storage errors
      }
    } else {
      if (getCookieConsent() !== "accepted") {
        return;
      }
      // Set cookies for translation
      document.cookie = `googtrans=/bg/${lang}; path=/`;
      document.cookie = `googtrans=/bg/${lang}; domain=.${window.location.hostname}; path=/`;
    }

    window.location.reload();
  };

  return (
    <div className="relative flex items-center">
      {/* Hidden google translate element */}
      <div
        id="google_translate_element"
        className="hidden size-0 overflow-hidden opacity-0"
      ></div>
      {isClient && currentLang === "en" && (
        <Script
          src="https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit"
          strategy="lazyOnload"
        />
      )}

      {/* Beautiful custom button toggle */}
      <div
        role="group"
        aria-label="Избор на език / Language selection"
        className="notranslate flex rounded-full border border-white/10 bg-white/5 p-1 shadow-[0_0_15px_rgba(0,0,0,0.3)] backdrop-blur-md"
        suppressHydrationWarning
      >
        <button
          type="button"
          onClick={() => switchLanguage("bg")}
          aria-label="BG - Превключи на български език"
          className={`rounded-full px-3 py-1 text-xs font-bold transition-all duration-300 ${currentLang === "bg" ? "bg-zinc-200 text-black shadow-md" : "text-zinc-300 hover:text-white"}`}
        >
          BG
        </button>
        <button
          type="button"
          onClick={() => switchLanguage("en")}
          aria-label="EN - Switch to English language"
          className={`rounded-full px-3 py-1 text-xs font-bold transition-all duration-300 ${currentLang === "en" ? "bg-zinc-200 text-black shadow-md" : "text-zinc-300 hover:text-white"}`}
        >
          EN
        </button>
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
        /* Hide all of Google's UI */
        .skiptranslate iframe { display: none !important; }
        body { top: 0px !important; }
        #google_translate_element { display: none !important; }
        /* Hide google tooltip that appears on hover */
        .goog-text-highlight { background: none !important; box-shadow: none !important; }
        #goog-gt-tt { display: none !important; }
      `,
        }}
      />
    </div>
  );
}
