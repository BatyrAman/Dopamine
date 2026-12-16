/**
 * Box builder V2 — Figma frames:
 *   "V2 · Desktop · Box Builder", "V2 · Desktop · Review & Checkout",
 *   "V2 · Mobile · Box Builder", "V2 · Mobile · Bottom sheet", "V2 · Mobile · Review & Checkout".
 * Flow: Кімге → Өлшем → Заттар → Ашықхат → Тексеру (contacts, date, delivery → WhatsApp).
 * Business rules live in src/lib (pricing, promo, order) — this file only renders them.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "../Button";
import { Icon } from "./Icons";
import {
  DISTRICTS,
  FILTERS,
  RECIPIENTS,
  SIZES,
  rowToItem,
  toneSoft,
  toneSolid,
  type District,
  type Filter,
  type Item,
  type RecipientId,
  type SizeId,
  type Tone,
} from "./data";
import { goal, STEP_GOALS } from "../../lib/metrika";
import { DELIVERY_COST_NOTE, DELIVERY_DATE_NOTE, buildOrderMessage, buildWhatsAppUrl, isOrderValid, validateOrder, type DeliveryMethod, type OrderDraft, type OrderField } from "../../lib/order";
import { calculatePricing, formatTenge } from "../../lib/pricing";
import { PROMO_TEXT, isPromoEligible } from "../../lib/promo";
import { addDays, todayCalendarDate } from "../../lib/dates";
import { WHATSAPP_PHONE_DISPLAY } from "../../config";
import { itemsWord, ruPlural, type Lang } from "../../lib/lang";
import { useLang } from "../../i18n";
import { supabase } from "../../lib/supabase";
import { useInventory } from "../../lib/useInventory";
import { canAddMore, clampCart } from "../../lib/stock";
import { boxPrice } from "../../lib/adminEdit";
import { layerCount, packBox, volumeShare, type Box, type Piece } from "../../lib/pack";
import { flySource, queueFlight, runFlights } from "./flight";
import { PHOTO_BG, ProductImg, useProductPhoto } from "./ProductPhoto";

const BT = {
  kk: {
    steps: ["Кімге", "Өлшем", "Заттар", "Ашықхат", "Тексеру"],
    dec: "азайту",
    inc: "көбейту",
    remove: "өшіру",
    slotRequired: "Міндетті орын",
    slotExtra: "Қосымша орын",
    picked: (c: number, m: number) => `${c} / ${m} зат таңдалды`,
    addMore: (n: number) => `тағы ${n} зат қос`,
    readyMore: (n: number) => `дайын · тағы ${n} қосуға болады`,
    full: "бокс толы",
    itemsRow: (n: number) => `Заттар (${n})`,
    packaging: "Сыйлық орамы",
    pickSize: "Өлшемді таңда",
    discount: "Жеңілдік (10%)",
    delivery: "Жеткізу",
    tbd: "Нақтыланады",
    total: "Барлығы",
    plusDelivery: "+ жеткізу (нақтыланады)",
    nextSize: "Келесі: өлшем",
    needRecipient: "Алдымен кімге екенін таңда",
    nextItems: "Келесі: заттар",
    needSize: "Бокс өлшемін таңда",
    addN: (n: number) => `Тағы ${n} зат қос`,
    reachMin: (m: number) => `${m} зат жиналғанда ашықхатқа өтесің`,
    nextCard: "Келесі: ашықхат",
    review: "Боксты тексеру",
    orderWa: "WhatsApp арқылы тапсырыс беру",
    fillMarked: "Белгіленген өрістерді толтыр",
    sentTo: (p: string) => `Тапсырыс ${p} нөміріне WhatsApp арқылы жіберіледі`,
    myBox: "Менің боксым",
    close: "Жабу",
    boxOf: (t: string) => `${t} бокс`,
    nothingYet: "Санат пен өлшем әлі таңдалмады",
    needMore: (n: number) => `Тағы ${n} зат қажет — каталогтан қос`,
    freeSlots: (n: number) => `Тағы ${n} орын бос`,
    stepsLabel: "Бокс жинау қадамдары",
    stepOf: (i: number, total: number) => `Қадам ${i} / ${total}`,
    recipientTitle: "Кімге сыйлық жинаймыз?",
    recipientSub: "Санатты таңда — каталогты соған сай ұсынамыз.",
    sizeTitle: "Бокс өлшемін таңда",
    sizeSub: "Өлшем қанша зат сиятынын анықтайды. Кейін өзгертуге болады.",
    hit: "Хит",
    range: (a: number, b: number) => `${a}–${b} зат`,
    wrap: "Орау",
    inBox: "Боксыңда",
    boxFull: "Бокс толы",
    add: "Қосу",
    itemsTitle: (t: string, a: number, b: number) => `${t} бокс: ${a}–${b} зат таңда`,
    itemsSub: (m: number) => `Бір затты бірнеше рет қосуға болады. ${m} зат жиналғанда келесі қадамға өтесің.`,
    changeShort: "Өзгерту",
    changeLong: "Өлшемді өзгерту",
    count: (n: number) => `${n} зат`,
    outOfStock: "* Зат таусылса, ұқсас затпен ауыстырамыз және алдын ала хабарлаймыз",
    cardTitle: "Ашықхатқа сөзің",
    cardSub: "Қазақша немесе орысша, қолмен жазамыз. Бос қалдырсаң — ашықхатсыз жібереміз.",
    wish: "Тілек",
    wishPh: "Мысалы: Жаным, сен менің ең үлкен қуанышымсың! Жаңа жылың құтты болсын",
    from: "Кімнен",
    fromPh: "Атың",
    edit: "Өзгерту",
    checkTitle: "Боксыңды тексер",
    checkSub: "Бәрі дұрыс па? Кез келген бөлімді «Өзгерту» арқылы түзете аласың.",
    ready: "дайын",
    card: "Ашықхат",
    noCard: "Ашықхатсыз",
    wrapTitle: "Орау",
    contacts: "Байланыс",
    name: "Атыңыз",
    phone: "Телефон (WhatsApp)",
    deliveryDate: "Жеткізу күні",
    method: "Алу тәсілі",
    courier: "Курьер",
    pickup: "Өзім алып кетемін",
    courierNote: "Алматы бойынша · құны кейін нақтыланады",
    pickupNote: "Алу орны мен уақыты WhatsApp арқылы келісіледі",
    district: "Аудан (Алматы)",
    street: "Көше, үй, пәтер",
    streetPh: "Абай даңғылы 150, 24-пәтер",
    receiver: "Алушының аты (басқа адам болса)",
    receiverPhone: "Алушының телефоны (басқа адам болса)",
    blocked: "WhatsApp ашылмады — браузер жаңа терезені бөгеп тастаған болуы мүмкін.",
    sendWa: "Тапсырысты WhatsApp-қа жіберу",
    builderTitle: "Боксыңды өзің жина",
    back: (s: string) => `Артқа: ${s.toLowerCase()}`,
    barCount: (c: number, m: number) => `${c} / ${m} зат${c < m ? ` · тағы ${m - c}` : ""}`,
    empty: "Бокс бос",
    myBoxShort: "Боксым",
    left: (n: number) => `${n} дана қалды`,
    noRoom: "Қорапқа сыймайды",
    approx: (w: number, d: number) => `≈ ${w} × ${d} см`,
    boxSize: (w: number, d: number) => `Қорап ${w} × ${d} см`,
    layers: (n: number) => `${n} қабат`,
    volumeTaken: (p: number) => `көлемінің ${p}% толды`,
    boxEmpty: "Сыйлық қос — ол осы қорапқа түседі",
    boxHint: "Сыйлықтарды бәрі бір қорапқа сыятындай орналастырамыз: түбі толса, үстіне екінші қабат. Орын жетпесе, затты қосу мүмкін емес.",
    boxLabel: (names: string) => `Қораптың үстінен көрінісі: ${names}`,
    soldOut: "Таусылды",
    boxesOut: "Қораптар таусылды",
    loading: "Каталог жүктелуде…",
    loadError: "Каталог әзірге жүктелмеді — өзіміз қайта көріп жатырмыз. Ұзаққа созылса, WhatsApp-қа жаз.",
    retry: "Қайталау",
    stockCut: (names: string) => `«${names}» біреу сатып алып қойды — боксыңнан алып тастадық.`,
    sending: "Рәсімделуде…",
    orderFailed: "Тапсырыс рәсімделмеді. Интернетті тексеріп, қайта көр немесе WhatsApp-қа жаз.",
    orderBusy: "Қазір тапсырыс өте көп. Бірнеше минуттан кейін қайта көр немесе WhatsApp-қа жаз.",
    shortNow: (names: string) => `Кешір, «${names}» жаңа ғана таусылды. Боксты түзетіп, қайта жібер.`,
    doneTitle: (n: number) => `№${n} тапсырыс рәсімделді`,
    doneText: "Заттар сен үшін брондалды. Тапсырыс пен төлемді растау үшін WhatsApp-тағы хабарламаны жібер.",
    openWa: "WhatsApp ашу",
    newBox: "Тағы бір бокс жинау",
  },
  ru: {
    steps: ["Кому", "Размер", "Подарки", "Открытка", "Проверка"],
    dec: "уменьшить",
    inc: "увеличить",
    remove: "удалить",
    slotRequired: "Обязательное место",
    slotExtra: "Дополнительное место",
    picked: (c: number, m: number) => `Выбрано ${c} из ${m}`,
    addMore: (n: number) => `добавь ещё ${n}`,
    readyMore: (n: number) => `готово · можно добавить ещё ${n}`,
    full: "бокс заполнен",
    itemsRow: (n: number) => `Подарки (${n})`,
    packaging: "Подарочная упаковка",
    pickSize: "Выбери размер",
    discount: "Скидка (10%)",
    delivery: "Доставка",
    tbd: "Уточняется",
    total: "Итого",
    plusDelivery: "+ доставка (уточняется)",
    nextSize: "Далее: размер",
    needRecipient: "Сначала выбери, кому подарок",
    nextItems: "Далее: подарки",
    needSize: "Выбери размер бокса",
    addN: (n: number) => `Добавь ещё ${n}`,
    reachMin: (m: number) => `Когда соберёшь ${m} ${itemsWord(m, "ru")}, перейдёшь к открытке`,
    nextCard: "Далее: открытка",
    review: "Проверить бокс",
    orderWa: "Заказать через WhatsApp",
    fillMarked: "Заполни отмеченные поля",
    sentTo: (p: string) => `Заказ уйдёт в WhatsApp на номер ${p}`,
    myBox: "Мой бокс",
    close: "Закрыть",
    boxOf: (t: string) => `Бокс «${t}»`,
    nothingYet: "Получатель и размер ещё не выбраны",
    needMore: (n: number) => `Нужно ещё ${n} — добавь из каталога`,
    freeSlots: (n: number) => `Свободно мест: ${n}`,
    stepsLabel: "Шаги сборки бокса",
    stepOf: (i: number, total: number) => `Шаг ${i} из ${total}`,
    recipientTitle: "Кому собираем подарок?",
    recipientSub: "Выбери получателя — подскажем подходящие подарки.",
    sizeTitle: "Выбери размер бокса",
    sizeSub: "От размера зависит, сколько подарков поместится. Его можно поменять позже.",
    hit: "Хит",
    range: (a: number, b: number) => `${a}–${b} ${itemsWord(b, "ru")}`,
    wrap: "Упаковка",
    inBox: "В боксе",
    boxFull: "Бокс заполнен",
    add: "Добавить",
    itemsTitle: (t: string, a: number, b: number) => `Бокс «${t}»: выбери ${a}–${b} ${itemsWord(b, "ru")}`,
    itemsSub: (m: number) => `Один подарок можно добавить несколько раз. Когда наберёшь ${m}, перейдёшь дальше.`,
    changeShort: "Изменить",
    changeLong: "Изменить размер",
    count: (n: number) => `${n} ${itemsWord(n, "ru")}`,
    outOfStock: "* Если что-то закончится, заменим похожим и заранее предупредим",
    cardTitle: "Твои слова для открытки",
    cardSub: "Напишем от руки — на русском или казахском. Оставишь пустым — отправим без открытки.",
    wish: "Пожелание",
    wishPh: "Например: Ты моя самая большая радость! С Новым годом",
    from: "От кого",
    fromPh: "Твоё имя",
    edit: "Изменить",
    checkTitle: "Проверь свой бокс",
    checkSub: "Всё верно? Любой раздел можно поправить кнопкой «Изменить».",
    ready: "готов",
    card: "Открытка",
    noCard: "Без открытки",
    wrapTitle: "Упаковка",
    contacts: "Контакты",
    name: "Твоё имя",
    phone: "Телефон (WhatsApp)",
    deliveryDate: "Дата доставки",
    method: "Способ получения",
    courier: "Курьер",
    pickup: "Самовывоз",
    courierNote: "По Алматы · стоимость уточним позже",
    pickupNote: "Место и время согласуем в WhatsApp",
    district: "Район (Алматы)",
    street: "Улица, дом, квартира",
    streetPh: "пр. Абая 150, кв. 24",
    receiver: "Имя получателя (если это другой человек)",
    receiverPhone: "Телефон получателя (если это другой человек)",
    blocked: "WhatsApp не открылся — возможно, браузер заблокировал новое окно.",
    sendWa: "Отправить заказ в WhatsApp",
    builderTitle: "Собери бокс сам",
    back: (s: string) => `Назад: ${s.toLowerCase()}`,
    barCount: (c: number, m: number) => `${c} из ${m}${c < m ? ` · ещё ${m - c}` : ""}`,
    empty: "Бокс пуст",
    myBoxShort: "Мой бокс",
    left: (n: number) => `Осталось ${n} шт.`,
    noRoom: "Не помещается",
    approx: (w: number, d: number) => `≈ ${w} × ${d} см`,
    boxSize: (w: number, d: number) => `Коробка ${w} × ${d} см`,
    layers: (n: number) => `${n} ${ruPlural(n, ["слой", "слоя", "слоёв"])}`,
    volumeTaken: (p: number) => `заполнено ${p}% объёма`,
    boxEmpty: "Добавь подарок — он ляжет в эту коробку",
    boxHint: "Раскладываем подарки так, чтобы всё поместилось в одну коробку: когда дно заполнено — вторым слоем сверху. Если места не хватает, предмет добавить нельзя.",
    boxLabel: (names: string) => `Коробка, вид сверху: ${names}`,
    soldOut: "Нет в наличии",
    boxesOut: "Коробки закончились",
    loading: "Загружаем каталог…",
    loadError: "Каталог пока не загрузился — пробуем снова сами. Если это надолго, напиши нам в WhatsApp.",
    retry: "Повторить",
    stockCut: (names: string) => `Пока ты собирал бокс, «${names}» раскупили — мы убрали это из бокса.`,
    sending: "Оформляем…",
    orderFailed: "Не удалось оформить заказ. Проверь интернет и попробуй ещё раз или напиши нам в WhatsApp.",
    orderBusy: "Сейчас очень много заказов. Попробуй через несколько минут или напиши нам в WhatsApp.",
    shortNow: (names: string) => `Извини, «${names}» только что закончились. Поправь бокс и отправь снова.`,
    doneTitle: (n: number) => `Заказ №${n} оформлен`,
    doneText: "Подарки забронированы за тобой. Отправь сообщение в WhatsApp — подтвердим заказ и оплату.",
    openWa: "Открыть WhatsApp",
    newBox: "Собрать ещё один бокс",
  },
} satisfies Record<Lang, unknown>;

const useBT = () => BT[useLang().lang];
const MESSAGE_LIMIT = 200;
/** How far ahead a delivery date may be picked. */
const MAX_DAYS_AHEAD = 90;

type Cart = Record<string, number>;

/* ------------------------------------------------------------------ */
/* State                                                              */
/* ------------------------------------------------------------------ */

function useBuilder() {
  const { lang } = useLang();
  const t = BT[lang];
  const [step, setStep] = useState(0);
  const [recipient, setRecipient] = useState<RecipientId | null>(null);
  const [sizeId, setSizeId] = useState<SizeId | null>(null);
  const [cart, setCart] = useState<Cart>({});
  const [message, setMessage] = useState("");
  const [from, setFrom] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [method, setMethod] = useState<DeliveryMethod>("courier");
  const [district, setDistrict] = useState<District>("bostandyk");
  const [street, setStreet] = useState("");
  const [receiver, setReceiver] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [invalidSubmits, setInvalidSubmits] = useState(0);
  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [order, setOrder] = useState<{ no: number; url: string } | null>(null);
  const [cutIds, setCutIds] = useState<string[]>([]);

  // live catalog + stock
  const inv = useInventory();
  const items = useMemo(() => inv.rows.filter((r) => r.kind === "gift" && r.active).map(rowToItem), [inv.rows]);
  const stockOf = useMemo(() => Object.fromEntries(inv.rows.filter((r) => r.active).map((r) => [r.id, r.stock])), [inv.rows]);
  const nameOf = (id: string) => {
    const r = inv.rows.find((x) => x.id === id);
    return r ? (lang === "kk" ? r.name_kk : r.name_ru) : id;
  };
  /** Boxes left for a size; unknown while loading counts as available. */
  const boxLeft = (s: { boxId: string }) => (inv.status === "ready" ? (stockOf[s.boxId] ?? 0) : Infinity);

  // stock can drop while the customer is choosing: keep the cart within it
  useEffect(() => {
    if (inv.status !== "ready" || order) return;
    const { cart: next, cut } = clampCart(cart, stockOf);
    if (cut.length) {
      setCart(next);
      setCutIds(cut);
    }
  }, [stockOf, cart, inv.status, order]);

  // Metrika funnel: one goal per builder step the customer reaches
  useEffect(() => {
    const g = STEP_GOALS[step];
    if (g) goal(g);
  }, [step]);

  // after a failed submit, move focus to the first invalid field (rendered by now)
  useEffect(() => {
    if (!invalidSubmits) return;
    const el = document.querySelector<HTMLElement>("#constructor [aria-invalid='true']");
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [invalidSubmits]);

  // packaging price: the box's price on /admin when set, else the one in data.ts
  const sizes = useMemo(
    () => SIZES.map((s) => ({ ...s, packaging: boxPrice(inv.rows.find((r) => r.id === s.boxId)?.price, s.packaging) })),
    [inv.rows],
  );
  const today = todayCalendarDate();
  const size = sizes.find((s) => s.id === sizeId) ?? null;
  const lines = items.filter((i) => cart[i.id]).map((i) => ({ item: i, qty: cart[i.id] }));

  // the box as it will be packed: pieces in the order they were added
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const boxOf = (s: { boxId: string } | null): Box | null => {
    const r = s && inv.rows.find((x) => x.id === s.boxId);
    return r ? { w: Number(r.w_cm), d: Number(r.d_cm), h: Number(r.h_cm) } : null;
  };
  const piecesOf = (c: Cart): Piece[] =>
    Object.entries(c).flatMap(([id, q]) => {
      const it = itemById.get(id);
      return it ? Array.from({ length: q }, (_, n) => ({ key: `${id}#${n}`, w: it.w, d: it.d, h: it.h })) : [];
    });
  const box = boxOf(size);
  const layout = useMemo(() => (box ? packBox(box, piecesOf(cart)) : null), [box?.w, box?.d, box?.h, cart, itemById]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Whether one more of `id` still fits in the box by size and volume (unknown box: no limit). */
  const fitsIn = (c: Cart, id: string, bx: Box | null = box) => !bx || packBox(bx, piecesOf({ ...c, [id]: (c[id] ?? 0) + 1 })) !== null;
  const fits = useMemo(() => Object.fromEntries(items.map((i) => [i.id, fitsIn(cart, i.id)])), [items, cart, box?.w, box?.d, box?.h]); // eslint-disable-line react-hooks/exhaustive-deps
  const promoEligible = isPromoEligible(today, deliveryDate || null);
  const pricing = calculatePricing(
    lines.map((l) => ({ price: l.item.price, qty: l.qty })),
    size?.packaging ?? 0,
    promoEligible,
  );
  const count = pricing.itemCount;

  const draft: OrderDraft = {
    recipientTitle: RECIPIENTS.find((r) => r.id === recipient)?.title[lang] ?? null,
    size: size && { title: size.title[lang], min: size.min, max: size.max },
    lines: lines.map((l) => ({ name: l.item.name[lang], price: l.item.price, qty: l.qty })),
    customerName,
    customerPhone,
    deliveryDate,
    method,
    district: DISTRICTS.find((d) => d.id === district)!.name[lang],
    street,
    receiverName: receiver,
    receiverPhone,
    message,
    from,
  };
  const errors = validateOrder(draft, today, lang);
  const orderValid = isOrderValid(errors);
  /** Field errors are shown only after the first submit attempt. */
  const fieldError = (f: OrderField) => (attempted ? errors[f] : undefined);

  const max = size?.max ?? 0;
  const min = size?.min ?? 0;

  const canAdd = (id: string) => canAddMore(cart, stockOf, id, max - count) && fits[id] !== false;
  /** Adds one; `from` is the picture the "hand" picks the gift up from. */
  const add = (id: string, from?: Element | null) => {
    if (!canAdd(id)) return;
    goal("gift_added", { item: id });
    queueFlight(`${id}#${cart[id] ?? 0}`, from);
    setCart((c) => (canAddMore(c, stockOf, id, max - count) && fitsIn(c, id) ? { ...c, [id]: (c[id] ?? 0) + 1 } : c));
  };
  const dec = (id: string) =>
    setCart((c) => {
      const n = (c[id] ?? 0) - 1;
      const next = { ...c };
      if (n <= 0) delete next[id];
      else next[id] = n;
      return next;
    });
  const remove = (id: string) =>
    setCart((c) => {
      const next = { ...c };
      delete next[id];
      return next;
    });

  const chooseSize = (id: SizeId) => {
    setSizeId(id);
    const s = sizes.find((x) => x.id === id)!;
    const bx = boxOf(s);
    // trim the cart if the new box is smaller: keep what fits, in the order it was added
    setCart((c) => {
      let left = s.max;
      const next: Cart = {};
      for (const [iid, q] of Object.entries(c)) {
        for (let n = 0; n < q && left > 0 && fitsIn(next, iid, bx); n++) {
          next[iid] = (next[iid] ?? 0) + 1;
          left--;
        }
      }
      return next;
    });
  };

  /**
   * Validates, reserves the stock in the database (place_order), then opens WhatsApp
   * with the numbered order. Never opens it for an invalid order or one that is out of stock.
   */
  const submit = async () => {
    setAttempted(true);
    setFallbackUrl(null);
    setSubmitError(null);
    goal("order_attempt");
    if (!orderValid) {
      goal("order_invalid", { fields: Object.keys(errors) });
      setInvalidSubmits((n) => n + 1);
      return;
    }
    if (sending || order || !size) return;
    setSending(true);
    // open the tab now, while the browser still counts it as the click; fill it in after the reply
    const win = window.open("", "_blank");
    const { data, error } = await supabase.rpc("place_order", {
      p_lines: lines.map((l) => ({ id: l.item.id, qty: l.qty })),
      p_box: size.boxId,
      p_customer: customerName.trim(),
      p_lang: lang,
      p_total: pricing.total,
    });
    setSending(false);
    const res = data as { ok: boolean; order_no?: number; short?: { id: string }[] } | null;
    if (error || !res) {
      win?.close();
      // P0429 = the database's order rate limit (place_order)
      setSubmitError(error?.code === "P0429" ? t.orderBusy : t.orderFailed);
      goal("order_failed", { reason: error?.code ?? "no_data" });
      return;
    }
    if (!res.ok || !res.order_no) {
      win?.close();
      goal("order_failed", { reason: "out_of_stock" });
      const ids = (res.short ?? []).map((x) => x.id);
      setSubmitError(ids.includes(size.boxId) ? t.boxesOut : t.shortNow(ids.map(nameOf).join("», «")));
      inv.reload();
      return;
    }
    const url = buildWhatsAppUrl(buildOrderMessage(draft, pricing, lang, res.order_no));
    setOrder({ no: res.order_no, url });
    goal("order_placed", { order_price: pricing.total, currency: "KZT", items: count, size: size.id });
    if (win) {
      win.opener = null;
      win.location.href = url;
    } else setFallbackUrl(url); // pop-up blocked → show a direct link
  };

  /** After an order: start a new box, keeping the customer's contacts. */
  const newBox = () => {
    setOrder(null);
    setCart({});
    setRecipient(null);
    setSizeId(null);
    setMessage("");
    setFrom("");
    setAttempted(false);
    setFallbackUrl(null);
    setSubmitError(null);
    setStep(0);
  };

  const valid = [
    recipient !== null,
    size !== null && boxLeft(size) > 0,
    size !== null && count >= min,
    true, // postcard text is optional
    orderValid,
  ];
  const canOpen = (i: number) => !order && valid.slice(0, i).every(Boolean);

  return {
    lang, t,
    step, setStep, recipient, setRecipient, size, chooseSize, cart, lines, count, min, max,
    add, dec, remove, message, setMessage, from, setFrom,
    customerName, setCustomerName, customerPhone, setCustomerPhone, deliveryDate, setDeliveryDate,
    method, setMethod, district, setDistrict, street, setStreet, receiver, setReceiver, receiverPhone, setReceiverPhone,
    today, promoEligible, pricing, itemsTotal: pricing.itemsTotal, packaging: pricing.packaging, discount: pricing.discount, total: pricing.total,
    errors, attempted, fieldError, submit, fallbackUrl, valid, canOpen,
    inv, sizes, items, stockOf, canAdd, boxLeft, nameOf, cutIds, clearCut: () => setCutIds([]),
    box, layout, fits, itemById,
    sending, submitError, order, newBox,
  };
}
type B = ReturnType<typeof useBuilder>;

/* ------------------------------------------------------------------ */
/* Small pieces (Figma: QtyControl, BoxSlot, SummaryItem, PriceRow)   */
/* ------------------------------------------------------------------ */

function Thumb({ id, alt, tone, size = "size-12", dot = "size-6" }: { id: string; alt: string; tone: Tone; size?: string; dot?: string }) {
  const photo = useProductPhoto(id);
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-sm ${photo.img ? "" : toneSoft[tone]} ${size}`} style={photo.img ? { backgroundColor: PHOTO_BG } : undefined}>
      <span data-fly-src className={`rounded-full ${toneSolid[tone]} ${dot} ${photo.img ? "opacity-0" : ""}`} />
      {photo.img && <ProductImg id={id} alt={alt} sizes="48px" onError={photo.onError} className="absolute inset-0 size-full object-contain" />}
    </span>
  );
}

function QtyControl({ qty, onDec, onInc, canInc, label, wide = false }: { qty: number; onDec: () => void; onInc: (e: MouseEvent<HTMLButtonElement>) => void; canInc: boolean; label: string; wide?: boolean }) {
  const t = useBT();
  return (
    <div className={`flex items-center gap-xs rounded-pill bg-primary-soft p-1 ${wide ? "w-full justify-between" : ""}`}>
      <button type="button" onClick={onDec} aria-label={`${label}: ${t.dec}`} className="flex size-8 items-center justify-center rounded-pill bg-surface text-primary hover:bg-bg">
        <Icon name="minus" className="size-4" />
      </button>
      <span className="w-7 text-center font-body text-body font-bold text-ink" aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        onClick={onInc}
        disabled={!canInc}
        aria-label={`${label}: ${t.inc}`}
        className="flex size-8 items-center justify-center rounded-pill bg-primary text-on-primary hover:brightness-95 disabled:cursor-not-allowed disabled:bg-border disabled:text-ink-muted"
      >
        <Icon name="plus" className="size-4" />
      </button>
    </div>
  );
}

/**
 * The box from above, drawn to scale: every gift lies where it will really go, so the
 * customer sees that it all fits. New gifts drop in; moved ones slide to their new place.
 */
function BoxView({ b, compact = false }: { b: B; compact?: boolean }) {
  const box = b.box;
  if (!box) return null;
  // draw landscape: the long side across
  const turn = box.d > box.w;
  const W = turn ? box.d : box.w;
  const D = turn ? box.w : box.d;
  const placed = (b.layout ?? []).map((p) => (turn ? { ...p, x: p.y, y: p.x, w: p.d, d: p.w } : p));
  const share = b.layout ? Math.round(volumeShare(box, b.layout) * 100) : 0;
  const layers = b.layout ? layerCount(b.layout) : 0;
  const names = b.lines.map((l) => `${l.item.name[b.lang]}${l.qty > 1 ? ` × ${l.qty}` : ""}`).join(", ");
  return (
    <figure className={`flex flex-col gap-xs ${compact ? "" : "sm:flex-row sm:items-end sm:gap-lg"}`}>
      <div
        role="img"
        aria-label={b.t.boxLabel(names || "—")}
        className={`relative w-full shrink-0 rounded-[10px] border-[5px] border-[#e3c79b] bg-[#f6ead4] shadow-[inset_0_2px_10px_rgba(120,80,30,.18)] ${compact ? "" : "sm:max-w-[420px]"}`}
        style={{ aspectRatio: `${W} / ${D}` }}
      >
        {/* shredded filler */}
        <div className="absolute inset-0 rounded-[5px] opacity-50 [background:repeating-linear-gradient(35deg,transparent_0_7px,#ead6b3_7px_9px),repeating-linear-gradient(-50deg,transparent_0_11px,#efdcbc_11px_12px)]" aria-hidden />
        {placed.length === 0 && !compact && (
          <p className="absolute inset-0 flex items-center justify-center p-md text-center font-body text-small font-medium text-[#8a6a3d]">{b.t.boxEmpty}</p>
        )}
        {placed.map((p) => {
          const it = b.itemById.get(p.key.split("#")[0]);
          if (!it) return null;
          const showName = !compact && p.w >= 9 && p.d >= 5;
          const under = p.layer < layers - 1; // covered by a layer above: shown faded
          return (
            <div
              key={p.key}
              data-piece={p.key}
              title={it.name[b.lang]}
              className={`box-piece absolute flex items-center justify-center overflow-hidden rounded-[6px] border-[1.5px] border-white/70 shadow-[0_3px_6px_rgba(58,35,64,.22)] transition-[left,top,width,height] duration-500 ${toneSolid[it.tone]} ${under ? "opacity-45 saturate-50" : ""} ${p.layer > 0 ? "shadow-[0_6px_12px_rgba(58,35,64,.35)]" : ""}`}
              style={{ zIndex: p.layer + 1, left: `${(p.x / W) * 100}%`, top: `${(p.y / D) * 100}%`, width: `${(p.w / W) * 100}%`, height: `${(p.d / D) * 100}%` }}
            >
              {showName && <span className="line-clamp-2 px-[3px] text-center font-body text-[11px] leading-tight font-semibold text-on-primary">{it.name[b.lang]}</span>}
            </div>
          );
        })}
      </div>
      <figcaption className={`flex flex-col gap-[2px] font-body text-small text-ink-muted ${compact ? "" : "sm:max-w-[260px]"}`}>
        <span className="font-semibold text-ink">
          {b.t.boxSize(box.w, box.d)}
          {placed.length > 0 && ` · ${layers > 1 ? `${b.t.layers(layers)} · ` : ""}${b.t.volumeTaken(share)}`}
        </span>
        {!compact && <span>{b.t.boxHint}</span>}
      </figcaption>
    </figure>
  );
}

function Progress({ b }: { b: B }) {
  const left = Math.max(b.min - b.count, 0);
  const pct = b.max ? Math.min((b.count / b.min) * 100, 100) : 0;
  return (
    <div className="flex flex-col gap-xs">
      <div className="flex justify-between gap-sm font-body text-small sm:text-body">
        <span className="font-bold text-ink">
          {b.t.picked(b.count, b.min)}
        </span>
        <span className={`font-semibold ${left ? "text-primary" : "text-mint"}`}>
          {left ? b.t.addMore(left) : b.count < b.max ? b.t.readyMore(b.max - b.count) : b.t.full}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-pill bg-bg" role="progressbar" aria-valuemin={0} aria-valuemax={b.min} aria-valuenow={b.count}>
        <div className={`h-full rounded-pill transition-all ${left ? "bg-primary" : "bg-mint"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function PriceRow({ label, value, tone = "default" }: { label: string; value: string; tone?: "default" | "discount" | "pending" }) {
  return (
    <div className="flex items-center justify-between gap-sm font-body">
      <span className="text-body text-ink-muted">{label}</span>
      <span className={tone === "discount" ? "text-body font-semibold text-mint" : tone === "pending" ? "text-right text-small font-medium text-ink-muted" : "text-body font-semibold text-ink"}>
        {value}
      </span>
    </div>
  );
}

function PromoNote({ eligible }: { eligible: boolean }) {
  const { lang } = useLang();
  return eligible ? (
    <p className="flex items-center gap-xs rounded-sm bg-mint-soft px-sm py-xs font-body text-small font-semibold text-ink" role="status">
      <Icon name="check" className="size-4 shrink-0 text-mint" />
      {PROMO_TEXT[lang].eligible}
    </p>
  ) : (
    <p className="flex items-start gap-xs font-body text-small text-ink-muted" role="status">
      <Icon name="info" className="mt-[2px] size-4 shrink-0" />
      {PROMO_TEXT[lang].notEligible}
    </p>
  );
}

function PriceBreakdown({ b }: { b: B }) {
  return (
    <div className="flex flex-col gap-sm">
      <PriceRow label={b.t.itemsRow(b.count)} value={formatTenge(b.itemsTotal)} />
      <PriceRow label={b.t.packaging} value={b.size ? formatTenge(b.packaging) : b.t.pickSize} tone={b.size ? "default" : "pending"} />
      <PriceRow label={b.t.discount} value={b.discount > 0 ? formatTenge(-b.discount) : "—"} tone={b.discount > 0 ? "discount" : "pending"} />
      <PriceRow label={b.t.delivery} value={b.t.tbd} tone="pending" />
      <hr className="border-border" />
      <div className="flex items-center justify-between">
        <span className="font-body text-body-lg font-bold text-ink">{b.t.total}</span>
        <span className="font-display text-h3 font-extrabold text-primary">{formatTenge(b.total)}</span>
      </div>
      <p className="font-body text-small text-ink-muted">
        {b.t.plusDelivery}. {DELIVERY_COST_NOTE[b.lang]}.
      </p>
      {b.size && <PromoNote eligible={b.promoEligible} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Summary «Менің боксым» — sticky on desktop, bottom sheet on mobile */
/* ------------------------------------------------------------------ */

function nextAction(b: B): { label: string; disabled: boolean; go: () => void; hint?: string } {
  const go = () => b.setStep(b.step + 1);
  const t = b.t;
  switch (b.step) {
    case 0:
      return { label: t.nextSize, disabled: !b.valid[0], go, hint: b.valid[0] ? undefined : t.needRecipient };
    case 1:
      return { label: t.nextItems, disabled: !b.valid[1], go, hint: b.valid[1] ? undefined : t.needSize };
    case 2: {
      const left = b.min - b.count;
      return left > 0
        ? { label: t.addN(left), disabled: true, go, hint: t.reachMin(b.min) }
        : { label: t.nextCard, disabled: false, go };
    }
    case 3:
      return { label: t.review, disabled: false, go };
    default:
      if (b.order) return { label: t.openWa, disabled: false, go: () => window.open(b.order!.url, "_blank", "noopener") };
      return {
        label: b.sending ? t.sending : t.orderWa,
        disabled: b.sending,
        go: () => void b.submit(),
        hint: b.attempted && !b.valid[4] ? t.fillMarked : t.sentTo(WHATSAPP_PHONE_DISPLAY),
      };
  }
}

function Summary({ b, onClose }: { b: B; onClose?: () => void }) {
  const action = nextAction(b);
  const free = b.max - b.count;
  return (
    <div className="flex flex-col gap-md">
      <div className="flex items-center justify-between gap-sm">
        <div className="flex items-center gap-xs">
          <h3 className="font-display text-h3 whitespace-nowrap text-ink">{b.t.myBox}</h3>
          {b.size && (
            <span className="rounded-pill bg-primary-soft px-sm py-1 font-body text-small font-bold whitespace-nowrap text-primary">
              {b.count} / {b.min}
            </span>
          )}
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label={b.t.close} className="flex size-8 items-center justify-center rounded-pill bg-bg text-ink">
            <Icon name="x" className="size-[18px]" />
          </button>
        )}
      </div>
      <p className="-mt-xs font-body text-small text-ink-muted">
        {[RECIPIENTS.find((r) => r.id === b.recipient)?.title[b.lang], b.size && b.t.boxOf(b.size.title[b.lang])].filter(Boolean).join(" · ") || b.t.nothingYet}
      </p>
      {b.box && (
        <div className="mx-auto w-full max-w-[240px]">
          <BoxView b={b} compact />
        </div>
      )}

      {b.lines.length > 0 && (
        <ul className="flex flex-col gap-sm">
          {b.lines.map(({ item, qty }) => (
            <li key={item.id} data-fly-from className="flex items-center gap-sm">
              <Thumb id={item.id} alt={item.name[b.lang]} tone={item.tone} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-body text-small font-semibold text-ink">{item.name[b.lang]}</span>
                <span className="font-body text-small font-bold text-ink">{formatTenge(item.price * qty)}</span>
              </div>
              <QtyControl qty={qty} label={item.name[b.lang]} onDec={() => b.dec(item.id)} onInc={(e) => b.add(item.id, flySource(e))} canInc={!b.order && b.canAdd(item.id)} />
              <button type="button" onClick={() => b.remove(item.id)} aria-label={`${item.name[b.lang]}: ${b.t.remove}`} className="flex size-8 items-center justify-center rounded-pill text-ink-muted hover:bg-bg hover:text-primary">
                <Icon name="trash" className="size-[18px]" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {b.size && free > 0 && (
        <button
          type="button"
          onClick={() => {
            b.setStep(2);
            onClose?.();
          }}
          className="flex items-center gap-xs rounded-sm border-[1.2px] border-dashed border-ink-muted px-md py-sm font-body text-small font-medium text-ink-muted hover:text-primary"
        >
          <Icon name="plus" className="size-4" />
          {b.count < b.min ? b.t.needMore(b.min - b.count) : b.t.freeSlots(free)}
        </button>
      )}

      <hr className="border-border" />
      <PriceBreakdown b={b} />

      <Button
        className="w-full"
        disabled={action.disabled}
        onClick={() => {
          action.go();
          onClose?.();
        }}
      >
        {action.label}
      </Button>
      {action.hint && (
        <p className="flex items-center gap-xs font-body text-small text-ink-muted">
          <Icon name="info" className="size-4 shrink-0" />
          {action.hint}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stepper                                                            */
/* ------------------------------------------------------------------ */

function Stepper({ b }: { b: B }) {
  return (
    <nav aria-label={b.t.stepsLabel} className="w-full">
      {/* desktop */}
      <ol className="hidden items-center gap-xs lg:flex">
        {b.t.steps.map((s, i) => {
          const done = i < b.step && b.valid[i];
          const current = i === b.step;
          return (
            <li key={s} className="flex items-center gap-xs">
              {i > 0 && <span className={`h-0.5 w-6 rounded-full lg:w-8 ${i <= b.step ? "bg-mint" : "bg-border"}`} />}
              <button
                type="button"
                disabled={!b.canOpen(i)}
                onClick={() => b.setStep(i)}
                aria-current={current ? "step" : undefined}
                className={`flex items-center gap-xs rounded-pill py-xs pr-md pl-xs font-body text-body transition disabled:cursor-not-allowed ${
                  current ? "bg-ink font-semibold text-on-primary" : done ? "font-semibold text-ink hover:bg-bg" : "font-medium text-ink-muted"
                }`}
              >
                <span
                  className={`flex size-7 items-center justify-center rounded-pill text-small font-bold ${
                    current ? "bg-primary text-on-primary" : done ? "bg-mint text-on-primary" : "border-[1.5px] border-border bg-surface text-ink-muted"
                  }`}
                >
                  {done ? <Icon name="check" className="size-4" /> : i + 1}
                </span>
                {s}
              </button>
            </li>
          );
        })}
      </ol>
      {/* mobile */}
      <div className="flex flex-col gap-xs lg:hidden">
        <p className="font-body text-small font-semibold text-primary">
          {b.t.stepOf(b.step + 1, b.t.steps.length)} · {b.t.steps[b.step]}
        </p>
        <div className="flex gap-1">
          {b.t.steps.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-label={s}
              disabled={!b.canOpen(i)}
              onClick={() => b.setStep(i)}
              className={`h-1 flex-1 rounded-full ${i < b.step ? "bg-mint" : i === b.step ? "bg-primary" : "bg-border"}`}
            />
          ))}
        </div>
      </div>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Step panels                                                        */
/* ------------------------------------------------------------------ */

function Panel({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-[22px] font-extrabold text-ink md:text-h3">{title}</h3>
        {sub && <p className="font-body text-body text-ink-muted">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function ChoiceCard({ selected, onClick, children, tone, disabled = false }: { selected: boolean; onClick: () => void; children: ReactNode; tone: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`flex flex-col items-start gap-xs rounded-lg p-lg text-left transition disabled:cursor-not-allowed disabled:opacity-55 ${tone} ${
        selected ? "outline-2 -outline-offset-2 outline-primary" : "outline-1 -outline-offset-1 outline-transparent hover:outline-border"
      }`}
    >
      {children}
    </button>
  );
}

function StepRecipient({ b }: { b: B }) {
  return (
    <Panel title={b.t.recipientTitle} sub={b.t.recipientSub}>
      <div className="grid grid-cols-2 gap-md lg:grid-cols-3">
        {RECIPIENTS.map((r) => (
          <ChoiceCard key={r.id} selected={b.recipient === r.id} tone={toneSoft[r.tone]} onClick={() => b.setRecipient(r.id)}>
            <span className="flex w-full items-center justify-between">
              <span className={`size-3 rounded-full ${toneSolid[r.tone]}`} />
              {b.recipient === r.id && <Icon name="check" className="size-5 text-primary" />}
            </span>
            <span className="font-display text-body-lg text-ink">{r.title[b.lang]}</span>
            <span className="font-body text-small text-ink-muted">{r.hint[b.lang]}</span>
          </ChoiceCard>
        ))}
      </div>
    </Panel>
  );
}

function StepSize({ b }: { b: B }) {
  return (
    <Panel title={b.t.sizeTitle} sub={b.t.sizeSub}>
      <div className="grid grid-cols-1 gap-md sm:grid-cols-3">
        {b.sizes.map((s) => (
          <ChoiceCard key={s.id} selected={b.size?.id === s.id} tone="bg-surface" disabled={b.boxLeft(s) <= 0} onClick={() => b.chooseSize(s.id)}>
            <span className="flex w-full items-center justify-between">
              <span className="font-display text-h3 text-ink">{s.title[b.lang]}</span>
              {s.id === "standard" && <span className="rounded-pill bg-sun px-xs py-1 font-body text-[12px] font-bold text-ink">{b.t.hit}</span>}
            </span>
            <span className="font-body text-body font-semibold text-ink">{b.t.range(s.min, s.max)}</span>
            <span className="font-body text-small text-ink-muted">
              {b.t.wrap} {formatTenge(s.packaging)} · {s.packagingNote[b.lang].toLowerCase()}
            </span>
            {b.boxLeft(s) <= 0 && <span className="font-body text-small font-semibold text-primary">{b.t.boxesOut}</span>}
          </ChoiceCard>
        ))}
      </div>
    </Panel>
  );
}

function ProductCard({ item, b }: { item: Item; b: B }) {
  const qty = b.cart[item.id] ?? 0;
  const full = b.count >= b.max;
  const soldOut = item.stock <= 0;
  const noRoom = !full && !soldOut && b.fits[item.id] === false;
  const photo = useProductPhoto(item.id);
  return (
    <article
      data-fly-from
      className={`flex flex-col gap-sm rounded-md bg-surface px-sm pt-sm pb-sm transition ${
        qty ? "outline-2 -outline-offset-2 outline-primary" : "outline-1 -outline-offset-1 outline-border"
      } ${soldOut && !qty ? "opacity-60" : ""}`}
    >
      <div
        className={`relative flex h-[120px] items-center justify-center overflow-hidden rounded-sm sm:h-[132px] ${photo.img ? "" : toneSoft[item.tone]}`}
        style={photo.img ? { backgroundColor: PHOTO_BG } : undefined}
      >
        <span data-fly-src className={`size-14 rounded-full sm:size-16 ${toneSolid[item.tone]} ${photo.img ? "opacity-0" : ""}`} />
        {photo.img && (
          <ProductImg id={item.id} alt={item.name[b.lang]} sizes="(min-width: 640px) 200px, 45vw" onError={photo.onError} className="absolute inset-0 size-full object-contain" />
        )}
        {qty > 0 && (
          <span className="absolute top-xs left-xs flex items-center gap-1 rounded-pill bg-primary px-xs py-1 font-body text-[12px] font-bold text-on-primary">
            <Icon name="check" className="size-3" /> {b.t.inBox}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-[2px] px-1">
        <h4 className="font-body text-body font-semibold text-ink">{item.name[b.lang]}</h4>
        <p className="font-body text-body-lg font-bold text-ink">{formatTenge(item.price)}</p>
        <p className={`font-body text-small font-semibold ${soldOut ? "text-ink-muted" : item.stock <= 2 ? "text-primary" : "text-mint"}`} aria-live="polite">
          {soldOut ? b.t.soldOut : b.t.left(item.stock)}
        </p>
        <p className="font-body text-small text-ink-muted">{b.t.approx(item.w, item.d)}</p>
      </div>
      {qty > 0 ? (
        <QtyControl wide qty={qty} label={item.name[b.lang]} onDec={() => b.dec(item.id)} onInc={(e) => b.add(item.id, flySource(e))} canInc={b.canAdd(item.id)} />
      ) : (
        <button
          type="button"
          onClick={(e) => b.add(item.id, flySource(e))}
          disabled={full || soldOut || noRoom}
          className="flex items-center justify-center gap-xs rounded-pill border-[1.5px] border-primary py-xs font-body text-body font-semibold text-primary hover:bg-primary-soft disabled:cursor-not-allowed disabled:border-border disabled:text-ink-muted disabled:hover:bg-transparent"
        >
          <Icon name="plus" className="size-4" />
          {soldOut ? b.t.soldOut : full ? b.t.boxFull : noRoom ? b.t.noRoom : b.t.add}
        </button>
      )}
    </article>
  );
}

function StepItems({ b }: { b: B }) {
  const [filter, setFilter] = useState<Filter>("all");
  const visible = filter === "all" ? b.items : b.items.filter((i) => i.tags.includes(filter));
  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-col gap-md rounded-lg border border-border bg-surface p-md md:p-lg">
        <div className="flex items-center gap-md">
          <span className="hidden size-12 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary sm:flex">
            <Icon name="gift" className="size-[22px]" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <h3 className="font-display text-body-lg text-ink md:text-h3">{b.t.itemsTitle(b.size!.title[b.lang], b.size!.min, b.size!.max)}</h3>
            <p className="hidden font-body text-body text-ink-muted sm:block">{b.t.itemsSub(b.size!.min)}</p>
          </div>
          <button type="button" onClick={() => b.setStep(1)} className="flex shrink-0 items-center gap-xs rounded-pill border border-border px-md py-xs font-body text-small font-semibold text-ink hover:border-ink">
            <Icon name="pencil" className="size-4" />
            <span className="sm:hidden">{b.t.changeShort}</span>
            <span className="hidden sm:inline">{b.t.changeLong}</span>
          </button>
        </div>
        <Progress b={b} />
        <BoxView b={b} />
      </div>

      <div className="flex items-center justify-between gap-sm">
        <div className="-mx-md flex gap-xs overflow-x-auto px-md md:mx-0 md:flex-wrap md:px-0">
          {FILTERS.map(({ id: f, label }) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`shrink-0 rounded-pill border px-md py-xs font-body text-small font-medium ${
                filter === f ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface text-ink hover:border-ink-muted"
              }`}
            >
              {label[b.lang]}
            </button>
          ))}
        </div>
        <span className="hidden shrink-0 font-body text-small text-ink-muted md:inline">{b.t.count(visible.length)}</span>
      </div>

      {b.cutIds.length > 0 && (
        <p role="status" className="flex items-start justify-between gap-sm rounded-md bg-sun-soft px-md py-sm font-body text-small font-semibold text-ink">
          {b.t.stockCut(b.cutIds.map(b.nameOf).join("», «"))}
          <button type="button" onClick={b.clearCut} aria-label={b.t.close} className="shrink-0 text-ink-muted hover:text-ink">
            <Icon name="x" className="size-4" />
          </button>
        </p>
      )}
      {b.inv.status === "loading" && <p className="font-body text-body text-ink-muted">{b.t.loading}</p>}
      {b.inv.status === "error" && (
        <p role="alert" className="flex flex-wrap items-center gap-sm font-body text-body text-ink">
          {b.t.loadError}
          <button type="button" onClick={b.inv.reload} className="font-semibold text-primary underline">
            {b.t.retry}
          </button>
        </p>
      )}
      <div className="grid grid-cols-2 gap-sm md:gap-md xl:grid-cols-4">
        {visible.map((i) => (
          <ProductCard key={i.id} item={i} b={b} />
        ))}
      </div>
      <p className="font-body text-small text-ink-muted">{b.t.outOfStock}</p>
    </div>
  );
}

const inputCls = "w-full rounded-sm border border-border bg-surface px-md py-sm font-body text-body text-ink outline-none placeholder:text-ink-muted focus:border-primary";

function StepPostcard({ b }: { b: B }) {
  return (
    <Panel title={b.t.cardTitle} sub={b.t.cardSub}>
      <div className="flex flex-col gap-md rounded-lg bg-sun-soft p-lg">
        <label className="flex flex-col gap-xs">
          <span className="font-body text-small font-semibold text-ink-muted">{b.t.wish}</span>
          <textarea
            value={b.message}
            maxLength={MESSAGE_LIMIT}
            onChange={(e) => b.setMessage(e.target.value)}
            rows={4}
            placeholder={b.t.wishPh}
            className={`${inputCls} resize-none leading-[1.5]`}
          />
          <span className="self-end font-body text-small text-ink-muted">
            {b.message.length} / {MESSAGE_LIMIT}
          </span>
        </label>
        <label className="flex flex-col gap-xs">
          <span className="font-body text-small font-semibold text-ink-muted">{b.t.from}</span>
          <input value={b.from} onChange={(e) => b.setFrom(e.target.value)} placeholder={b.t.fromPh} className={inputCls} />
        </label>
      </div>
    </Panel>
  );
}

function ReviewCard({ title, onEdit, children }: { title: string; onEdit?: () => void; children: ReactNode }) {
  const t = useBT();
  return (
    <section className="flex flex-col gap-md rounded-lg border border-border bg-surface p-md md:p-lg">
      <div className="flex items-center justify-between gap-sm">
        <h3 className="font-display text-body-lg text-ink md:text-h3">{title}</h3>
        {onEdit && (
          <button type="button" onClick={onEdit} className="flex items-center gap-xs rounded-pill border border-border px-md py-xs font-body text-small font-semibold text-ink hover:border-ink">
            <Icon name="pencil" className="size-4" />
            {t.edit}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function StepReview({ b }: { b: B }) {
  const rec = RECIPIENTS.find((r) => r.id === b.recipient)!;
  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-[26px] text-ink md:text-h2">{b.t.checkTitle}</h3>
        <p className="font-body text-body-lg text-ink-muted">{b.t.checkSub}</p>
      </div>

      <ReviewCard title={`${b.t.boxOf(b.size!.title[b.lang])} · ${rec.title[b.lang]}`} onEdit={() => b.setStep(1)}>
        <div className="flex items-center gap-lg">
          <div className="w-[150px] shrink-0 sm:w-[200px]">
            <BoxView b={b} compact />
          </div>
          <div className="flex flex-col gap-sm">
            <p className="font-body text-body font-semibold text-mint">
              {b.count} / {b.max} · {b.count >= b.max ? b.t.full : b.t.ready}
            </p>
            <p className="font-body text-small text-ink-muted">{b.t.boxHint}</p>
          </div>
        </div>
      </ReviewCard>

      <ReviewCard title={b.t.itemsRow(b.count)} onEdit={() => b.setStep(2)}>
        <ul className="flex flex-col gap-sm">
          {b.lines.map(({ item, qty }) => (
            <li key={item.id} className="flex items-center gap-sm">
              <Thumb id={item.id} alt={item.name[b.lang]} tone={item.tone} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-body text-small font-semibold text-ink">{item.name[b.lang]}</span>
                <span className="font-body text-small text-ink-muted">
                  {formatTenge(item.price)} × {qty}
                </span>
              </div>
              <span className="font-body text-body font-bold text-ink">{formatTenge(item.price * qty)}</span>
            </li>
          ))}
        </ul>
      </ReviewCard>

      <div className="grid grid-cols-1 gap-md md:grid-cols-2">
        <ReviewCard title={b.t.card} onEdit={() => b.setStep(3)}>
          {b.message ? (
            <blockquote className="flex flex-col gap-xs rounded-md bg-sun-soft p-md font-body text-body leading-[1.5] text-ink">
              «{b.message}»{b.from && <cite className="font-body text-small font-semibold text-ink-muted not-italic">— {b.from}</cite>}
            </blockquote>
          ) : (
            <p className="font-body text-body text-ink-muted">{b.t.noCard}</p>
          )}
        </ReviewCard>
        <ReviewCard title={b.t.wrapTitle}>
          <div className="flex items-center gap-md">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-violet-soft text-violet">
              <Icon name="gift" className="size-[22px]" />
            </span>
            <p className="flex-1 font-body text-small text-ink-muted">{b.size!.packagingNote[b.lang]}</p>
            <span className="font-body text-body font-bold text-ink">{formatTenge(b.packaging)}</span>
          </div>
        </ReviewCard>
      </div>

      <ReviewCard title={b.t.contacts}>
        <div className="grid grid-cols-1 gap-sm md:grid-cols-2">
          <Field id="name" label={b.t.name} required error={b.fieldError("customerName")}>
            {(p) => <input {...p} value={b.customerName} onChange={(e) => b.setCustomerName(e.target.value)} autoComplete="name" placeholder="Айдана" />}
          </Field>
          <Field id="phone" label={b.t.phone} required error={b.fieldError("customerPhone")}>
            {(p) => (
              <input {...p} value={b.customerPhone} onChange={(e) => b.setCustomerPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="+7 7__ ___ __ __" />
            )}
          </Field>
        </div>
      </ReviewCard>

      <ReviewCard title={b.t.delivery}>
        <div className="flex flex-col gap-xs">
          <Field id="date" label={b.t.deliveryDate} required error={b.fieldError("deliveryDate")}>
            {(p) => (
              <input
                {...p}
                type="date"
                value={b.deliveryDate}
                min={b.today}
                max={addDays(b.today, MAX_DAYS_AHEAD)}
                onChange={(e) => b.setDeliveryDate(e.target.value)}
                className={`${p.className} md:max-w-[280px]`}
              />
            )}
          </Field>
          <PromoNote eligible={b.promoEligible} />
          <p className="font-body text-small text-ink-muted">{DELIVERY_DATE_NOTE[b.lang]}.</p>
        </div>

        <fieldset className="grid grid-cols-1 gap-sm md:grid-cols-2">
          <legend className="mb-xs font-body text-small font-semibold text-ink-muted">{b.t.method}</legend>
          {(["courier", "pickup"] as const).map((m) => {
            const sel = b.method === m;
            return (
              <label key={m} className={`flex cursor-pointer items-center gap-sm rounded-md p-md ${sel ? "bg-primary-soft outline-2 -outline-offset-2 outline-primary" : "bg-surface outline-1 -outline-offset-1 outline-border"}`}>
                <input type="radio" name="delivery" checked={sel} onChange={() => b.setMethod(m)} className="size-5 accent-primary" />
                <Icon name={m === "courier" ? "truck" : "pin"} className={`size-5 shrink-0 ${sel ? "text-primary" : "text-ink"}`} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-body text-body font-semibold text-ink">{m === "courier" ? b.t.courier : b.t.pickup}</span>
                  <span className="font-body text-small text-ink-muted">
                    {m === "courier" ? b.t.courierNote : b.t.pickupNote}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>

        {b.method === "courier" && (
          <div className="grid grid-cols-1 gap-sm md:grid-cols-2">
            <Field id="district" label={b.t.district}>
              {(p) => (
                <select {...p} value={b.district} onChange={(e) => b.setDistrict(e.target.value as District)}>
                  {DISTRICTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name[b.lang]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field id="street" label={b.t.street} required error={b.fieldError("street")}>
              {(p) => <input {...p} value={b.street} onChange={(e) => b.setStreet(e.target.value)} autoComplete="street-address" placeholder={b.t.streetPh} />}
            </Field>
            <Field id="receiver" label={b.t.receiver}>
              {(p) => <input {...p} value={b.receiver} onChange={(e) => b.setReceiver(e.target.value)} placeholder="Ерлан" />}
            </Field>
            <Field id="receiver-phone" label={b.t.receiverPhone} error={b.fieldError("receiverPhone")}>
              {(p) => (
                <input {...p} value={b.receiverPhone} onChange={(e) => b.setReceiverPhone(e.target.value)} type="tel" inputMode="tel" placeholder="+7 7__ ___ __ __" />
              )}
            </Field>
          </div>
        )}
        <p className="flex items-center gap-xs font-body text-small text-ink-muted">
          <Icon name="info" className="size-4 shrink-0" />
          {DELIVERY_COST_NOTE[b.lang]}
        </p>
      </ReviewCard>

      {b.fieldError("box") && (
        <p role="alert" className="rounded-md border border-primary bg-primary-soft px-md py-sm font-body text-small font-semibold text-ink">
          {b.fieldError("box")}
        </p>
      )}

      {b.submitError && (
        <p role="alert" className="rounded-md border border-primary bg-primary-soft px-md py-sm font-body text-small font-semibold text-ink">
          {b.submitError}
        </p>
      )}

      {b.fallbackUrl && (
        <div role="alert" className="flex flex-col gap-xs rounded-md border border-primary bg-primary-soft px-md py-sm font-body text-small text-ink">
          <span className="font-semibold">{b.t.blocked}</span>
          <a href={b.fallbackUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
            {b.t.sendWa}
          </a>
        </div>
      )}
    </div>
  );
}

function StepDone({ b }: { b: B }) {
  return (
    <div className="flex flex-col items-start gap-md rounded-lg bg-mint-soft p-lg md:p-xl" role="status">
      <span className="flex size-14 items-center justify-center rounded-full bg-mint text-on-primary">
        <Icon name="check" className="size-7" />
      </span>
      <h3 className="font-display text-[28px] leading-[1.1] text-ink md:text-h2">{b.t.doneTitle(b.order!.no)}</h3>
      <p className="max-w-[560px] font-body text-body-lg leading-[1.55] text-ink">{b.t.doneText}</p>
      <div className="flex flex-wrap gap-sm">
        <Button href={b.order!.url}>{b.t.openWa}</Button>
        <Button variant="Secondary" onClick={b.newBox}>
          {b.t.newBox}
        </Button>
      </div>
    </div>
  );
}

type FieldControlProps = { id: string; className: string; "aria-invalid": boolean; "aria-describedby"?: string; required?: boolean };

/** Labelled form control with validation message (Figma input style). */
function Field({ id: key, label, required, error, children }: { id: string; label: string; required?: boolean; error?: string; children: (p: FieldControlProps) => ReactNode }) {
  const id = `f-${key}`;
  return (
    <div className="flex flex-col gap-xs">
      <label htmlFor={id} className="font-body text-small font-semibold text-ink-muted">
        {label}
        {required && <span className="text-primary"> *</span>}
      </label>
      {children({
        id,
        required,
        "aria-invalid": !!error,
        "aria-describedby": error ? `${id}-err` : undefined,
        className: `${inputCls} ${error ? "border-primary bg-primary-soft/40" : ""}`,
      })}
      {error && (
        <span id={`${id}-err`} className="font-body text-small font-semibold text-primary">
          {error}
        </span>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main                                                               */
/* ------------------------------------------------------------------ */

export default function BoxBuilder() {
  const b = useBuilder();
  const [sheet, setSheet] = useState(false);
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // mobile bottom bar only while the builder is on screen
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // keep the stepper in view when the step changes
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [b.step]);

  useEffect(() => {
    document.body.style.overflow = sheet ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [sheet]);

  // the box has rendered the newly added gifts: carry them in
  useLayoutEffect(runFlights, [b.cart]);

  const action = nextAction(b);
  const panel = useMemo(() => [StepRecipient, StepSize, StepItems, StepPostcard, StepReview][b.step], [b.step]);
  const Panel_ = b.order ? StepDone : panel;

  return (
    <section ref={ref} id="constructor" className="flex w-full scroll-mt-24 flex-col gap-lg px-md py-2xl lg:px-page-x lg:py-3xl">
      <h2 className="font-display text-[34px] leading-[1.1] text-ink md:text-h2">{b.t.builderTitle}</h2>

      <div ref={topRef} className="sticky top-[77px] z-10 -mx-md scroll-mt-24 border-y border-border bg-surface px-md py-sm md:mx-0 md:rounded-pill md:border md:px-lg">
        <div className="flex items-center justify-between gap-md">
          <Stepper b={b} />
          <span className="hidden shrink-0 font-body text-small font-bold text-ink xl:inline">
            {b.t.stepOf(b.step + 1, b.t.steps.length)}
          </span>
        </div>
      </div>

      <div className="flex flex-col items-start gap-lg lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-lg pb-24 lg:pb-0">
          <Panel_ b={b} />
          <div className="flex flex-wrap items-center justify-between gap-sm">
            {b.step > 0 && !b.order ? (
              <Button variant="Secondary" onClick={() => b.setStep(b.step - 1)}>
                <Icon name="arrowLeft" className="size-4" /> {b.t.back(b.t.steps[b.step - 1])}
              </Button>
            ) : (
              <span />
            )}
            <Button className="lg:hidden" disabled={action.disabled} onClick={action.go}>
              {action.label}
            </Button>
          </div>
        </div>

        <aside
          aria-label={b.t.myBox}
          className="sticky top-[150px] hidden max-h-[calc(100vh-170px)] w-[400px] shrink-0 overflow-y-auto rounded-lg border border-border bg-surface p-lg shadow-[0_16px_40px_rgba(31,18,53,0.08)] lg:block"
        >
          <Summary b={b} />
        </aside>
      </div>

      {/* Mobile sticky bottom bar */}
      {inView && !sheet && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-sm bg-surface px-md pt-sm pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(31,18,53,0.12)] lg:hidden">
          <button type="button" onClick={() => setSheet(true)} className="flex min-w-0 flex-1 flex-col text-left">
            <span className="font-body text-small font-semibold text-ink-muted">
              {b.size ? b.t.barCount(b.count, b.min) : b.t.empty}
            </span>
            <span className="flex items-baseline gap-1">
              <span className="font-display text-[20px] whitespace-nowrap text-ink">{formatTenge(b.total)}</span>
              <span className="font-body text-small text-ink-muted">{b.t.plusDelivery}</span>
            </span>
          </button>
          <span data-flight-fallback className="inline-flex rounded-pill">
            <Button onClick={() => setSheet(true)}>
              <Icon name="chevronUp" className="size-[18px]" /> {b.t.myBoxShort}
            </Button>
          </span>
        </div>
      )}

      {/* Mobile bottom sheet */}
      {sheet && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={b.t.myBox}>
          <button type="button" aria-label={b.t.close} onClick={() => setSheet(false)} className="absolute inset-0 bg-ink/50" />
          <div className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[24px] bg-surface px-md pt-sm pb-xl shadow-[0_-8px_24px_rgba(31,18,53,0.12)]">
            <div className="mx-auto mb-sm h-1 w-10 rounded-full bg-border" />
            <Summary b={b} onClose={() => setSheet(false)} />
          </div>
        </div>
      )}
    </section>
  );
}
