-- CFRSI Forms: run this entire script in Supabase > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'editor' check (role in ('admin','editor')),
  created_at timestamptz not null default now()
);

create table if not exists public.forms (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  slug text not null unique,
  fields jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','published')),
  dedupe_field text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  dedupe_key text,
  created_at timestamptz not null default now()
);
create unique index if not exists submissions_unique_answer
  on public.submissions(form_id, dedupe_key) where dedupe_key is not null;
create index if not exists submissions_form_created on public.submissions(form_id, created_at desc);

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

-- Create a profile for new authenticated users. New users are Editors by default.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$ begin
  insert into public.profiles(id, full_name, role)
  values(new.id, coalesce(new.raw_user_meta_data->>'full_name',''), 'editor')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created_cfrsi on auth.users;
create trigger on_auth_user_created_cfrsi after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.forms enable row level security;
alter table public.submissions enable row level security;

-- Profiles: users can read their own role; admins can manage all roles.
drop policy if exists "profile self read" on public.profiles;
create policy "profile self read" on public.profiles for select to authenticated
using (id = auth.uid() or public.current_user_role() = 'admin');
drop policy if exists "admin manage profiles" on public.profiles;
create policy "admin manage profiles" on public.profiles for all to authenticated
using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');

-- Forms: authenticated Editors/Admins can create; public can read published forms.
drop policy if exists "public read published forms" on public.forms;
create policy "public read published forms" on public.forms for select to anon, authenticated
using (status = 'published' or public.current_user_role() in ('admin','editor'));
drop policy if exists "editor create forms" on public.forms;
create policy "editor create forms" on public.forms for insert to authenticated
with check (public.current_user_role() in ('admin','editor') and created_by = auth.uid());
drop policy if exists "admin update forms" on public.forms;
create policy "admin update forms" on public.forms for update to authenticated
using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');
drop policy if exists "admin delete forms" on public.forms;
create policy "admin delete forms" on public.forms for delete to authenticated
using (public.current_user_role() = 'admin');

-- Public visitors can submit to published forms. Authenticated staff can read submissions.
drop policy if exists "public submit published forms" on public.submissions;
create policy "public submit published forms" on public.submissions for insert to anon, authenticated
with check (exists(select 1 from public.forms f where f.id = form_id and f.status = 'published'));
drop policy if exists "staff read submissions" on public.submissions;
create policy "staff read submissions" on public.submissions for select to authenticated
using (public.current_user_role() in ('admin','editor'));
drop policy if exists "admin delete submissions" on public.submissions;
create policy "admin delete submissions" on public.submissions for delete to authenticated
using (public.current_user_role() = 'admin');

-- IMPORTANT: After creating your first account, promote it to Admin manually:
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR_EMAIL');
