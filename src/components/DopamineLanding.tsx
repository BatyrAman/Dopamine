/**
 * Дофамин — landing. Box builder lives in ./builder/BoxBuilder.tsx.
 * Look: soft "gift boutique" — blush background, Yeseva One headlines, Golos Text body,
 * Caveat for handwritten tag notes, New Year tree + string of lights (./decor/NewYear.tsx).
 * Colors / spacing / radii / fonts are Tailwind theme tokens in src/index.css.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { PHOTO_BG, ProductImg } from "./builder/ProductPhoto";
import { useInventory } from "../lib/useInventory";
import BoxBuilder from "./builder/BoxBuilder";
import { Garland, GiftBox, TreeScene, daysToNewYear } from "./decor/NewYear";
import { WHATSAPP_PHONE_DISPLAY, WHATSAPP_URL } from "../config";
import { buildWhatsAppUrl } from "../lib/order";
import { ruPlural, type Lang } from "../lib/lang";
import { LangSwitch, useLang } from "../i18n";

import iconHand from "../assets/figma/icon-hand.svg";
import iconTruck from "../assets/figma/icon-truck.svg";
import iconQr from "../assets/figma/icon-qr.svg";

/* ------------------------------------------------------------------ */
/* Tokens used as data (Tailwind needs full class names)               */
/* ------------------------------------------------------------------ */

type Tone = "primary" | "violet" | "mint" | "sun" | "sky";

const toneSoft: Record<Tone, string> = {
  primary: "bg-primary-soft",
  violet: "bg-violet-soft",
  mint: "bg-mint-soft",
  sun: "bg-sun-soft",
  sky: "bg-sky-soft",
};

/** Box illustration colors per tone: [body, lid, ribbon]. */
const boxColors: Record<Tone, [string, string, string]> = {
  primary: ["#e8789c", "#f19bb6", "#f6cf7a"],
  violet: ["#b9a8ea", "#cfc3f1", "#ffffff"],
  mint: ["#7fbfa4", "#a3d3bd", "#f7c6d3"],
  sun: ["#f6cf7a", "#f9dc9c", "#e8789c"],
  sky: ["#9cc8e8", "#bcdaf0", "#ffffff"],
};

/* ------------------------------------------------------------------ */
/* Data (from the business plan)                                       */
/* ------------------------------------------------------------------ */

type Size = { id: "mini" | "standard" | "large"; title: string; qty: string; scale: string; tone: Tone; hit?: boolean };
type BenefitIcon = "hand" | "truck" | "qr";
type HitId = "love" | "family" | "birthday";
type Hit = { id: HitId; name: string; category: string; text: string; tone: Tone };

/** What is packed in each ready box: catalogue id and how many; the same in every language. */
const HIT_ITEMS: Record<HitId, [string, number][]> = {
  love: [["glasses", 2], ["candle", 2], ["toy", 1], ["keychain", 1]],
  family: [["tasbih", 1], ["xmas-socks", 1], ["glasses", 1], ["candle", 1], ["notebook", 1], ["bottle", 1]],
  birthday: [["uno", 1], ["keychain", 1], ["candle", 2], ["plasticine", 1], ["notebook", 1], ["bottle", 1]],
};
/** Ready boxes with a real photo: public/images/hits/<id>.webp (1600 px) and <id>-800.webp; the rest get the drawn box. */
const HIT_PHOTOS = new Set<HitId>(["love", "family", "birthday"]);

/** «name», unless the name already carries its own quotes (Бокс «Любовь»). */
const quoted = (name: string) => (name.includes("«") ? name : `«${name}»`);

const T = {
  kk: {
    nav: [
      { label: "Қалай жұмыс істейді", href: "#how" },
      { label: "Конструктор", href: "#constructor" },
      { label: "Хит-бокстар", href: "#hits" },
      { label: "Жеткізу", href: "#footer" },
    ],
    cta: "Бокс жинау",
    countdown: (d: number) => `Жаңа жылға ${d} күн қалды — Алматы бойынша жеткіземіз`,
    h1: "Өзің таңдап жинайтын сыйлық бокс",
    lead: "Жұбыңа, ата-анаңа, бауырыңа — бәріне! Заттарды өзің таңда, біз әдемілеп орап, Алматы бойынша жеткіземіз.",
    hitsCta: "Дайын хит-бокстар",
    facts: [
      ["5–12 мың ₸", "бір бокс"],
      ["20–30 мин", "жинау"],
      ["−10%", "7 күн бұрын тапсырыс берсең"],
    ],
    tree: "Шамдары бар шырша және астында сыйлық қораптар",
    stickers: ["Жұбыңа", "Ата-анаға", "Туған күн", "Қазақша ашықхат"],
    benefits: [
      ["hand", "Өзің таңдайсың", "Каталогтан кез келген зат"],
      ["truck", "Алматы бойынша", "Курьер немесе өзің алып кету"],
      ["qr", "Kaspi QR", "Аударым немесе QR арқылы"],
    ] as [BenefitIcon, string, string][],
    howTitle: "3 қадам — және бокс дайын",
    steps: [
      ["Кімге?", "Жұбыңа, ата-анаңа, бауырыңа, туған күнге — санатты таңда."],
      ["Бокс өлшемі", "Мини (2–3 зат), Стандарт (4–5 зат) немесе Үлкен (6–7 зат)."],
      ["Заттар мен ашықхат", "Каталогтан заттарды таңда, ашықхатқа өз сөзіңді жаз. Қалғанын біз істейміз."],
    ],
    sizes: [
      { id: "mini", title: "Мини", qty: "2–3 зат", scale: "w-[72px]", tone: "sky" },
      { id: "standard", title: "Стандарт", qty: "4–5 зат", scale: "w-[96px]", tone: "primary", hit: true },
      { id: "large", title: "Үлкен", qty: "6–7 зат", scale: "w-[120px]", tone: "violet" },
    ] satisfies Size[],
    popular: "Көбі осыны алады",
    hitsTitle: "Уақытың жоқ па? Дайынын ал",
    hitsSub: "Біз жинап қойған бокстар: таңда да, WhatsApp арқылы тапсырыс бер.",
    hits: [
      { id: "love", name: "Махаббат бокс", category: "Жұптарға", text: "Жаңажылдық бокал × 2, шам × 2, жұмсақ ойыншық, брелок", tone: "primary" },
      { id: "family", name: "Жақындарға", category: "Отбасыға", text: "Тасбих, жылы шұлық, бокал, шам, блокнот, бөтелке", tone: "mint" },
      { id: "birthday", name: "Туған күн хит", category: "Туған күн", text: "UNO ойыны, брелок, шам × 2, пластилин, блокнот, бөтелке", tone: "sun" },
    ] satisfies Hit[],
    order: "Тапсырыс беру",
    inside: "Ішінде не бар",
    close: "Жабу",
    giftCount: (n: number) => `${n} сыйлық`,
    loadingItems: "Құрамы жүктелуде…",
    hitMessage: (name: string) => `Сәлеметсіз бе! ${quoted(name)} хит-боксына тапсырыс бергім келеді.`,
    promoKicker: "Жаңа жыл, 14 ақпан, 8 наурыз, Наурыз",
    promoTitle: "Жеткізу күнінен 7 күн бұрын тапсырыс бер — −10%",
    promoText: "Әр бокста QR және «келесі тапсырысқа 500 ₸» карточкасы. Мереке күндеріңді жазып аламыз — алдын ала еске саламыз.",
    promoBadge: "7 күн бұрын",
    footerTagline: "Дофамин — сыйлық берген адамға да қуаныш",
    footerCols: [
      { title: "Сатып алу", links: ["Конструктор", "Хит-бокстар", "Корпоративтік бокс"] },
      { title: "Ақпарат", links: ["Жеткізу және төлем", "Қайтару", "Жиі қойылатын сұрақтар"] },
      { title: "Байланыс", links: ["Instagram, TikTok, Threads", "Алматы"] },
    ],
    payments: "Kaspi QR, Kaspi Pay, аударым",
  },
  ru: {
    nav: [
      { label: "Как это работает", href: "#how" },
      { label: "Конструктор", href: "#constructor" },
      { label: "Хит-боксы", href: "#hits" },
      { label: "Доставка", href: "#footer" },
    ],
    cta: "Собрать бокс",
    countdown: (d: number) => `До Нового года ${d} ${ruPlural(d, ["день", "дня", "дней"])} — доставляем по Алматы`,
    h1: "Собери подарочный бокс сам",
    lead: "Любимому человеку, родителям, братьям и сёстрам — всем! Выбери подарки сам, а мы красиво упакуем и доставим по Алматы.",
    hitsCta: "Готовые хит-боксы",
    facts: [
      ["5–12 тыс. ₸", "за бокс"],
      ["20–30 мин", "на сборку"],
      ["−10%", "при заказе за 7 дней"],
    ],
    tree: "Ёлка с гирляндой и подарками под ней",
    stickers: ["Любимому", "Родителям", "День рождения", "Открытка от руки"],
    benefits: [
      ["hand", "Выбираешь сам", "Любой подарок из каталога"],
      ["truck", "По Алматы", "Курьер или самовывоз"],
      ["qr", "Kaspi QR", "Перевод или оплата по QR"],
    ] as [BenefitIcon, string, string][],
    howTitle: "3 шага — и бокс готов",
    steps: [
      ["Кому?", "Любимому, родителям, братьям и сёстрам, на день рождения — выбери, для кого подарок."],
      ["Размер бокса", "Мини (2–3 предмета), Стандарт (4–5) или Большой (6–7)."],
      ["Подарки и открытка", "Выбери подарки в каталоге и напиши свои слова для открытки. Остальное сделаем мы."],
    ],
    sizes: [
      { id: "mini", title: "Мини", qty: "2–3 предмета", scale: "w-[72px]", tone: "sky" },
      { id: "standard", title: "Стандарт", qty: "4–5 предметов", scale: "w-[96px]", tone: "primary", hit: true },
      { id: "large", title: "Большой", qty: "6–7 предметов", scale: "w-[120px]", tone: "violet" },
    ] satisfies Size[],
    popular: "Берут чаще всего",
    hitsTitle: "Нет времени? Возьми готовый",
    hitsSub: "Боксы, которые мы уже собрали: выбери и закажи в WhatsApp.",
    hits: [
      { id: "love", name: "Бокс «Любовь»", category: "Для пары", text: "Новогодний бокал × 2, свеча × 2, мягкая игрушка, брелок", tone: "primary" },
      { id: "family", name: "Для близких", category: "Семье", text: "Тасбих (чётки), тёплые носки, бокал, свеча, блокнот, бутылка", tone: "mint" },
      { id: "birthday", name: "Хит на день рождения", category: "День рождения", text: "Игра UNO, брелок, свеча × 2, пластилин, блокнот, бутылка", tone: "sun" },
    ] satisfies Hit[],
    order: "Заказать",
    inside: "Что внутри",
    close: "Закрыть",
    giftCount: (n: number) => `${n} ${ruPlural(n, ["подарок", "подарка", "подарков"])}`,
    loadingItems: "Загружаем состав…",
    hitMessage: (name: string) => `Здравствуйте! Хочу заказать хит-бокс ${quoted(name)}.`,
    promoKicker: "Новый год, 14 февраля, 8 марта, Наурыз",
    promoTitle: "Закажи за 7 дней до доставки — −10%",
    promoText: "В каждом боксе — QR и карточка «500 ₸ на следующий заказ». Запишем твои праздники и напомним о них заранее.",
    promoBadge: "за 7 дней",
    footerTagline: "Дофамин — радость и тому, кто дарит",
    footerCols: [
      { title: "Покупка", links: ["Конструктор", "Хит-боксы", "Корпоративный бокс"] },
      { title: "Информация", links: ["Доставка и оплата", "Возврат", "Частые вопросы"] },
      { title: "Контакты", links: ["Instagram, TikTok, Threads", "Алматы"] },
    ],
    payments: "Kaspi QR, Kaspi Pay, перевод",
  },
} satisfies Record<Lang, unknown>;

const useT = () => T[useLang().lang];

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

function SectionHeading({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-sm">
      <h2 className="font-display text-[34px] leading-[1.1] text-ink md:text-h2">{title}</h2>
      {sub && <p className="max-w-[600px] font-body text-body-lg leading-[1.55] text-ink-muted">{sub}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

function Logo({ light = false }: { light?: boolean }) {
  return (
    <a href="#" className="flex items-center gap-sm">
      <span className="flex size-11 items-center justify-center rounded-[14px] bg-primary font-display text-[24px] text-on-primary">Д</span>
      <span className={`font-display text-[24px] ${light ? "text-on-primary" : "hidden text-ink min-[420px]:inline"}`}>Дофамин</span>
    </a>
  );
}

function Header() {
  const t = useT();
  return (
    <header className="sticky top-0 z-20 flex w-full items-center justify-between border-b border-border bg-surface/90 px-md py-md backdrop-blur lg:px-page-x">
      <Logo />
      <nav className="hidden items-center gap-lg font-body text-body font-medium whitespace-nowrap text-ink min-[1360px]:flex">
        {t.nav.map((n) => (
          <a key={n.href} href={n.href} className="hover:text-primary">
            {n.label}
          </a>
        ))}
      </nav>
      <div className="flex items-center gap-sm">
        <span className="hidden sm:contents">
          <Button variant="Secondary" href={WHATSAPP_URL}>
            WhatsApp
          </Button>
        </span>
        <LangSwitch />
        <Button href="#constructor">{t.cta}</Button>
      </div>
    </header>
  );
}

function Hero() {
  const t = useT();
  const days = daysToNewYear();
  const spots = [
    { x: 4, y: 12, dot: "bg-primary" },
    { x: 70, y: 26, dot: "bg-mint" },
    { x: 2, y: 44, dot: "bg-sun" },
    { x: 58, y: 62, dot: "bg-violet" },
  ];
  const stickers = spots.map((p, i) => ({ ...p, label: t.stickers[i] }));
  return (
    <section className="relative flex w-full flex-col items-center gap-2xl px-md pt-2xl pb-2xl lg:flex-row lg:px-page-x lg:pt-[72px] lg:pb-3xl">
      <div className="flex min-w-0 flex-1 flex-col gap-lg">
        {days && (
          <p className="self-start rounded-pill bg-pine-soft px-md py-xs font-body text-small font-semibold text-pine">
            {t.countdown(days)}
          </p>
        )}
        <h1 className="max-w-[600px] font-display text-[44px] leading-[1.05] text-ink sm:text-display">{t.h1}</h1>
        <p className="max-w-[520px] font-body text-body-lg leading-[1.55] text-ink-muted">
          {t.lead}
        </p>
        <div className="flex flex-wrap gap-sm">
          <Button href="#constructor">{t.cta}</Button>
          <Button variant="Secondary" href="#hits">
            {t.hitsCta}
          </Button>
        </div>
        <ul className="flex flex-wrap gap-x-lg gap-y-xs pt-xs font-body text-small text-ink-muted">
          {t.facts.map(([b, rest]) => (
            <li key={b}>
              <b className="text-ink">{b}</b> {rest}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative w-full max-w-[560px] shrink-0">
        <TreeScene label={t.tree} />
        {stickers.map((s) => (
          <span
            key={s.label}
            className="absolute hidden items-center gap-xs rounded-pill bg-surface px-md py-sm font-body text-small font-semibold whitespace-nowrap text-ink shadow-[0_10px_30px_rgba(58,35,64,0.10)] sm:flex"
            style={{ left: `${s.x}%`, top: `${s.y}%` }}
          >
            <span className={`size-2.5 rounded-full ${s.dot}`} />
            {s.label}
          </span>
        ))}
      </div>
    </section>
  );
}

function Benefits() {
  const t = useT();
  const icons: Record<BenefitIcon, string> = { hand: iconHand, truck: iconTruck, qr: iconQr };
  const list = t.benefits.map(([icon, title, text]) => ({ icon: icons[icon], title, text }));
  return (
    <section className="w-full px-md lg:px-page-x">
      <ul className="grid grid-cols-1 gap-lg border-y border-border py-lg sm:grid-cols-3">
        {list.map((b) => (
          <li key={b.title} className="flex items-center gap-md">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface">
              <img src={b.icon} alt="" className="size-[20px]" />
            </span>
            <div className="flex flex-col gap-[2px]">
              <p className="font-body text-body font-bold text-ink">{b.title}</p>
              <p className="font-body text-small text-ink-muted">{b.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HowItWorks() {
  const t = useT();
  return (
    <section id="how" className="flex w-full scroll-mt-24 flex-col gap-2xl bg-surface px-md py-2xl lg:px-page-x lg:py-3xl">
      <SectionHeading title={t.howTitle} />
      <ol className="relative grid grid-cols-1 gap-xl md:grid-cols-3">
        {/* ribbon connecting the steps */}
        <span aria-hidden="true" className="absolute top-[22px] right-[16%] left-[16%] hidden border-t-2 border-dashed border-primary/30 md:block" />
        {t.steps.map(([title, text], i) => ({ n: i + 1, title, text })).map((s) => (
          <li key={s.n} className="relative flex flex-col items-start gap-sm md:items-center md:text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-primary font-display text-[22px] text-on-primary ring-8 ring-surface">
              {s.n}
            </span>
            <h3 className="pt-xs font-display text-[26px] leading-[1.1] text-ink">{s.title}</h3>
            <p className="max-w-[320px] font-body text-body leading-[1.55] text-ink-muted">{s.text}</p>
          </li>
        ))}
      </ol>
      <div className="grid grid-cols-1 gap-md md:grid-cols-3">
        {t.sizes.map((s) => {
          const [body, lid, ribbon] = boxColors[s.tone];
          return (
            <div key={s.id} className={`relative flex items-end justify-between gap-md rounded-[28px] p-lg ${s.hit ? "bg-primary-soft" : "bg-bg"}`}>
              <div className="flex flex-col gap-1">
                <h3 className="font-display text-[26px] text-ink">{s.title}</h3>
                <p className="font-body text-body text-ink-muted">{s.qty}</p>
              </div>
              <GiftBox body={body} lid={lid} ribbon={ribbon} className={`shrink-0 ${s.scale}`} />
              {s.hit && (
                <span className="absolute -top-3 left-lg rounded-pill bg-ink px-sm py-1 font-body text-[12px] font-bold text-on-primary">{t.popular}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Photo of a packed ready box, or the drawn box when there is none yet. */
function HitPicture({ h, sizes }: { h: Hit; sizes: string }) {
  const [body, lid, ribbon] = boxColors[h.tone];
  return HIT_PHOTOS.has(h.id) ? (
    <img
      src={`/images/hits/${h.id}-800.webp`}
      srcSet={`/images/hits/${h.id}-800.webp 800w, /images/hits/${h.id}.webp 1600w`}
      sizes={sizes}
      alt={`${h.name}: ${h.text}`}
      loading="lazy"
      decoding="async"
      width={800}
      height={520}
      className="absolute inset-0 size-full object-cover"
    />
  ) : (
    <GiftBox body={body} lid={lid} ribbon={ribbon} className="w-[170px] drop-shadow-[0_18px_20px_rgba(58,35,64,0.12)]" />
  );
}

function HitBoxes() {
  const t = useT();
  const [open, setOpen] = useState<Hit | null>(null);
  return (
    <section id="hits" className="flex w-full scroll-mt-24 flex-col gap-2xl bg-surface px-md py-2xl lg:px-page-x lg:py-3xl">
      <SectionHeading title={t.hitsTitle} sub={t.hitsSub} />
      <div className="grid grid-cols-1 gap-lg md:grid-cols-3">
        {t.hits.map((h) => {
          const photo = HIT_PHOTOS.has(h.id);
          return (
            <article key={h.id} className="flex flex-col gap-md">
              <button
                type="button"
                onClick={() => setOpen(h)}
                aria-haspopup="dialog"
                aria-label={`${t.inside}: ${h.name}`}
                className={`group relative flex aspect-[3/2] w-full cursor-pointer items-center justify-center overflow-hidden rounded-[28px] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink ${toneSoft[h.tone]}`}
              >
                <HitPicture h={h} sizes="(min-width: 768px) 33vw, 100vw" />
                <span className={`absolute top-md left-md font-hand text-[22px] text-ink-muted ${photo ? "rounded-full bg-surface/85 px-sm py-[2px] backdrop-blur-sm" : ""}`}>{h.category}</span>
                <span className="absolute right-md bottom-md rounded-pill bg-ink/85 px-md py-xs font-body text-small font-semibold text-on-primary transition group-hover:bg-ink">
                  {t.inside} →
                </span>
              </button>
              <div className="flex flex-col gap-xs px-xs">
                <h3 className="font-display text-[26px] leading-[1.1] text-ink">{h.name}</h3>
                <p className="font-body text-body leading-[1.5] text-ink-muted">{h.text}</p>
              </div>
              <div className="mt-auto flex items-center justify-end px-xs">
                <Button variant="Dark" href={buildWhatsAppUrl(t.hitMessage(h.name))}>
                  {t.order}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      {open && <HitDialog h={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/**
 * What a ready box holds: product photos and names from the live catalogue. A native modal
 * <dialog>: Esc, focus and the screen reader come for free; a click on the backdrop closes it.
 * The catalogue is loaded only while the dialog is open.
 */
function HitDialog({ h, onClose }: { h: Hit; onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const inv = useInventory();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const nameOf = (id: string) => {
    const row = inv.rows.find((r) => r.id === id);
    return row ? (lang === "kk" ? row.name_kk : row.name_ru) : null;
  };
  const items = HIT_ITEMS[h.id];
  const total = items.reduce((n, [, q]) => n + q, 0);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="hit-dialog-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[620px] overflow-y-auto rounded-[28px] bg-surface p-0 text-ink shadow-[0_24px_60px_rgba(58,35,64,0.3)] backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex flex-col gap-lg p-lg">
        <div className={`relative flex aspect-[3/2] max-h-[34dvh] w-full items-center justify-center overflow-hidden rounded-[20px] ${toneSoft[h.tone]}`}>
          <HitPicture h={h} sizes="(min-width: 680px) 620px, 100vw" />
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label={t.close}
            className="absolute top-sm right-sm flex size-10 items-center justify-center rounded-full bg-surface/90 font-body text-[22px] leading-none text-ink shadow-sm hover:bg-surface"
          >
            ×
          </button>
        </div>
        <div className="flex flex-col gap-xs">
          <p className="font-hand text-[22px] text-ink-muted">{h.category}</p>
          <h2 id="hit-dialog-title" className="font-display text-[30px] leading-[1.1]">{h.name}</h2>
          <p className="font-body text-body font-semibold text-ink-muted">
            {t.inside} · {t.giftCount(total)}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-sm sm:grid-cols-3">
          {items.map(([id, qty]) => {
            const name = nameOf(id);
            return (
              <li key={id} className="flex flex-col gap-xs rounded-[18px] border border-border p-xs">
                <div className="relative aspect-square overflow-hidden rounded-[14px]" style={{ background: PHOTO_BG }}>
                  <ProductImg id={id} alt={name ?? ""} sizes="(min-width: 640px) 180px, 45vw" className="absolute inset-0 size-full object-contain" onError={() => {}} />
                  {qty > 1 && (
                    <span className="absolute top-xs right-xs rounded-pill bg-ink px-sm py-[2px] font-body text-small font-bold text-on-primary">× {qty}</span>
                  )}
                </div>
                <p className="px-xs pb-xs font-body text-small leading-tight font-semibold">
                  {name ?? <span className="text-ink-muted">{inv.status === "error" ? id : t.loadingItems}</span>}
                </p>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="Secondary" onClick={() => ref.current?.close()}>
            {t.close}
          </Button>
          <Button variant="Dark" href={buildWhatsAppUrl(t.hitMessage(h.name))}>
            {t.order}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

function Promo() {
  const t = useT();
  return (
    <section className="w-full px-md py-2xl lg:px-page-x lg:py-3xl">
      <div className="relative flex flex-col items-center gap-xl overflow-hidden rounded-[36px] bg-pine-soft p-xl md:flex-row md:p-2xl">
        <div className="flex flex-1 flex-col gap-md">
          <p className="font-body text-small font-semibold text-pine">{t.promoKicker}</p>
          <h2 className="max-w-[600px] font-display text-[34px] leading-[1.1] text-ink md:text-h2">{t.promoTitle}</h2>
          <p className="max-w-[560px] font-body text-body-lg leading-[1.55] text-ink-muted">
            {t.promoText}
          </p>
          <div>
            <Button variant="Dark" href="#constructor">
              {t.cta}
            </Button>
          </div>
        </div>
        {/* discount as a hanging ornament */}
        <div className="flex shrink-0 flex-col items-center">
          <span className="h-[48px] w-px bg-pine/40" aria-hidden="true" />
          <span className="h-[14px] w-[34px] rounded-t-[6px] bg-[#c9b07a]" aria-hidden="true" />
          <div className="flex size-[200px] flex-col items-center justify-center rounded-full bg-sun shadow-[inset_-18px_-20px_0_rgba(0,0,0,0.05)]">
            <span className="font-display text-[56px] leading-none text-ink">−10%</span>
            <span className="pt-xs font-hand text-[24px] text-ink">{t.promoBadge}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const t = useT();
  const cols = t.footerCols.map((c, i) => (i === 2 ? { ...c, links: [`WhatsApp: ${WHATSAPP_PHONE_DISPLAY}`, ...c.links] } : c));
  return (
    <footer id="footer" className="flex w-full flex-col gap-2xl bg-ink px-md py-2xl lg:px-page-x lg:py-3xl">
      <div className="flex flex-col justify-between gap-2xl md:flex-row">
        <div className="flex flex-col gap-md">
          <Logo light />
          <p className="max-w-[300px] font-hand text-[24px] leading-[1.2] text-primary-soft">{t.footerTagline}</p>
        </div>
        {cols.map((c) => (
          <div key={c.title} className="flex flex-col gap-sm">
            <p className="font-body text-body font-bold text-on-primary">{c.title}</p>
            {c.links.map((l) => (
              <a key={l} href={l.startsWith("WhatsApp") ? WHATSAPP_URL : "#"} className="font-body text-body text-on-primary/70 hover:text-on-primary">
                {l}
              </a>
            ))}
          </div>
        ))}
      </div>
      <hr className="border-on-primary/15" />
      <div className="flex flex-wrap justify-between gap-sm font-body text-small text-on-primary/70">
        <span>© 2026 Дофамин, Алматы</span>
        <span>{t.payments}</span>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */

export default function DopamineLanding() {
  return (
    <div className="flex min-h-screen w-full flex-col items-stretch bg-bg font-body text-ink">
      <Header />
      <main className="relative flex flex-col">
        <Garland className="absolute top-0 left-0 z-10" />
        <Hero />
        <Benefits />
        <HowItWorks />
        <BoxBuilder />
        <HitBoxes />
        <Promo />
      </main>
      <Footer />
    </div>
  );
}
