-- ============================================================
-- RESET
-- ============================================================
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists handle_new_user() cascade;
drop function if exists is_list_member(uuid) cascade;
drop function if exists is_list_owner(uuid) cascade;
drop table if exists items cascade;
drop table if exists list_members cascade;
drop table if exists lists cascade;
drop table if exists profiles cascade;

-- ============================================================
-- TABLES
-- ============================================================

-- Mirrors auth.users; used only for invite-by-email lookup
create table profiles (
  id   uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  created_at timestamptz default now()
);

-- No owner_id column — ownership is tracked in list_members
create table lists (
  id   uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz default now()
);

-- user_id references auth.users directly (no profiles FK)
create table list_members (
  id      uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role    text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz default now(),
  unique (list_id, user_id)
);

create table items (
  id        uuid primary key default gen_random_uuid(),
  list_id   uuid not null references lists(id) on delete cascade,
  parent_id uuid references items(id) on delete cascade,
  text      text not null,
  checked   boolean not null default false,
  position  integer not null default 0,
  created_at timestamptz default now()
);

create index on items(list_id);
create index on items(parent_id);
create index on list_members(user_id);
create index on list_members(list_id);

-- ============================================================
-- PROFILE TRIGGER
-- ============================================================
create or replace function handle_new_user()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into profiles(id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();

-- Backfill profiles for any users that already exist
insert into profiles(id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- ============================================================
-- RLS HELPER FUNCTIONS (security definer prevents recursion)
-- ============================================================
create or replace function is_list_member(p_list_id uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (
    select 1 from list_members
    where list_id = p_list_id and user_id = auth.uid()
  );
$$;

create or replace function is_list_owner(p_list_id uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (
    select 1 from list_members
    where list_id = p_list_id and user_id = auth.uid() and role = 'owner'
  );
$$;

-- ============================================================
-- RPC: create list + owner membership atomically
-- ============================================================
create or replace function create_list(list_name text)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  new_list_id uuid;
begin
  insert into lists(name) values (list_name) returning id into new_list_id;
  insert into list_members(list_id, user_id, role) values (new_list_id, auth.uid(), 'owner');
  return new_list_id;
end;
$$;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table profiles   enable row level security;
alter table lists      enable row level security;
alter table list_members enable row level security;
alter table items      enable row level security;

-- Profiles: readable by all authenticated users (needed for invite lookup)
create policy "profiles_select" on profiles for select using (auth.uid() is not null);

-- Lists
create policy "lists_select" on lists for select using (is_list_member(id));
create policy "lists_insert" on lists for insert with check (auth.uid() is not null);
create policy "lists_update" on lists for update using (is_list_owner(id));
create policy "lists_delete" on lists for delete using (is_list_owner(id));

-- List members
create policy "list_members_select" on list_members for select using (is_list_member(list_id));
create policy "list_members_insert" on list_members for insert with check (
  (role = 'owner' and user_id = auth.uid())
  or is_list_owner(list_id)
);
create policy "list_members_delete" on list_members for delete using (is_list_owner(list_id));

-- Items
create policy "items_select" on items for select using (is_list_member(list_id));
create policy "items_insert" on items for insert with check (is_list_member(list_id));
create policy "items_update" on items for update using (is_list_member(list_id));
create policy "items_delete" on items for delete using (is_list_member(list_id));

-- ============================================================
-- REALTIME
-- ============================================================
alter publication supabase_realtime add table items;
alter publication supabase_realtime add table list_members;
alter publication supabase_realtime add table lists;
