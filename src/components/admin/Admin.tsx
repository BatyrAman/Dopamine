/**
 * /admin — the owner's stock page: sign in, see live stock, record a purchase,
 * correct counts, edit prices, hide items, cancel orders (returns their items to stock).
 * Access is enforced by the database (RLS + admins table), not by this page.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";
import { useInventory } from "../../lib/useInventory";
import type { InventoryRow, Tone } from "../../lib/stock";
import { FILTERS } from "../builder/data";
import { formatTenge } from "../../lib/pricing";

type Order = {
  id: number;
  created_at: string;
  status: "new" | "cancelled";
  lines: { id: string; qty: number }[];
  box_id: string | null;
  customer_name: string | null;
  total: number | null;
};

const TONES: Tone[] = ["primary", "violet", "mint", "sun", "sky"];
const toneBg: Record<Tone, string> = { primary: "bg-primary-soft", violet: "bg-violet-soft", mint: "bg-mint-soft", sun: "bg-sun-soft", sky: "bg-sky-soft" };

export default function Admin() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    document.title = "Склад — Дофамин";
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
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
          <Dashboard />
        )}
      </div>
    </main>
  );
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError("Неверная почта или пароль.");
  };
  return (
    <form onSubmit={submit} className="flex max-w-[380px] flex-col gap-md rounded-lg bg-surface p-lg">
      <Label text="Почта">
        <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
      </Label>
      <Label text="Пароль">
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
      </Label>
      {error && <p role="alert" className="text-small font-semibold text-primary">{error}</p>}
      <button type="submit" disabled={busy} className={btnPrimary}>
        {busy ? "Входим…" : "Войти"}
      </button>
    </form>
  );
}

function Dashboard() {
  const inv = useInventory();
  const [error, setError] = useState("");
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    setError("");
    const { error } = await p;
    if (error) setError(`Не сохранилось: ${error.message}`);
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

type Run = (p: PromiseLike<{ error: { message: string } | null }>) => Promise<void>;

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
  const [purchase, setPurchase] = useState(false);
  useEffect(() => setPrice(String(row.price)), [row.price]);
  const savePrice = () => {
    const n = Math.round(Number(price));
    if (!Number.isFinite(n) || n < 0) return setPrice(String(row.price));
    if (n !== row.price) run(supabase.from("inventory_items").update({ price: n }).eq("id", row.id));
  };
  const low = row.stock <= 2;
  return (
    <li className={`flex flex-col gap-sm px-md py-sm ${row.active ? "" : "opacity-55"}`}>
      <div className="flex flex-wrap items-center gap-x-md gap-y-sm">
        <span className={`size-3 shrink-0 rounded-full ${toneBg[row.tone]}`} aria-hidden />
        <div className="min-w-[180px] flex-1">
          <p className="font-semibold">{row.name_ru}</p>
          <p className="text-small text-ink-muted">{row.name_kk}</p>
        </div>
        {row.kind === "gift" && (
          <label className="flex items-center gap-xs text-small text-ink-muted">
            Цена
            <input
              inputMode="numeric"
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
              onBlur={savePrice}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              aria-label={`Цена: ${row.name_ru}`}
              className={`${inputCls} w-[90px] py-xs text-right`}
            />
            ₸
          </label>
        )}
        <SizeFields row={row} run={run} />
        <div className="flex items-center gap-xs">
          <button type="button" aria-label={`Убрать 1: ${row.name_ru}`} disabled={row.stock <= 0} onClick={() => run(supabase.rpc("adjust_stock", { p_item: row.id, p_delta: -1 }))} className={stepBtn}>
            −
          </button>
          <span className={`min-w-[52px] text-center text-body-lg font-bold ${row.stock === 0 ? "text-ink-muted" : low ? "text-primary" : "text-ink"}`} aria-live="polite">
            {row.stock} шт
          </span>
          <button type="button" aria-label={`Добавить 1: ${row.name_ru}`} onClick={() => run(supabase.rpc("adjust_stock", { p_item: row.id, p_delta: 1 }))} className={stepBtn}>
            +
          </button>
        </div>
        <button type="button" onClick={() => setPurchase((v) => !v)} aria-expanded={purchase} className="text-small font-semibold text-primary underline">
          Закупка
        </button>
        <button
          type="button"
          onClick={() => run(supabase.from("inventory_items").update({ active: !row.active }).eq("id", row.id))}
          className="text-small font-semibold text-ink-muted underline"
        >
          {row.active ? "Скрыть" : "Показать"}
        </button>
      </div>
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
    await run(supabase.rpc("add_purchase", { p_item: row.id, p_qty: q, p_total_cost: cost ? Number(cost) : null, p_note: null }));
    done();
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
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const id = `${f.kind === "gift" ? "g" : "p"}-${Date.now().toString(36)}`;
    await run(
      supabase.from("inventory_items").insert({
        id,
        kind: f.kind,
        name_ru: f.name_ru.trim(),
        name_kk: f.name_kk.trim() || f.name_ru.trim(),
        price: Number(f.price) || 0,
        stock: Number(f.stock) || 0,
        tone: f.tone,
        tags: f.kind === "gift" ? [f.tag] : [],
        sort: Math.floor(Date.now() / 1000),
        ...parseSize(f.size),
      }),
    );
    setF(empty);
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
      <div className="flex items-end">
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
          {o.total != null && <p className="font-semibold">{formatTenge(o.total)}</p>}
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
