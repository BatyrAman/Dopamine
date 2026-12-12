/** Site languages: Kazakh (default) and Russian. Pure helpers — no React here. */
export type Lang = "kk" | "ru";
export const LANGS: readonly Lang[] = ["kk", "ru"];

/** Russian plural: ruPlural(5, ["предмет", "предмета", "предметов"]) → "предметов". */
export function ruPlural(n: number, [one, few, many]: readonly [string, string, string]): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** Item count word: kk "зат" never changes, ru follows the plural rule. */
export function itemsWord(n: number, lang: Lang): string {
  return lang === "kk" ? "зат" : ruPlural(n, ["предмет", "предмета", "предметов"]);
}

/**
 * Initial language: ?lang= in the URL (for ad links), then the saved choice,
 * then the browser languages, else Kazakh.
 */
export function detectLang(search: string, saved: string | null, browser: readonly string[]): Lang {
  const fromUrl = new URLSearchParams(search).get("lang");
  if (fromUrl === "kk" || fromUrl === "ru") return fromUrl;
  if (saved === "kk" || saved === "ru") return saved;
  for (const l of browser) {
    const code = l.toLowerCase().slice(0, 2);
    if (code === "kk" || code === "ru") return code;
  }
  return "kk";
}
