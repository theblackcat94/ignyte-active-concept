-- One Fit Guarantee request may contain several full-price items from the
-- customer's first paid order. A second request for that order is still barred.
alter table public.first_fit_exchanges
  add column if not exists items jsonb not null default '[]'::jsonb
    check (jsonb_typeof(items) = 'array');

update public.first_fit_exchanges
set items = jsonb_build_array(jsonb_build_object(
  'order_item_id', original_order_item_id,
  'replacement_variant_id', replacement_variant_id,
  'requested_size', requested_size,
  'quantity', 1
))
where items = '[]'::jsonb;

create or replace function public.submit_first_fit_order_request(
  p_client_request_id uuid, p_order_id uuid, p_items jsonb, p_comments text
) returns table(return_id uuid, return_reference text)
language plpgsql security invoker set search_path = '' as $$
declare
  customer_order public.orders%rowtype;
  purchased public.order_items%rowtype;
  original_variant public.product_variants%rowtype;
  replacement public.product_variants%rowtype;
  rules public.return_settings%rowtype;
  first_order_id uuid;
  request_id uuid;
  request_reference text;
  line jsonb;
  return_items jsonb := '[]'::jsonb;
  exchange_items jsonb := '[]'::jsonb;
  item_id uuid;
  requested_size text;
  reason text;
  item_quantity integer;
begin
  select * into rules from public.return_settings where id = true;
  if not found or not rules.first_fit_enabled or rules.first_fit_request_window_days is null
    or rules.first_fit_return_postage = 'pending' or rules.first_fit_replacement_postage = 'pending'
    then raise exception 'First Fit Promise is not active'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) < 1
    or jsonb_array_length(p_items) > 100 or length(coalesce(p_comments, '')) > 3000
    then raise exception 'Select the eligible items for one exchange request'; end if;

  select * into customer_order from public.orders where id = p_order_id for update;
  if not found or customer_order.paid_at is null or customer_order.delivered_at is null
    or lower(coalesce(customer_order.customer_email, '')) = ''
    then raise exception 'Order is not eligible'; end if;
  if now() > customer_order.delivered_at + make_interval(days => rules.first_fit_request_window_days)
    then raise exception 'The request window has passed'; end if;
  select id into first_order_id from public.orders
    where lower(customer_email) = lower(customer_order.customer_email) and paid_at is not null
    order by paid_at, id limit 1;
  if first_order_id is distinct from p_order_id then raise exception 'First purchase requirement not met'; end if;
  if exists (select 1 from public.first_fit_exchanges where order_id = p_order_id)
    then raise exception 'First Fit Promise already requested for this order'; end if;

  for line in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(line) is distinct from 'object'
      or coalesce(line->>'order_item_id', '') !~ '^[0-9a-fA-F-]{36}$'
      or coalesce(line->>'quantity', '') !~ '^[1-9][0-9]{0,2}$'
      then raise exception 'Check the selected exchange items'; end if;
    item_id := (line->>'order_item_id')::uuid;
    item_quantity := (line->>'quantity')::integer;
    requested_size := trim(coalesce(line->>'requested_size', ''));
    reason := trim(coalesce(line->>'reason', ''));
    if item_quantity > 20 or length(requested_size) < 1 or length(requested_size) > 60
      or length(reason) < 5 or length(reason) > 1000
      then raise exception 'Check the quantity, replacement size and fit reason'; end if;
    if exists (select 1 from jsonb_array_elements(exchange_items) as previous
      where previous->>'order_item_id' = item_id::text)
      then raise exception 'Select each order item only once'; end if;
    select * into purchased from public.order_items where id = item_id and order_id = p_order_id;
    if not found or purchased.sale_at_purchase is distinct from false or purchased.variant_id is null
      or item_quantity > purchased.quantity
      then raise exception 'Original full-price item or quantity cannot be verified'; end if;
    select * into original_variant from public.product_variants where id = purchased.variant_id;
    if not found or lower(requested_size) = lower(trim(purchased.size))
      then raise exception 'Choose a different size'; end if;
    select * into replacement from public.product_variants
      where product_id = original_variant.product_id and lower(trim(size)) = lower(requested_size)
        and active = true order by stock_on_hand desc limit 1;
    if not found then raise exception 'Requested replacement size is unavailable'; end if;
    exchange_items := exchange_items || jsonb_build_array(jsonb_build_object(
      'order_item_id', item_id, 'replacement_variant_id', replacement.id,
      'requested_size', replacement.size, 'quantity', item_quantity));
    if replacement.stock_on_hand < (
      select coalesce(sum((selected->>'quantity')::integer), 0)
      from jsonb_array_elements(exchange_items) as selected
      where selected->>'replacement_variant_id' = replacement.id::text
    ) then raise exception 'Requested replacement size is unavailable'; end if;
    return_items := return_items || jsonb_build_array(jsonb_build_object(
      'order_item_id', item_id, 'product_name', purchased.product_name,
      'sku', purchased.sku, 'size', purchased.size, 'quantity', item_quantity,
      'reason', reason, 'sale_at_purchase', purchased.sale_at_purchase,
      'original_unit_price_cents', purchased.unit_price_cents,
      'list_price_at_purchase_cents', purchased.list_price_at_purchase_cents));
  end loop;

  insert into public.return_requests
    (client_request_id, order_id, order_number, order_verified, customer_name, customer_email,
     items, comments, requested_resolution, request_type, original_delivery_cents)
  values
    (p_client_request_id, p_order_id, p_order_id::text, true,
     coalesce(customer_order.shipping_details->>'name', 'IGNYTE customer'), customer_order.customer_email,
     return_items, coalesce(p_comments, ''), 'size_exchange', 'first_fit', customer_order.shipping_cents)
  returning id, reference into request_id, request_reference;

  insert into public.first_fit_exchanges
    (return_id, order_id, original_order_item_id, requested_size, replacement_variant_id, items)
  values
    (request_id, p_order_id, (exchange_items->0->>'order_item_id')::uuid,
     exchange_items->0->>'requested_size', (exchange_items->0->>'replacement_variant_id')::uuid,
     exchange_items);
  insert into public.return_events(return_id, event_type, to_status, note)
  values (request_id, 'submitted', 'new_request', 'First Fit order exchange requested; staff review required');
  return query select request_id, request_reference;
end;
$$;

revoke all on function public.submit_first_fit_order_request(uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.submit_first_fit_order_request(uuid,uuid,jsonb,text) to service_role;
revoke all on function public.submit_first_fit_request(uuid,uuid,uuid,text,text,text) from service_role;
