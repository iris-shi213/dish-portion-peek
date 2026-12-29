-- Run once in the Supabase dashboard: SQL Editor > New query > paste > Run. Safe to run again.
-- One merchant account = one restaurant. Guests can read live dishes; only the owner can change anything.

create table if not exists public.restaurants (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60)
);

create table if not exists public.dishes (
  id uuid primary key,
  restaurant_id uuid not null default auth.uid() references public.restaurants on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  price numeric(8,2) not null check (price >= 0),
  category text not null default '' check (length(category) <= 30),
  description text not null default '' check (length(description) <= 200),
  vessel text not null check (vessel in ('plate', 'bowl')),
  diameter numeric(4,1) not null check (diameter between 8 and 60),
  height numeric(4,1) not null check (height between 0 and 15),
  depth numeric(4,1) not null check (depth between 2 and 20),
  cover numeric(4,1) not null check (cover between 25 and 100),
  photo_path text not null,
  live boolean not null default true,
  created_at timestamptz not null default now(),
  -- the photo must sit in the owner's own folder
  check (photo_path like restaurant_id::text || '/%')
);
-- a side photo of a tall item: where it stands, its outline, and the photo's path
alter table public.dishes add column if not exists tall jsonb;
alter table public.dishes drop constraint if exists dishes_tall_check;
alter table public.dishes add constraint dishes_tall_check check (tall is null or (length(tall::text) < 2000 and coalesce(tall->>'path', '') like restaurant_id::text || '/%'));
notify pgrst, 'reload schema';
create index if not exists dishes_restaurant on public.dishes (restaurant_id, created_at);

alter table public.restaurants enable row level security;
alter table public.dishes enable row level security;

revoke all on public.restaurants, public.dishes from anon, authenticated;
grant select on public.restaurants, public.dishes to anon, authenticated;
grant insert, update on public.restaurants to authenticated;
grant insert, update, delete on public.dishes to authenticated;

drop policy if exists "anyone reads restaurants" on public.restaurants;
drop policy if exists "owner adds restaurant" on public.restaurants;
drop policy if exists "owner edits restaurant" on public.restaurants;
create policy "anyone reads restaurants" on public.restaurants for select using (true);
create policy "owner adds restaurant" on public.restaurants for insert to authenticated with check (id = (select auth.uid()));
create policy "owner edits restaurant" on public.restaurants for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "anyone reads live dishes" on public.dishes;
drop policy if exists "owner reads own dishes" on public.dishes;
drop policy if exists "owner adds dishes" on public.dishes;
drop policy if exists "owner edits dishes" on public.dishes;
drop policy if exists "owner deletes dishes" on public.dishes;
create policy "anyone reads live dishes" on public.dishes for select using (live);
create policy "owner reads own dishes" on public.dishes for select to authenticated using (restaurant_id = (select auth.uid()));
create policy "owner adds dishes" on public.dishes for insert to authenticated with check (restaurant_id = (select auth.uid()));
create policy "owner edits dishes" on public.dishes for update to authenticated using (restaurant_id = (select auth.uid())) with check (restaurant_id = (select auth.uid()));
create policy "owner deletes dishes" on public.dishes for delete to authenticated using (restaurant_id = (select auth.uid()));

-- Photos: readable by link, written only into the merchant's own folder. JPEG, 2 MB at most.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dish-photos', 'dish-photos', true, 2097152, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "owner sees own dish photos" on storage.objects;
drop policy if exists "owner uploads dish photos" on storage.objects;
drop policy if exists "owner deletes dish photos" on storage.objects;
create policy "owner sees own dish photos" on storage.objects for select to authenticated
  using (bucket_id = 'dish-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "owner uploads dish photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'dish-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "owner deletes dish photos" on storage.objects for delete to authenticated
  using (bucket_id = 'dish-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
