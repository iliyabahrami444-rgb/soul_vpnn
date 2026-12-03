-- در Supabase: SQL Editor > New query > این کد را اجرا کن
-- قبل از اجرا، YOUR_ADMIN_EMAIL را با ایمیل ادمین عوض کن.

create table public.orders (
  id         bigint generated always as identity primary key,
  order_no   text unique not null,
  name       text not null check (char_length(name) between 3 and 80),
  phone      text not null check (char_length(phone) between 10 and 15),
  telegram   text not null check (telegram ~ '^[A-Za-z][A-Za-z0-9_]{4,31}$'),
  gb         int  not null check (gb between 1 and 500),
  price      bigint not null,
  note       text check (char_length(note) <= 500),
  status     text not null default 'pending' check (status in ('pending','paid','done')),
  created_at timestamptz not null default now()
);

alter table public.orders enable row level security;

-- بازدیدکننده فقط می‌تواند سفارش «در انتظار» با قیمت درست ثبت کند (نه بخواند، نه تغییر بدهد)
create policy "public can create orders" on public.orders
  for insert to anon
  with check (status = 'pending' and price = gb * 5600);

-- فقط ادمین (با ایمیل مشخص) می‌تواند ببیند، تغییر بدهد و حذف کند
create policy "admin read"   on public.orders for select to authenticated using (auth.jwt() ->> 'email' = 'YOUR_ADMIN_EMAIL');
create policy "admin update" on public.orders for update to authenticated using (auth.jwt() ->> 'email' = 'YOUR_ADMIN_EMAIL') with check (auth.jwt() ->> 'email' = 'YOUR_ADMIN_EMAIL');
create policy "admin delete" on public.orders for delete to authenticated using (auth.jwt() ->> 'email' = 'YOUR_ADMIN_EMAIL');
