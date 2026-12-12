/**
 * Language context. The choice is kept in localStorage; `?lang=ru` / `?lang=kk` in a link
 * opens the site in that language (handy for ads aimed at one audience).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { detectLang, type Lang } from "./lib/lang";

const STORAGE_KEY = "dopamine-lang";

const TITLE: Record<Lang, string> = {
  kk: "Дофамин — өзің таңдап жинайтын сыйлық бокс",
  ru: "Дофамин — подарочный бокс, который собираешь сам",
};

type Ctx = { lang: Lang; setLang: (l: Lang) => void };
const LangContext = createContext<Ctx>({ lang: "kk", setLang: () => {} });

function initialLang(): Lang {
  if (typeof window === "undefined") return "kk";
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
  return detectLang(window.location.search, saved, navigator.languages ?? [navigator.language]);
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = TITLE[lang];
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* storage blocked */
    }
  };

  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

/** Қаз | Рус segmented switch. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  const options: { id: Lang; label: string; full: string }[] = [
    { id: "kk", label: "Қаз", full: "Қазақша" },
    { id: "ru", label: "Рус", full: "Русский" },
  ];
  return (
    <div role="group" aria-label={lang === "kk" ? "Тіл" : "Язык"} className={`flex rounded-pill border border-border bg-surface p-[3px] ${className}`}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          lang={o.id}
          aria-pressed={lang === o.id}
          aria-label={o.full}
          onClick={() => setLang(o.id)}
          className={`rounded-pill px-sm py-[6px] font-body text-small font-semibold transition ${
            lang === o.id ? "bg-ink text-on-primary" : "text-ink-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
