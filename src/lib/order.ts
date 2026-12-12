import { WHATSAPP_URL } from "../config";
import { daysBetween, formatDate, isValidCalendarDate, type CalendarDate } from "./dates";
import { itemsWord, type Lang } from "./lang";
import { formatTenge, type OrderPricing } from "./pricing";

export type DeliveryMethod = "courier" | "pickup";

export type OrderLine = { name: string; price: number; qty: number };

export type OrderDraft = {
  recipientTitle: string | null;
  size: { title: string; min: number; max: number } | null;
  lines: OrderLine[];
  customerName: string;
  customerPhone: string;
  deliveryDate: CalendarDate | "";
  method: DeliveryMethod;
  district: string;
  street: string;
  receiverName: string;
  receiverPhone: string;
  message: string;
  from: string;
};

export type OrderField = "box" | "customerName" | "customerPhone" | "deliveryDate" | "street" | "receiverPhone";
export type OrderErrors = Partial<Record<OrderField, string>>;

/* ---------------- phone ---------------- */

/**
 * Normalises Kazakhstan numbers to "77XXXXXXXXX" (11 digits).
 * Accepts "8 775 778 59 45", "+7 (775) 778-59-45", "7776386617", "77776386617".
 * Returns null if it is not a valid +7 7XX number.
 */
export function normalizeKzPhone(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("8")) d = "7" + d.slice(1);
  else if (d.length === 10 && d.startsWith("7")) d = "7" + d;
  return /^77\d{9}$/.test(d) ? d : null;
}

/** "77776386617" → "+7 777 638 6617" */
export function formatKzPhone(normalized: string): string {
  return `+7 ${normalized.slice(1, 4)} ${normalized.slice(4, 7)} ${normalized.slice(7)}`;
}

/* ---------------- validation ---------------- */

const ERR = {
  kk: {
    noSize: "Бокс өлшемін таңда",
    tooFew: (min: number, count: number) => `Боксқа кемінде ${min} зат қос (қазір ${count})`,
    tooMany: (max: number) => `Бұл боксқа ең көбі ${max} зат сияды`,
    name: "Атыңды жаз",
    phone: "Телефон нөміріңді жаз",
    phoneBad: "Нөмірді дұрыс жаз: +7 7XX XXX XX XX",
    date: "Жеткізу күнін таңда",
    dateBad: "Күн дұрыс емес",
    datePast: "Өткен күнді таңдауға болмайды",
    street: "Жеткізу мекенжайын жаз",
  },
  ru: {
    noSize: "Выбери размер бокса",
    tooFew: (min: number, count: number) => `Добавь в бокс минимум ${min} ${itemsWord(min, "ru")} (сейчас ${count})`,
    tooMany: (max: number) => `В этот бокс помещается максимум ${max} ${itemsWord(max, "ru")}`,
    name: "Напиши своё имя",
    phone: "Напиши номер телефона",
    phoneBad: "Проверь номер: +7 7XX XXX XX XX",
    date: "Выбери дату доставки",
    dateBad: "Неверная дата",
    datePast: "Нельзя выбрать прошедшую дату",
    street: "Напиши адрес доставки",
  },
} satisfies Record<Lang, unknown>;

export function validateOrder(d: OrderDraft, today: CalendarDate, lang: Lang = "kk"): OrderErrors {
  const t = ERR[lang];
  const e: OrderErrors = {};
  const count = d.lines.reduce((s, l) => s + l.qty, 0);

  if (!d.size) e.box = t.noSize;
  else if (count < d.size.min) e.box = t.tooFew(d.size.min, count);
  else if (count > d.size.max) e.box = t.tooMany(d.size.max);

  if (!d.customerName.trim()) e.customerName = t.name;
  if (!d.customerPhone.trim()) e.customerPhone = t.phone;
  else if (!normalizeKzPhone(d.customerPhone)) e.customerPhone = t.phoneBad;

  if (!d.deliveryDate) e.deliveryDate = t.date;
  else if (!isValidCalendarDate(d.deliveryDate)) e.deliveryDate = t.dateBad;
  else if (daysBetween(today, d.deliveryDate) < 0) e.deliveryDate = t.datePast;

  if (d.method === "courier") {
    if (!d.street.trim()) e.street = t.street;
    if (d.receiverPhone.trim() && !normalizeKzPhone(d.receiverPhone)) e.receiverPhone = t.phoneBad;
  }
  return e;
}

export const isOrderValid = (errors: OrderErrors) => Object.keys(errors).length === 0;

/* ---------------- WhatsApp message ---------------- */

export const DELIVERY_COST_NOTE: Record<Lang, string> = {
  kk: "Жеткізу құны тапсырыс рәсімделгеннен кейін нақтыланады",
  ru: "Стоимость доставки уточним после оформления заказа",
};
export const DELIVERY_DATE_NOTE: Record<Lang, string> = {
  kk: "Жеткізу күні мен мүмкіндігі қосымша келісіледі",
  ru: "Дату и возможность доставки согласуем дополнительно",
};

const MSG = {
  kk: {
    hello: "Сәлеметсіз бе! Дофамин сайтынан жаңа тапсырыс:",
    orderNo: (n: number) => `Тапсырыс №${n}`,
    customer: "Тапсырыс беруші",
    phone: "Телефон",
    recipient: "Кімге",
    size: (t: string, min: number, max: number) => `Бокс өлшемі: ${t} (${min}–${max} зат)`,
    count: "Заттар саны",
    contents: "Құрамы:",
    items: "Заттар құны",
    packaging: "Сыйлық орамы",
    discount: "Жеңілдік (10%, 7 күн бұрын тапсырыс)",
    noDiscount: "Жеңілдік: жоқ",
    total: "Барлығы (жеткізусіз)",
    date: (d: string) => `Жеткізу күні: ${d} (келісу қажет)`,
    method: "Алу тәсілі",
    courier: "Курьер",
    pickup: "Өзім алып кетемін",
    address: (district: string, street: string) => `Мекенжай: Алматы, ${district} ауданы, ${street}`,
    receiver: "Алушы",
    deliveryCost: "Жеткізу құны: тапсырыс рәсімделгеннен кейін нақтыланады",
    pickupNote: "Алу орны мен уақыты WhatsApp арқылы келісіледі",
    card: "Ашықхат",
  },
  ru: {
    hello: "Здравствуйте! Новый заказ с сайта Дофамин:",
    orderNo: (n: number) => `Заказ №${n}`,
    customer: "Заказчик",
    phone: "Телефон",
    recipient: "Кому",
    size: (t: string, min: number, max: number) => `Размер бокса: ${t} (${min}–${max} ${itemsWord(max, "ru")})`,
    count: "Количество предметов",
    contents: "Состав:",
    items: "Стоимость подарков",
    packaging: "Подарочная упаковка",
    discount: "Скидка (10%, заказ за 7 дней)",
    noDiscount: "Скидка: нет",
    total: "Итого (без доставки)",
    date: (d: string) => `Дата доставки: ${d} (нужно согласовать)`,
    method: "Способ получения",
    courier: "Курьер",
    pickup: "Самовывоз",
    address: (district: string, street: string) => `Адрес: Алматы, ${district} район, ${street}`,
    receiver: "Получатель",
    deliveryCost: "Стоимость доставки: уточнится после оформления заказа",
    pickupNote: "Место и время самовывоза согласуем в WhatsApp",
    card: "Открытка",
  },
} satisfies Record<Lang, unknown>;

/**
 * Plain-text order message in the customer's language. Call only for a valid draft.
 * recipientTitle, size.title, line names and district must already be in `lang`.
 */
export function buildOrderMessage(d: OrderDraft, p: OrderPricing, lang: Lang = "kk", orderNo?: number): string {
  const t = MSG[lang];
  const phone = normalizeKzPhone(d.customerPhone);
  const receiverPhone = normalizeKzPhone(d.receiverPhone);
  const out: string[] = [
    t.hello,
    ...(orderNo ? [t.orderNo(orderNo)] : []),
    "",
    `${t.customer}: ${d.customerName.trim()}`,
    `${t.phone}: ${phone ? formatKzPhone(phone) : d.customerPhone.trim()}`,
    "",
  ];
  if (d.recipientTitle) out.push(`${t.recipient}: ${d.recipientTitle}`);
  if (d.size) out.push(t.size(d.size.title, d.size.min, d.size.max));
  out.push(`${t.count}: ${p.itemCount}`, t.contents);
  for (const l of d.lines) out.push(`• ${l.name} × ${l.qty} — ${formatTenge(l.price * l.qty)}`);
  out.push(
    "",
    `${t.items}: ${formatTenge(p.itemsTotal)}`,
    `${t.packaging}: ${formatTenge(p.packaging)}`,
    p.discount > 0 ? `${t.discount}: −${formatTenge(p.discount)}` : t.noDiscount,
    `${t.total}: ${formatTenge(p.total)}`,
    "",
    t.date(d.deliveryDate ? formatDate(d.deliveryDate, lang) : "—"),
    `${t.method}: ${d.method === "courier" ? t.courier : t.pickup}`,
  );
  if (d.method === "courier") {
    out.push(t.address(d.district, d.street.trim()));
    if (d.receiverName.trim() || receiverPhone)
      out.push(`${t.receiver}: ${[d.receiverName.trim(), receiverPhone ? formatKzPhone(receiverPhone) : ""].filter(Boolean).join(", ")}`);
    out.push(t.deliveryCost);
  } else {
    out.push(t.pickupNote);
  }
  if (d.message.trim()) out.push("", `${t.card}: «${d.message.trim()}»${d.from.trim() ? ` — ${d.from.trim()}` : ""}`);
  return out.join("\n");
}

export function buildWhatsAppUrl(message: string): string {
  return `${WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
}
