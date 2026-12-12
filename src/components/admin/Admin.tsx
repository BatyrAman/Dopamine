/**
 * /admin — the owner's stock page: sign in, see live stock, record a purchase,
 * correct counts, edit prices, hide items, cancel orders (returns their items to stock).
 * Access is enforced by the database (RLS + admins table), not by this page.
 */
import { useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";
import { useInventory } from "../../lib/useInventory";
import type { InventoryRow, Tone } from "../../lib/stock";
import { FILTERS, SIZES } from "../builder/data";
import { parsePrice, parseStock } from "../../lib/adminEdit";
import { formatTenge } from "../../lib/pricing";

type Order = {
  id: number;
  created_at: string;
  status: "new" | "cancelled";
  lines: { id: string; qty: number }[];
  box_id: string | null;
  customer_name: string | null;
  total: number | null;
  /** items + box by database prices (set by place_order) */
  server_total: number | null;
  /** false: the total sent by the customer's browser does not match the database prices */
  total_ok: boolean | null;
};

const TONES: Tone[] = ["primary", "violet", "mint", "sun", "sky"];
const toneBg: Record<Tone, string> = { primary: "bg-primary-soft", violet: "bg-violet-soft", mint: "bg-mint-soft", sun: "bg-sun-soft", sky: "bg-sky-soft" };

export default function Admin() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [changingPw, setChangingPw] = useState(false);

  useEffect(() => {
    document.title = "Склад — Дофамин";
    // keep the owner's page out of search engines (vercel.json also sends X-Robots-Tag)
    const robots = Object.assign(document.createElement("meta"), { name: "robots", content: "noindex, nofollow" });
    document.head.append(robots);
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => {
      data.subscription.unsubscribe();
      robots.remove();
    };
  }, []);

  useEffect(() => {
    if (!session) return setIsAdmin(null);
    supabase
      .from("admins")
      .select("user_id")
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => setIsAdmin(!!data));
  }, [session]);

  return (
    <main className="min-h-dvh bg-bg px-md py-lg font-body text-ink md:px-xl">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-lg">
        <header className="flex flex-wrap items-center justify-between gap-sm">
          <h1 className="font-display text-[32px] leading-none">Склад</h1>
          {session && (
            <div className="flex items-center gap-sm text-small text-ink-muted">
              {session.user.email}
              {isAdmin && (
                <button type="button" onClick={() => setChangingPw((v) => !v)} aria-expanded={changingPw} className="font-semibold text-ink underline">
                  Сменить пароль
                </button>
              )}
              <button type="button" onClick={() => supabase.auth.signOut()} className="font-semibold text-primary underline">
                Выйти
              </button>
            </div>
          )}
        </header>
        {session === undefined ? null : !session ? (
          <Login />
        ) : isAdmin === null ? (
          <p className="text-ink-muted">Проверяем доступ…</p>
        ) : !isAdmin ? (
          <p className="rounded-md bg-surface p-lg">
            У этого аккаунта нет доступа к складу. Код аккаунта для подключения: <code className="select-all font-semibold">{session.user.id}</code>
          </p>
        ) : (
          <>
            {changingPw && <ChangePassword done={() => setChangingPw(false)} />}
            <Dashboard />
          </>
        )}
      </div>
    </main>
  );
}

/** Shortest password the owner may set. */
const MIN_PASSWORD = 10;

/**
 * Sign-in: e-mail + password (no letter needed), or a sign-in link sent to the e-mail
 * (Supabase's free mail sends only ~2 letters an hour). shouldCreateUser: false — an address
 * that is not already a user gets nothing, so strangers cannot register through this form.
 */
function Login() {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const switchTo = (m: "password" | "link") => (setMode(m), setError(""), setSentTo(""), setCode(""));

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (!error) return;
    if (/rate|too many/i.test(error.message)) return setError("Слишком много попыток. Подождите несколько минут.");
    setError("Неверная почта или пароль. Забыли пароль? Войдите ссылкой на почту и задайте новый.");
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const addr = email.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithOtp({
      email: addr,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + window.location.pathname },
    });
    setBusy(false);
    if (!error) return setSentTo(addr);
    // same answer for an unknown address, so the form does not reveal who is an admin
    if (/signups not allowed|not found|otp_disabled/i.test(error.message)) return setSentTo(addr);
    // Supabase's built-in mail sends only a few letters per hour for the whole project
    if (/email rate limit/i.test(error.message))
      return setError("Лимит писем Supabase исчерпан (бесплатная почта Supabase — около 2 писем в час). Попробуйте через час или войдите по паролю.");
    setError(/rate|too many|security purposes/i.test(error.message) ? "Слишком часто. Подождите минуту и попробуйте снова." : `Не получилось отправить письмо: ${error.message}`);
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.verifyOtp({ email: sentTo, token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError("Код не подошёл или устарел. Запросите новое письмо.");
  };

  const errorLine = error && <p role="alert" className="text-small font-semibold text-primary">{error}</p>;
  const emailField = (
    <Label text="Почта">
      <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
    </Label>
  );
  const card = "flex max-w-[420px] flex-col gap-md rounded-lg bg-surface p-lg";
  const linkBtn = "text-small font-semibold text-ink-muted underline";

  if (mode === "password")
    return (
      <form onSubmit={signIn} className={card}>
        {emailField}
        <Label text="Пароль">
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </Label>
        {errorLine}
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy ? "Входим…" : "Войти"}
        </button>
        <button type="button" onClick={() => switchTo("link")} className={linkBtn}>
          Забыли пароль? Войти ссылкой на почту
        </button>
      </form>
    );
  if (sentTo)
    return (
      <form onSubmit={verify} className={card}>
        <p>
          Если <b>{sentTo}</b> — адрес владельца, на него пришло письмо. Откройте ссылку из письма <b>в этом же браузере</b> — и вы внутри. Потом можно задать новый пароль кнопкой «Сменить пароль».
        </p>
        <Label text="Если в письме есть код — введите его">
          <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))} className={inputCls} />
        </Label>
        {errorLine}
        <button type="submit" disabled={busy || code.length < 6} className={btnPrimary}>
          {busy ? "Проверяем…" : "Войти по коду"}
        </button>
        <button type="button" onClick={() => switchTo("password")} className={linkBtn}>
          Войти по паролю
        </button>
      </form>
    );
  return (
    <form onSubmit={send} className={card}>
      <p className="text-small text-ink-muted">Пришлём ссылку для входа на почту владельца. Бесплатная почта Supabase отправляет около 2 писем в час.</p>
      {emailField}
      {errorLine}
      <button type="submit" disabled={busy} className={btnPrimary}>
        {busy ? "Отправляем…" : "Прислать ссылку для входа"}
      </button>
      <button type="button" onClick={() => switchTo("password")} className={linkBtn}>
        Войти по паролю
      </button>
    </form>
  );
}

/** Set a new password while signed in (e.g. after signing in by an e-mailed link). */
function ChangePassword({ done }: { done: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < MIN_PASSWORD) return setMsg({ ok: false, text: `Пароль — не короче ${MIN_PASSWORD} символов.` });
    if (pw !== pw2) return setMsg({ ok: false, text: "Пароли не совпадают." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: /reauthentication|recent/i.test(error.message) ? "Supabase просит войти заново: выйдите, войдите ссылкой на почту и повторите." : `Не сохранилось: ${error.message}` });
    setPw("");
    setPw2("");
    setMsg({ ok: true, text: "Пароль сохранён. Теперь можно входить по почте и паролю." });
  };
  return (
    <form onSubmit={submit} className="flex max-w-[420px] flex-col gap-md rounded-lg bg-surface p-lg">
      <h2 className="font-display text-[24px] leading-tight">Новый пароль</h2>
      <Label text={`Пароль (не короче ${MIN_PASSWORD} символов)`}>
        <input type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} />
      </Label>
      <Label text="Ещё раз">
        <input type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} className={inputCls} />
      </Label>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-small font-semibold ${msg.ok ? "text-ink" : "text-primary"}`}>
          {msg.text}
        </p>
      )}
      <div className="flex items-center gap-md">
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy ? "Сохраняем…" : "Сохранить пароль"}
        </button>
        <button type="button" onClick={done} className="text-small font-semibold text-ink-muted underline">
          Закрыть
        </button>
      </div>
    </form>
  );
}

function Dashboard() {
  const inv = useInventory();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(""), 2500);
    return () => clearTimeout(t);
  }, [saved]);
  const run: Run = async (p, okText = "Сохранено") => {
    setError("");
    const { error } = await p;
    if (error) setError(`Не сохранилось: ${error.message}. Проверьте интернет и попробуйте ещё раз.`);
    else setSaved(okText);
    return !error;
  };
  const gifts = inv.rows.filter((r) => r.kind === "gift");
  const packaging = inv.rows.filter((r) => r.kind === "packaging");
  const nameOf = (id: string) => inv.rows.find((r) => r.id === id)?.name_ru ?? id;

  return (
    <>
      {error && (
        <p role="alert" className="rounded-md bg-primary-soft px-md py-sm text-small font-semibold">
          {error}
        </p>
      )}
      <p role="status" aria-live="polite" className={`fixed bottom-md left-1/2 z-10 -translate-x-1/2 rounded-pill bg-ink px-lg py-sm text-small font-semibold text-bg shadow-lg transition ${saved ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        ✓ {saved}
      </p>
      {inv.status === "loading" && <p className="text-ink-muted">Загружаем…</p>}
      <Section title="Подарки" note="Клиенты видят остаток каждого подарка на сайте сразу после изменения. Размер (длина × ширина × высота, см) — как предмет лежит в коробке: по нему сайт проверяет, что всё помещается.">
        <ItemTable rows={gifts} run={run} />
      </Section>
      <Section title="Упаковка" note="Клиенты её не видят. У коробок укажите внутренний размер. Коробка списывается с каждым заказом: маленькая — мини, средняя — стандарт, большая — большой бокс.">
        <ItemTable rows={packaging} run={run} />
      </Section>
      <Section title="Новая позиция">
        <NewItem run={run} />
      </Section>
      <Section title="Заказы с сайта" note="Подарки списываются, когда клиент нажимает «Заказать». Если заказ не состоялся — отмените его, и всё вернётся на склад.">
        <Orders nameOf={nameOf} run={run} />
      </Section>
    </>
  );
}

/** Sends one change to Supabase; shows "saved" or the error. Resolves true when saved. */
type Run = (p: PromiseLike<{ error: { message: string } | null }>, okText?: string) => Promise<boolean>;

/** Box ids whose price the customer pays as "packaging" (see SIZES in builder/data.ts). */
const BOX_FALLBACK: Record<string, number> = Object.fromEntries(SIZES.map((s) => [s.boxId, s.packaging]));

function ItemTable({ rows, run }: { rows: InventoryRow[]; run: Run }) {
  if (!rows.length) return <p className="text-ink-muted">Пока пусто.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg bg-surface">
      {rows.map((r) => (
        <ItemRow key={r.id} row={r} run={run} />
      ))}
    </ul>
  );
}

function ItemRow({ row, run }: { row: InventoryRow; run: Run }) {
  const [price, setPrice] = useState(String(row.price));
  const [stock, setStock] = useState(String(row.stock));
  const [priceErr, setPriceErr] = useState("");
  const [stockErr, setStockErr] = useState("");
  const [purchase, setPurchase] = useState(false);
  useEffect(() => setPrice(String(row.price)), [row.price]);
  useEffect(() => setStock(String(row.stock)), [row.stock]);
  const isBox = row.id in BOX_FALLBACK;
  const hasPrice = row.kind === "gift" || isBox;

  const savePrice = async () => {
    const p = parsePrice(price, row.kind);
    if (!p.ok) return setPriceErr(p.error);
    setPriceErr("");
    setPrice(String(p.value));
    if (p.value === row.price) return;
    if (!(await run(supabase.from("inventory_items").update({ price: p.value }).eq("id", row.id), `Цена «${row.name_ru}»: ${formatTenge(p.value)}`))) setPrice(String(row.price));
  };
  const saveStock = async () => {
    const p = parseStock(stock);
    if (!p.ok) return setStockErr(p.error);
    setStockErr("");
    setStock(String(p.value));
    if (p.value === row.stock) return;
    if (!(await run(supabase.from("inventory_items").update({ stock: p.value }).eq("id", row.id), `Остаток «${row.name_ru}»: ${p.value} шт`))) setStock(String(row.stock));
  };
  /** Enter saves, Escape puts back the saved value. */
  const keys = (revert: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") {
      revert();
      e.currentTarget.blur();
    }
  };
  const low = row.stock <= 2;
  return (
    <li className={`flex flex-col gap-sm px-md py-md ${row.active ? "" : "opacity-55"}`}>
      <div className="flex flex-wrap items-center gap-x-md gap-y-sm">
        <span className={`size-3 shrink-0 rounded-full ${toneBg[row.tone]}`} aria-hidden />
        <div className="min-w-[160px] flex-1">
          <p className="font-semibold">
            {row.name_ru}
            {!row.active && <span className="ml-xs text-small font-normal text-ink-muted">(скрыт)</span>}
          </p>
          <p className="text-small text-ink-muted">{row.name_kk}</p>
        </div>
        {hasPrice && (
          <label className="flex flex-col gap-[2px] text-small text-ink-muted">
            <span>Цена, ₸</span>
            <input
              inputMode="numeric"
              value={price}
              onChange={(e) => (setPrice(e.target.value.replace(/[^\d\s]/g, "")), setPriceErr(""))}
              onBlur={savePrice}
              onKeyDown={keys(() => (setPrice(String(row.price)), setPriceErr("")))}
              aria-label={`Цена: ${row.name_ru}`}
              aria-invalid={!!priceErr}
              className={`${inputCls} w-[100px] py-xs text-right font-semibold ${priceErr ? "border-primary" : ""}`}
            />
          </label>
        )}
        <div className="flex flex-col gap-[2px] text-small text-ink-muted">
          <span>Остаток, шт</span>
          <div className="flex items-center gap-xs">
            <button type="button" aria-label={`Убрать 1: ${row.name_ru}`} disabled={row.stock <= 0} onClick={() => run(supabase.rpc("adjust_stock", { p_item: row.id, p_delta: -1 }), `«${row.name_ru}»: ${row.stock - 1} шт`)} className={stepBtn}>
              −
            </button>
            <input
              inputMode="numeric"
              value={stock}
              onChange={(e) => (setStock(e.target.value.replace(/[^\d-]/g, "")), setStockErr(""))}
              onBlur={saveStock}
              onKeyDown={keys(() => (setStock(String(row.stock)), setStockErr("")))}
              aria-label={`Остаток, шт: ${row.name_ru}`}
              aria-invalid={!!stockErr}
              className={`${inputCls} w-[64px] py-xs text-center text-body-lg font-bold ${stockErr ? "border-primary" : ""} ${row.stock === 0 ? "text-ink-muted" : low ? "text-primary" : ""}`}
            />
            <button type="button" aria-label={`Добавить 1: ${row.name_ru}`} onClick={() => run(supabase.rpc("adjust_stock", { p_item: row.id, p_delta: 1 }), `«${row.name_ru}»: ${row.stock + 1} шт`)} className={stepBtn}>
              +
            </button>
          </div>
        </div>
        <SizeFields row={row} run={run} />
        <div className="flex items-center gap-md">
          <button type="button" onClick={() => setPurchase((v) => !v)} aria-expanded={purchase} className="text-small font-semibold text-primary underline">
            Закупка
          </button>
          <button
            type="button"
            onClick={() => run(supabase.from("inventory_items").update({ active: !row.active }).eq("id", row.id), row.active ? `«${row.name_ru}» скрыт с сайта` : `«${row.name_ru}» снова на сайте`)}
            className="text-small font-semibold text-ink-muted underline"
          >
            {row.active ? "Скрыть" : "Показать"}
          </button>
        </div>
      </div>
      {(priceErr || stockErr) && (
        <p role="alert" className="text-small font-semibold text-primary">
          {[priceErr, stockErr].filter(Boolean).join(" · ")} — исправьте или нажмите Esc, чтобы вернуть как было.
        </p>
      )}
      {isBox && row.price === 0 && (
        <p className="text-small text-ink-muted">Цена упаковки 0 — на сайте берётся цена из кода: {formatTenge(BOX_FALLBACK[row.id])}.</p>
      )}
      {purchase && <PurchaseForm row={row} run={run} done={() => setPurchase(false)} />}
    </li>
  );
}

/** Size in cm, saved when a field is left. For boxes: inner size. */
function SizeFields({ row, run }: { row: InventoryRow; run: Run }) {
  const keys = ["w_cm", "d_cm", "h_cm"] as const;
  const [v, setV] = useState(keys.map((k) => String(Number(row[k]))));
  useEffect(() => setV(keys.map((k) => String(Number(row[k])))), [row.w_cm, row.d_cm, row.h_cm]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (i: number) => {
    const n = Number(v[i].replace(",", "."));
    if (!(n > 0) || n > 999) return setV(keys.map((k) => String(Number(row[k]))));
    if (n !== Number(row[keys[i]])) run(supabase.from("inventory_items").update({ [keys[i]]: n }).eq("id", row.id));
  };
  const labels = ["длина", "ширина", "высота"];
  return (
    <span className="flex items-center gap-[2px] text-small text-ink-muted" title={row.kind === "packaging" ? "Внутренний размер коробки, см" : "Размер, как лежит в коробке, см"}>
      {keys.map((k, i) => (
        <span key={k} className="flex items-center gap-[2px]">
          {i > 0 && "×"}
          <input
            inputMode="decimal"
            value={v[i]}
            onChange={(e) => setV(v.map((x, j) => (j === i ? e.target.value.replace(/[^\d.,]/g, "") : x)))}
            onBlur={() => save(i)}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            aria-label={`${labels[i]}, см: ${row.name_ru}`}
            className={`${inputCls} w-[52px] px-xs py-xs text-center`}
          />
        </span>
      ))}
      см
    </span>
  );
}

function PurchaseForm({ row, run, done }: { row: InventoryRow; run: Run; done: () => void }) {
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const q = Number(qty);
    if (!q || q < 1) return;
    if (await run(supabase.rpc("add_purchase", { p_item: row.id, p_qty: q, p_total_cost: cost ? Number(cost) : null, p_note: null }), `Закупка: +${q} шт «${row.name_ru}»`)) done();
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-sm rounded-md bg-bg p-sm">
      <Label text="Сколько пришло, шт">
        <input inputMode="numeric" required autoFocus value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} className={`${inputCls} w-[120px]`} />
      </Label>
      <Label text="Заплатили за всё, ₸ (необязательно)">
        <input inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ""))} className={`${inputCls} w-[160px]`} />
      </Label>
      <button type="submit" className={btnPrimary}>
        Добавить на склад
      </button>
    </form>
  );
}

function NewItem({ run }: { run: Run }) {
  const empty = { name_ru: "", name_kk: "", kind: "gift" as InventoryRow["kind"], price: "", stock: "", tag: "newyear", tone: "primary" as Tone, size: "" };
  const [f, setF] = useState(empty);
  const [err, setErr] = useState("");
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const price = f.kind === "gift" ? parsePrice(f.price, "gift") : { ok: true as const, value: 0 };
    const stock = parseStock(f.stock || "0");
    const bad = [price, stock].find((x) => !x.ok);
    if (bad && !bad.ok) return setErr(bad.error);
    setErr("");
    const id = `${f.kind === "gift" ? "g" : "p"}-${Date.now().toString(36)}`;
    const ok = await run(
      supabase.from("inventory_items").insert({
        id,
        kind: f.kind,
        name_ru: f.name_ru.trim(),
        name_kk: f.name_kk.trim() || f.name_ru.trim(),
        price: price.ok ? price.value : 0,
        stock: stock.ok ? stock.value : 0,
        tone: f.tone,
        tags: f.kind === "gift" ? [f.tag] : [],
        sort: Math.floor(Date.now() / 1000),
        ...parseSize(f.size),
      }),
      `Добавлено: «${f.name_ru.trim()}»`,
    );
    if (ok) setF(empty);
  };
  return (
    <form onSubmit={submit} className="grid gap-md rounded-lg bg-surface p-lg sm:grid-cols-2 lg:grid-cols-4">
      <Label text="Название (рус)">
        <input required value={f.name_ru} onChange={set("name_ru")} className={inputCls} />
      </Label>
      <Label text="Атауы (қаз)">
        <input value={f.name_kk} onChange={set("name_kk")} placeholder="если пусто — как на русском" className={inputCls} />
      </Label>
      <Label text="Тип">
        <select value={f.kind} onChange={set("kind")} className={inputCls}>
          <option value="gift">Подарок (виден клиентам)</option>
          <option value="packaging">Упаковка</option>
        </select>
      </Label>
      {f.kind === "gift" && (
        <Label text="Раздел">
          <select value={f.tag} onChange={set("tag")} className={inputCls}>
            {FILTERS.filter((x) => x.id !== "all").map((x) => (
              <option key={x.id} value={x.id}>
                {x.label.ru}
              </option>
            ))}
          </select>
        </Label>
      )}
      {f.kind === "gift" && (
        <Label text="Цена, ₸">
          <input inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/\D/g, "") })} className={inputCls} />
        </Label>
      )}
      <Label text="Остаток, шт">
        <input inputMode="numeric" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value.replace(/\D/g, "") })} className={inputCls} />
      </Label>
      <Label text="Размер, см (Д × Ш × В)">
        <input value={f.size} onChange={set("size")} placeholder="15 × 10 × 3" className={inputCls} />
      </Label>
      <Label text="Цвет карточки">
        <select value={f.tone} onChange={set("tone")} className={inputCls}>
          {TONES.map((t) => (
            <option key={t} value={t}>
              {{ primary: "Розовый", violet: "Сиреневый", mint: "Мятный", sun: "Жёлтый", sky: "Голубой" }[t]}
            </option>
          ))}
        </select>
      </Label>
      <div className="flex flex-col justify-end gap-xs">
        {err && <p role="alert" className="text-small font-semibold text-primary">{err}</p>}
        <button type="submit" className={btnPrimary}>
          Добавить позицию
        </button>
      </div>
    </form>
  );
}

/** "15 × 10 × 3" / "15x10x3" → columns; missing parts keep the database defaults. */
function parseSize(text: string) {
  const [w, d, h] = text.split(/[^\d.,]+/).filter(Boolean).map((x) => Number(x.replace(",", ".")));
  return { ...(w > 0 && { w_cm: w }), ...(d > 0 && { d_cm: d }), ...(h > 0 && { h_cm: h }) };
}

function Orders({ nameOf, run }: { nameOf: (id: string) => string; run: Run }) {
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    const load = () =>
      supabase
        .from("orders")
        .select("*")
        .order("id", { ascending: false })
        .limit(50)
        .then(({ data }) => data && setOrders(data as Order[]));
    const ch = supabase
      .channel("admin-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, load)
      .subscribe();
    load();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);
  if (!orders.length) return <p className="text-ink-muted">Заказов пока нет.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg bg-surface">
      {orders.map((o) => (
        <li key={o.id} className={`flex flex-wrap items-start gap-x-md gap-y-xs px-md py-sm ${o.status === "cancelled" ? "opacity-55" : ""}`}>
          <div className="min-w-[120px]">
            <p className="font-semibold">№{o.id}</p>
            <p className="text-small text-ink-muted">
              {new Date(o.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
          <div className="min-w-[200px] flex-1 text-small">
            <p className="font-semibold">{o.customer_name || "—"}</p>
            <p className="text-ink-muted">
              {o.lines.map((l) => `${nameOf(l.id)} × ${l.qty}`).join(", ")}
              {o.box_id && ` · ${nameOf(o.box_id)}`}
            </p>
          </div>
          {o.total != null && (
            <div className="text-right">
              <p className="font-semibold">{formatTenge(o.total)}</p>
              {o.total_ok === false && (
                <p className="max-w-[220px] text-small font-semibold text-primary">
                  ⚠ Сумма не совпадает с ценами: по базе {formatTenge(o.server_total ?? 0)} (или −10%). Проверьте перед подтверждением.
                </p>
              )}
            </div>
          )}
          {o.status === "cancelled" ? (
            <span className="text-small font-semibold text-ink-muted">Отменён</span>
          ) : (
            <button
              type="button"
              onClick={() => window.confirm(`Отменить заказ №${o.id}? Подарки и коробка вернутся на склад.`) && run(supabase.rpc("cancel_order", { p_order: o.id }))}
              className="text-small font-semibold text-primary underline"
            >
              Отменить
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-sm">
      <h2 className="font-display text-[24px] leading-tight">{title}</h2>
      {note && <p className="max-w-[640px] text-small text-ink-muted">{note}</p>}
      {children}
    </section>
  );
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-xs text-small font-semibold text-ink">
      {text}
      {children}
    </label>
  );
}

const inputCls = "rounded-md border-[1.5px] border-border bg-surface px-sm py-sm font-body text-body text-ink outline-none focus:border-primary";
const btnPrimary = "rounded-pill bg-primary px-lg py-sm font-semibold text-on-primary transition hover:brightness-95 disabled:opacity-60";
const stepBtn = "flex size-9 items-center justify-center rounded-full border-[1.5px] border-border text-body-lg font-bold hover:border-ink disabled:opacity-40";
