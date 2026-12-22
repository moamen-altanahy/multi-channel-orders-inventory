create table if not exists products (
  id serial primary key,
  sku text unique not null,
  name text not null,
  price numeric(10,2) not null check (price >= 0),
  units_sold_dec2011 int not null,
  opening_stock int not null,
  stock int not null check (stock >= 0),
  reorder_level int not null
);

create table if not exists orders (
  id serial primary key,
  invoice text unique,
  channel text not null check (channel in ('retail','wholesale','export','website')),
  customer text not null,
  country text,
  ordered_at timestamptz not null default now(),
  total numeric(12,2) not null,
  units int not null,
  source text not null default 'app' check (source in ('dataset','app'))
);

create table if not exists order_items (
  id serial primary key,
  order_id int not null references orders(id) on delete cascade,
  product_id int not null references products(id),
  qty int not null check (qty > 0),
  unit_price numeric(10,2) not null,
  unique (order_id, product_id)
);

create index if not exists order_items_order_idx on order_items(order_id);
create index if not exists orders_channel_idx on orders(channel);

-- The order list reads newest first, and the channel view reads newest first within a channel.
create index if not exists orders_ordered_at_idx on orders (ordered_at desc, id desc);
create index if not exists orders_channel_ordered_idx on orders (channel, ordered_at desc, id desc);

-- One row per accepted write, written in the same transaction as the change it describes.
create table if not exists audit (
  id bigserial primary key,
  ts timestamptz not null default now(),
  action text not null,
  request_id text,
  detail jsonb
);
create index if not exists audit_ts_idx on audit (ts desc);
