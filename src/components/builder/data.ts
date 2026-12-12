/**
 * Box builder data & pricing rules.
 * Figures come from the business plan (Дофамин — сыйлық бокс бизнес-жоспары).
 * Anything marked TODO must be confirmed before launch.
 * Every visible text has a Kazakh (kk) and a Russian (ru) version.
 */
import type { Lang } from "../../lib/lang";
import type { InventoryRow, Tone } from "../../lib/stock";

export type { Tone };
export type Text = Record<Lang, string>;

export type RecipientId = "couple" | "parents" | "siblings" | "birthday" | "friend";
export const RECIPIENTS: { id: RecipientId; title: Text; hint: Text; tone: Tone }[] = [
  { id: "couple", title: { kk: "Жұптарға", ru: "Для пары" }, hint: { kk: "7–12 мың ₸", ru: "7–12 тыс. ₸" }, tone: "primary" },
  { id: "parents", title: { kk: "Ата-анаға", ru: "Родителям" }, hint: { kk: "8–12 мың ₸", ru: "8–12 тыс. ₸" }, tone: "mint" },
  { id: "siblings", title: { kk: "Бауырларға", ru: "Братьям и сёстрам" }, hint: { kk: "5–9 мың ₸", ru: "5–9 тыс. ₸" }, tone: "sky" },
  { id: "birthday", title: { kk: "Туған күн", ru: "День рождения" }, hint: { kk: "6–12 мың ₸", ru: "6–12 тыс. ₸" }, tone: "sun" },
  { id: "friend", title: { kk: "Досқа, ұстазға", ru: "Другу, учителю" }, hint: { kk: "5–8 мың ₸", ru: "5–8 тыс. ₸" }, tone: "violet" },
];

export type SizeId = "mini" | "standard" | "large";
/** min = items required to continue, max = box capacity. Packaging price per box size. */
/** boxId = the packaging row in the inventory whose stock limits this size. */
export const SIZES: { id: SizeId; boxId: string; title: Text; min: number; max: number; packaging: number; packagingNote: Text }[] = [
  // TODO: confirm packaging cost for Мини / Үлкен (plan only gives 1 200 ₸ for Стандарт)
  {
    id: "mini",
    boxId: "box-small",
    title: { kk: "Мини", ru: "Мини" },
    min: 2,
    max: 3,
    packaging: 900,
    packagingNote: { kk: "Шағын қорап, толтырғыш, лента, ашықхат", ru: "Маленькая коробка, наполнитель, лента, открытка" },
  },
  {
    id: "standard",
    boxId: "box-medium",
    title: { kk: "Стандарт", ru: "Стандарт" },
    min: 4,
    max: 5,
    packaging: 1200,
    packagingNote: { kk: "Орта қорап, толтырғыш, лента, ашықхат", ru: "Средняя коробка, наполнитель, лента, открытка" },
  },
  {
    id: "large",
    boxId: "box-large",
    title: { kk: "Үлкен", ru: "Большой" },
    min: 6,
    max: 7,
    packaging: 1500,
    packagingNote: { kk: "Үлкен қорап, толтырғыш, лента, ашықхат", ru: "Большая коробка, наполнитель, лента, открытка" },
  },
];

/** Filter ids match the `tags` of inventory rows. */
export type Filter = "all" | "newyear" | "cozy" | "dishes" | "hobby";
export const FILTERS: { id: Filter; label: Text }[] = [
  { id: "all", label: { kk: "Барлығы", ru: "Все" } },
  { id: "newyear", label: { kk: "Жаңа жыл", ru: "Новый год" } },
  { id: "cozy", label: { kk: "Жайлылық", ru: "Уют" } },
  { id: "dishes", label: { kk: "Ыдыс", ru: "Посуда" } },
  { id: "hobby", label: { kk: "Хобби мен ойындар", ru: "Хобби и игры" } },
];

/** A gift customers can put in the box; the list and stock come from Supabase (see useInventory). */
export type Item = { id: string; name: Text; price: number; tone: Tone; tags: string[]; stock: number; w: number; d: number; h: number };

export const rowToItem = (r: InventoryRow): Item => ({
  id: r.id,
  name: { kk: r.name_kk, ru: r.name_ru },
  price: r.price,
  tone: r.tone,
  tags: r.tags,
  stock: r.stock,
  // numeric columns may arrive as strings from realtime
  w: Number(r.w_cm),
  d: Number(r.d_cm),
  h: Number(r.h_cm),
});

/** Share paid upfront (plan: «кемі 50%»). */
export const PREPAY_SHARE = 0.5;

/** Almaty districts — used only to structure the courier address (no prices attached). */
export const DISTRICTS = [
  { id: "almaly", name: { kk: "Алмалы", ru: "Алмалинский" } },
  { id: "auezov", name: { kk: "Әуезов", ru: "Ауэзовский" } },
  { id: "bostandyk", name: { kk: "Бостандық", ru: "Бостандыкский" } },
  { id: "zhetysu", name: { kk: "Жетісу", ru: "Жетысуский" } },
  { id: "medeu", name: { kk: "Медеу", ru: "Медеуский" } },
  { id: "nauryzbay", name: { kk: "Наурызбай", ru: "Наурызбайский" } },
  { id: "turksib", name: { kk: "Түрксіб", ru: "Турксибский" } },
  { id: "alatau", name: { kk: "Алатау", ru: "Алатауский" } },
] as const;
export type District = (typeof DISTRICTS)[number]["id"];

export const toneSoft: Record<Tone, string> = {
  primary: "bg-primary-soft",
  violet: "bg-violet-soft",
  mint: "bg-mint-soft",
  sun: "bg-sun-soft",
  sky: "bg-sky-soft",
};
export const toneSolid: Record<Tone, string> = {
  primary: "bg-primary",
  violet: "bg-violet",
  mint: "bg-mint",
  sun: "bg-sun",
  sky: "bg-sky",
};
