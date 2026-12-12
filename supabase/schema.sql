-- ============================================================================
-- Quokka — Supabase PostgreSQL Schema, RLS Policies, Storage & Realtime
-- Run this entire script ONCE in your Supabase Dashboard -> SQL Editor.
-- Safe to re-run (idempotent).
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. PROFILES (one per authenticated user, each with a unique human-readable ID)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  user_code text unique not null,
  name text not null,
  affiliation text not null default '',
  avatar_color text not null default '#1F4E46',
  created_at timestamptz not null default now()
);

-- 2. PROJECTS
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  tag text not null default 'Research',
  owner_id uuid not null references public.profiles(id) on delete cascade,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. PROJECT MEMBERS
create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- 4. PRIVATE NOTES (随手记 — strictly isolated per user; retained even if user leaves or project is deleted)
create table if not exists public.private_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  project_title text not null default '',
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default '',
  content text not null default '',
  tags text[] not null default '{}',
  message_bundle jsonb not null default '[]'::jsonb,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4b. PRIVATE NOTE SETTINGS (per-user, per-project custom #tags)
create table if not exists public.private_note_settings (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  custom_tags text[] not null default array['idea', 'citation', 'method', 'question', 'todo'],
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- 5. PUBLIC DISCUSSION MESSAGES (each can spawn a Discord-style thread)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  thread_title text,
  pinned boolean not null default false,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

-- 6. THREAD REPLIES
create table if not exists public.thread_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

-- 7. MESSAGE REACTIONS
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  primary key (message_id, user_id, emoji)
);

-- 8. ATTACHMENTS (Images & PDFs stored in Supabase Storage bucket 'project-attachments')
-- Discussion attachments cascade-delete via message_id/reply_id; private note attachments survive project deletion!
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  message_id uuid references public.messages(id) on delete cascade,
  reply_id uuid references public.thread_replies(id) on delete cascade,
  note_id uuid references public.private_notes(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  filename text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  storage_path text not null,
  created_at timestamptz not null default now()
);

-- Helpful indexes
create index if not exists idx_profiles_code on public.profiles (upper(user_code));
create index if not exists idx_project_members_user on public.project_members (user_id);
create index if not exists idx_private_notes_proj_user on public.private_notes (project_id, user_id);
create index if not exists idx_messages_proj on public.messages (project_id, created_at);
create index if not exists idx_thread_replies_msg on public.thread_replies (message_id, created_at);
create index if not exists idx_attachments_msg on public.attachments (message_id);
create index if not exists idx_attachments_reply on public.attachments (reply_id);
create index if not exists idx_attachments_note on public.attachments (note_id);

-- ============================================================================
-- HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

create or replace function public.generate_unique_user_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
  i int := 0;
begin
  loop
    candidate := 'AC-' || lpad((1000 + floor(random() * 9000))::int::text, 4, '0');
    if not exists (select 1 from public.profiles where upper(user_code) = candidate) then
      return candidate;
    end if;
    i := i + 1;
    if i > 100 then
      return 'AC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    end if;
  end loop;
end;
$$;

-- Automatically create a profile with a unique User ID when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  colors text[] := array['#1F4E46', '#2B4C7E', '#8C4A27', '#6B4258', '#3F5E3B', '#7A542E', '#3B4F63', '#6E3B3B'];
  req_code text;
  final_code text;
  display_name text;
  user_aff text;
  chosen_color text;
begin
  req_code := upper(trim(coalesce(new.raw_user_meta_data->>'user_code', '')));
  if req_code ~ '^[A-Z0-9][A-Z0-9_-]{2,15}$'
     and not exists (select 1 from public.profiles where upper(user_code) = req_code) then
    final_code := req_code;
  else
    final_code := public.generate_unique_user_code();
  end if;

  display_name := nullif(trim(coalesce(new.raw_user_meta_data->>'name', '')), '');
  if display_name is null then
    display_name := split_part(coalesce(new.email, 'Researcher'), '@', 1);
  end if;

  user_aff := trim(coalesce(new.raw_user_meta_data->>'affiliation', ''));
  chosen_color := colors[1 + (abs(hashtext(new.id::text)) % array_length(colors, 1))];

  insert into public.profiles (id, user_code, name, affiliation, avatar_color)
  values (new.id, final_code, display_name, user_aff, chosen_color)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Automatically add the project owner to project_members when a project is created
create or replace function public.handle_new_project()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.project_members (project_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (project_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_project_created on public.projects;
create trigger on_project_created
  after insert on public.projects
  for each row execute function public.handle_new_project();

-- Only the project owner may change project title, category (tag), or description
create or replace function public.enforce_project_owner_metadata()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and old.owner_id <> auth.uid() then
    if new.title is distinct from old.title
       or new.tag is distinct from old.tag
       or new.description is distinct from old.description then
      raise exception 'Only the project owner can edit project title, category, or description.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists on_project_metadata_update on public.projects;
create trigger on_project_metadata_update
  before update on public.projects
  for each row execute function public.enforce_project_owner_metadata();

-- Keep private_notes.project_title populated so notes keep their project label if left or deleted
create or replace function public.snapshot_note_project_title()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.project_id is not null and coalesce(trim(new.project_title), '') = '' then
    select title into new.project_title from public.projects where id = new.project_id;
    new.project_title := coalesce(new.project_title, '');
  end if;
  return new;
end;
$$;

drop trigger if exists on_private_note_snapshot_title on public.private_notes;
create trigger on_private_note_snapshot_title
  before insert on public.private_notes
  for each row execute function public.snapshot_note_project_title();

create or replace function public.sync_note_project_titles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.title is distinct from old.title then
    update public.private_notes set project_title = new.title where project_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_project_title_sync_notes on public.projects;
create trigger on_project_title_sync_notes
  after update of title on public.projects
  for each row execute function public.sync_note_project_titles();

-- SECURITY DEFINER membership helper (prevents recursive RLS evaluation)
create or replace function public.is_project_member(p_project_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = auth.uid()
  );
$$;

-- Safe UUID check helper for Storage object paths (<project_id>/<file> or <project_id>/private/<user_id>/<file>)
create or replace function public.storage_path_is_member(p_name text)
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  first_segment text;
begin
  if split_part(p_name, '/', 2) = 'private' then
    return split_part(p_name, '/', 3) = auth.uid()::text;
  end if;
  first_segment := split_part(p_name, '/', 1);
  if first_segment !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  return public.is_project_member(first_segment::uuid);
end;
$$;

-- Check if a preferred custom User ID is available before sign-up
create or replace function public.is_user_code_available(p_code text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles where upper(user_code) = upper(trim(p_code))
  );
$$;

-- Lookup a user's public profile by their unique User ID (for "Add by ID")
create or replace function public.lookup_profile_by_code(p_code text)
returns table (
  id uuid,
  user_code text,
  name text,
  affiliation text,
  avatar_color text
)
language sql
security definer
stable
set search_path = public
as $$
  select p.id, p.user_code, p.name, p.affiliation, p.avatar_color
  from public.profiles p
  where auth.uid() is not null
    and upper(p.user_code) = upper(trim(p_code))
  limit 1;
$$;

-- Add another user to a project simply by their User ID
create or replace function public.add_project_member_by_code(p_project_id uuid, p_user_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_profile public.profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  if not public.is_project_member(p_project_id) then
    raise exception 'Project not found or access denied.';
  end if;

  select * into target_profile
  from public.profiles
  where upper(user_code) = upper(trim(p_user_code))
  limit 1;

  if target_profile.id is null then
    raise exception 'No researcher found with ID "%".', upper(trim(p_user_code));
  end if;

  if exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = target_profile.id
  ) then
    raise exception '% (%) is already in this project.', target_profile.name, target_profile.user_code;
  end if;

  insert into public.project_members (project_id, user_id, role)
  values (p_project_id, target_profile.id, 'member');

  update public.projects set updated_at = now() where id = p_project_id;

  return jsonb_build_object(
    'id', target_profile.id,
    'user_code', target_profile.user_code,
    'name', target_profile.name,
    'affiliation', target_profile.affiliation,
    'avatar_color', target_profile.avatar_color
  );
end;
$$;

-- Touch project updated_at automatically on new activity
create or replace function public.touch_project_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.projects set updated_at = now() where id = new.project_id;
  return new;
end;
$$;

drop trigger if exists trg_touch_on_message on public.messages;
create trigger trg_touch_on_message
  after insert on public.messages
  for each row execute function public.touch_project_updated_at();

drop trigger if exists trg_touch_on_reply on public.thread_replies;
create trigger trg_touch_on_reply
  after insert on public.thread_replies
  for each row execute function public.touch_project_updated_at();

-- ============================================================================
-- ROW-LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.private_notes enable row level security;
alter table public.messages enable row level security;
alter table public.thread_replies enable row level security;
alter table public.message_reactions enable row level security;
alter table public.attachments enable row level security;

create or replace function public.shares_project_with(p_other_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.project_members pm_me
    join public.project_members pm_other on pm_other.project_id = pm_me.project_id
    where pm_me.user_id = auth.uid()
      and pm_other.user_id = p_other_user_id
  );
$$;

create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  u auth.users%rowtype;
  p public.profiles%rowtype;
  colors text[] := array['#1F4E46','#2B4C7E','#8C4A27','#6B4258','#3F5E3B','#7A542E','#3B4F63','#6E3B3B'];
begin
  if auth.uid() is null then raise exception 'Not authenticated.'; end if;
  select * into p from public.profiles where id = auth.uid();
  if p.id is not null then return p; end if;

  select * into u from auth.users where id = auth.uid();
  insert into public.profiles (id, user_code, name, affiliation, avatar_color)
  values (
    u.id,
    public.generate_unique_user_code(),
    coalesce(nullif(trim(coalesce(u.raw_user_meta_data->>'name', '')), ''), split_part(coalesce(u.email, 'Researcher'), '@', 1)),
    trim(coalesce(u.raw_user_meta_data->>'affiliation', '')),
    colors[1 + (abs(hashtext(u.id::text)) % array_length(colors, 1))]
  )
  on conflict (id) do nothing;

  select * into p from public.profiles where id = auth.uid();
  return p;
end;
$$;

-- PROFILES: signed-in users can read their own profile and profiles of collaborators they share a project with
-- (exact User ID lookup for inviting new collaborators is handled via lookup_profile_by_code RPC)
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_project_with(id));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- PROJECTS: members & owner can view/update; owner can create/delete
drop policy if exists "projects_select_member" on public.projects;
create policy "projects_select_member" on public.projects
  for select to authenticated
  using (owner_id = auth.uid() or public.is_project_member(id));

drop policy if exists "projects_insert_owner" on public.projects;
create policy "projects_insert_owner" on public.projects
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "projects_update_member" on public.projects;
create policy "projects_update_member" on public.projects
  for update to authenticated
  using (public.is_project_member(id))
  with check (public.is_project_member(id));

drop policy if exists "projects_delete_owner" on public.projects;
create policy "projects_delete_owner" on public.projects
  for delete to authenticated
  using (owner_id = auth.uid());

-- PROJECT MEMBERS: members see roster; owner removes others or member leaves self
drop policy if exists "members_select" on public.project_members;
create policy "members_select" on public.project_members
  for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "members_delete" on public.project_members;
create policy "members_delete" on public.project_members
  for delete to authenticated
  using (
    role <> 'owner'
    and (
      user_id = auth.uid()
      or exists (
        select 1 from public.projects p
        where p.id = project_id and p.owner_id = auth.uid()
      )
    )
  );

-- PRIVATE NOTES (随手记): STRICTLY private to auth.uid(); retained even if user leaves or project is deleted!
drop policy if exists "private_notes_own_all" on public.private_notes;
drop policy if exists "private_notes_select_own" on public.private_notes;
create policy "private_notes_select_own" on public.private_notes
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "private_notes_insert_own" on public.private_notes;
create policy "private_notes_insert_own" on public.private_notes
  for insert to authenticated
  with check (user_id = auth.uid() and (project_id is null or public.is_project_member(project_id)));

drop policy if exists "private_notes_update_own" on public.private_notes;
create policy "private_notes_update_own" on public.private_notes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "private_notes_delete_own" on public.private_notes;
create policy "private_notes_delete_own" on public.private_notes
  for delete to authenticated using (user_id = auth.uid());

alter table public.private_note_settings enable row level security;
drop policy if exists "private_note_settings_own_all" on public.private_note_settings;
create policy "private_note_settings_own_all" on public.private_note_settings
  for all to authenticated
  using (user_id = auth.uid() and public.is_project_member(project_id))
  with check (user_id = auth.uid() and public.is_project_member(project_id));

-- MESSAGES: shared among all project members
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated using (public.is_project_member(project_id));

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_project_member(project_id));

drop policy if exists "messages_update_member" on public.messages;
create policy "messages_update_member" on public.messages
  for update to authenticated
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

drop policy if exists "messages_delete_own" on public.messages;
create policy "messages_delete_own" on public.messages
  for delete to authenticated
  using (author_id = auth.uid() and public.is_project_member(project_id));

-- THREAD REPLIES: shared among all project members
drop policy if exists "replies_select_member" on public.thread_replies;
create policy "replies_select_member" on public.thread_replies
  for select to authenticated using (public.is_project_member(project_id));

drop policy if exists "replies_insert_member" on public.thread_replies;
create policy "replies_insert_member" on public.thread_replies
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_project_member(project_id));

drop policy if exists "replies_update_own" on public.thread_replies;
create policy "replies_update_own" on public.thread_replies
  for update to authenticated
  using (author_id = auth.uid() and public.is_project_member(project_id))
  with check (author_id = auth.uid() and public.is_project_member(project_id));

drop policy if exists "replies_delete_own" on public.thread_replies;
create policy "replies_delete_own" on public.thread_replies
  for delete to authenticated
  using (author_id = auth.uid() and public.is_project_member(project_id));

-- Automatically redact deleted messages/replies inside any user's saved private note snapshots
create or replace function public.redact_deleted_message_in_notes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.private_notes
  set message_bundle = (
    case
      when jsonb_typeof(message_bundle) = 'array'
        and jsonb_array_length(message_bundle) > 0
        and (message_bundle->0 ? 'messages') then
        (
          select coalesce(jsonb_agg(
            jsonb_set(
              conv,
              '{messages}',
              (
                select coalesce(jsonb_agg(
                  case
                    when m->>'id' = old.id::text then
                      jsonb_build_object(
                        'id', m->'id',
                        'deleted', true,
                        'content', '',
                        'createdAt', m->'createdAt',
                        'author', m->'author',
                        'attachments', '[]'::jsonb
                      )
                    else m
                  end
                  order by mo
                ), '[]'::jsonb)
                from jsonb_array_elements(conv->'messages') with ordinality as mt(m, mo)
              )
            )
            order by co
          ), '[]'::jsonb)
          from jsonb_array_elements(message_bundle) with ordinality as ct(conv, co)
        )
      else
        (
          select coalesce(jsonb_agg(
            case
              when m->>'id' = old.id::text then
                jsonb_build_object(
                  'id', m->'id',
                  'deleted', true,
                  'content', '',
                  'createdAt', m->'createdAt',
                  'author', m->'author',
                  'attachments', '[]'::jsonb
                )
              else m
            end
            order by mo
          ), '[]'::jsonb)
          from jsonb_array_elements(message_bundle) with ordinality as mt(m, mo)
        )
    end
  )
  where message_bundle::text like '%' || old.id::text || '%';
  return old;
end;
$$;

drop trigger if exists trg_redact_deleted_message on public.messages;
create trigger trg_redact_deleted_message
  after delete on public.messages
  for each row execute function public.redact_deleted_message_in_notes();

drop trigger if exists trg_redact_deleted_reply on public.thread_replies;
create trigger trg_redact_deleted_reply
  after delete on public.thread_replies
  for each row execute function public.redact_deleted_message_in_notes();

-- MESSAGE REACTIONS: members can view all and toggle their own
drop policy if exists "reactions_select_member" on public.message_reactions;
create policy "reactions_select_member" on public.message_reactions
  for select to authenticated using (public.is_project_member(project_id));

drop policy if exists "reactions_insert_own" on public.message_reactions;
create policy "reactions_insert_own" on public.message_reactions
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_project_member(project_id));

drop policy if exists "reactions_delete_own" on public.message_reactions;
create policy "reactions_delete_own" on public.message_reactions
  for delete to authenticated
  using (user_id = auth.uid() and public.is_project_member(project_id));

-- ATTACHMENTS: discussion attachments shared by project members; private note attachments strictly private & retained by uploader
drop policy if exists "attachments_select_member" on public.attachments;
create policy "attachments_select_member" on public.attachments
  for select to authenticated
  using (
    (note_id is not null and uploader_id = auth.uid())
    or (note_id is null and project_id is not null and public.is_project_member(project_id))
  );

drop policy if exists "attachments_insert_member" on public.attachments;
create policy "attachments_insert_member" on public.attachments
  for insert to authenticated
  with check (
    uploader_id = auth.uid()
    and (
      (note_id is not null and (project_id is null or public.is_project_member(project_id)))
      or (note_id is null and project_id is not null and public.is_project_member(project_id))
    )
  );

drop policy if exists "attachments_delete_own" on public.attachments;
create policy "attachments_delete_own" on public.attachments
  for delete to authenticated
  using (uploader_id = auth.uid() and note_id is not null);

-- ============================================================================
-- SUPABASE STORAGE BUCKET (Images & PDFs, 10 MB per file, private per project)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-attachments',
  'project-attachments',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'];

drop policy if exists "storage_attachments_select" on storage.objects;
create policy "storage_attachments_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-attachments'
    and public.storage_path_is_member(name)
  );

drop policy if exists "storage_attachments_insert" on storage.objects;
create policy "storage_attachments_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-attachments'
    and public.storage_path_is_member(name)
  );

drop policy if exists "storage_attachments_delete" on storage.objects;
create policy "storage_attachments_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-attachments'
    and split_part(name, '/', 2) = 'private'
    and public.storage_path_is_member(name)
  );

-- ============================================================================
-- REALTIME SUBSCRIPTIONS
-- ============================================================================

do $$
begin
  begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.thread_replies; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.message_reactions; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.attachments; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.project_members; exception when duplicate_object then null; end;
end $$;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
notify pgrst, 'reload schema';
