create table if not exists instructor_books (
  user_id text primary key,
  revision integer not null default 0,
  updated_at text not null,
  payload jsonb not null
);
