-- Harden public.place_order (called by anyone from the storefront).
-- 1) Rate limit: max 10 orders per visitor IP and 300 orders overall per 10 minutes,
--    so a script cannot drain the stock with fake orders, while a real rush after an ad
--    (many people, also behind one shared mobile IP) still gets through.
-- 2) The server computes the total from inventory prices and marks orders whose
--    total sent by the browser does not match (total_ok = false); the order is still accepted.
-- 3) Box prices go into the database (same as data.ts today), so the server knows them.
-- 4) Drop table rights the website never uses (TRUNCATE etc.); RLS stays as it is.

-- 3) box prices = current SIZES[].packaging in src/components/builder/data.ts
update public.inventory_items set price = 900  where id = 'box-small'  and price = 0;
update public.inventory_items set price = 900  where id = 'box-medium' and price = 0;
update public.inventory_items set price = 1200 where id = 'box-large'  and price = 0;

-- 1) + 2) new order columns (orders stays admin-only through RLS)
alter table public.orders
  add column if not exists client_hash text,      -- md5 of the visitor's IP, not the IP itself
  add column if not exists server_total integer,  -- items + box, by database prices, before the discount
  add column if not exists total_ok boolean;      -- browser total = server_total, or that minus the 10% early-order discount

create index if not exists orders_created_at_idx on public.orders (created_at);
create index if not exists orders_client_recent_idx on public.orders (client_hash, created_at);

create or replace function public.place_order(p_lines jsonb, p_box text, p_customer text, p_lang text, p_total integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  l record;
  cur integer;
  short jsonb := '[]'::jsonb;
  total_qty integer := 0;
  new_id bigint;
  ip text;
  who text;
  sub integer;
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 20 then
    raise exception 'bad lines';
  end if;
  for l in select (e->>'id')::text as id, (e->>'qty')::int as qty from jsonb_array_elements(p_lines) e loop
    if l.qty is null or l.qty < 1 then raise exception 'bad qty'; end if;
    total_qty := total_qty + l.qty;
  end loop;
  if total_qty > 7 then raise exception 'too many items'; end if;

  -- rate limit (first address in x-forwarded-for = the visitor, as seen by Supabase)
  ip := split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1);
  ip := trim(ip);
  who := case when ip = '' then null else md5('dopamine:' || ip) end; -- no address: only the overall limit applies
  if who is not null and (select count(*) from public.orders where client_hash = who and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'too many orders from this visitor' using errcode = 'P0429';
  end if;
  if (select count(*) from public.orders where created_at > now() - interval '10 minutes') >= 300 then
    raise exception 'too many orders right now' using errcode = 'P0429';
  end if;

  -- lock rows in a stable order to avoid deadlocks
  perform 1 from public.inventory_items
    where id in (select e->>'id' from jsonb_array_elements(p_lines) e) or id = p_box
    order by id for update;

  for l in select (e->>'id')::text as id, sum((e->>'qty')::int)::int as qty from jsonb_array_elements(p_lines) e group by 1 loop
    select stock into cur from public.inventory_items where id = l.id and kind = 'gift' and active;
    if cur is null or cur < l.qty then
      short := short || jsonb_build_object('id', l.id, 'stock', coalesce(cur, 0));
    end if;
  end loop;
  if p_box is not null then
    select stock into cur from public.inventory_items where id = p_box and kind = 'packaging';
    if cur is null or cur < 1 then
      short := short || jsonb_build_object('id', p_box, 'stock', coalesce(cur, 0));
    end if;
  end if;
  if jsonb_array_length(short) > 0 then
    return jsonb_build_object('ok', false, 'short', short);
  end if;

  -- total by database prices: gifts + box (same rule as src/lib/pricing.ts)
  select coalesce(sum(i.price * x.qty), 0)::int into sub
    from (select e->>'id' as id, sum((e->>'qty')::int)::int as qty from jsonb_array_elements(p_lines) e group by 1) x
    join public.inventory_items i on i.id = x.id;
  sub := sub + coalesce((select price from public.inventory_items where id = p_box), 0);

  update public.inventory_items i set stock = i.stock - x.qty
    from (select e->>'id' as id, sum((e->>'qty')::int)::int as qty from jsonb_array_elements(p_lines) e group by 1) x
    where i.id = x.id;
  if p_box is not null then
    update public.inventory_items set stock = stock - 1 where id = p_box;
  end if;

  insert into public.orders (lines, box_id, customer_name, lang, total, client_hash, server_total, total_ok)
    values (p_lines, p_box, left(p_customer, 80), left(p_lang, 2), p_total, who, sub,
            p_total in (sub, sub - round(sub * 0.1)::int))
    returning id into new_id;
  return jsonb_build_object('ok', true, 'order_no', new_id);
end; $function$;

-- 5) cancel_order locks inventory rows in the same order (by id) as place_order,
--    so a cancel and a new order at the same moment cannot deadlock
create or replace function public.cancel_order(p_order bigint)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare o public.orders;
begin
  if not private.is_admin() then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.status = 'cancelled' then return; end if;
  perform 1 from public.inventory_items
    where id in (select e->>'id' from jsonb_array_elements(o.lines) e) or id = o.box_id
    order by id for update;
  update public.inventory_items i set stock = i.stock + x.qty
    from (select e->>'id' as id, sum((e->>'qty')::int)::int as qty from jsonb_array_elements(o.lines) e group by 1) x
    where i.id = x.id;
  if o.box_id is not null then
    update public.inventory_items set stock = stock + 1 where id = o.box_id;
  end if;
  update public.orders set status = 'cancelled' where id = p_order;
end; $function$;

-- 4) the site only selects/inserts/updates/deletes through RLS; these rights are never used
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
