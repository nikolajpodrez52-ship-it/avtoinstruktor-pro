create table if not exists instructor_books (
  user_id text primary key,
  revision integer not null default 0,
  updated_at text not null,
  payload jsonb not null
);

-- The app connects as the table owner and scopes rows by the session user id.
-- RLS blocks the Supabase Data API roles; the owner bypasses it (not FORCE).
alter table instructor_books enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table instructor_books from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table instructor_books from authenticated;
  end if;
end $$;
