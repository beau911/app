# Reminder App

A polished, dependency-free reminder app with search, filters, due dates and times, optional reminder notes, browser notifications, progress tracking, and dark mode. Reminders are saved in this browser.

Open `index.html` directly or serve the repository with any static web server.

## Friends chat setup

The chat uses Supabase authentication and Realtime. Create a Supabase project, enable Email auth, and run this SQL in the Supabase SQL editor:

```sql
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.messages enable row level security;

create policy "Authenticated users can read messages"
  on public.messages for select
  to authenticated
  using (true);

create policy "Authenticated users can send messages"
  on public.messages for insert
  to authenticated
  with check (auth.uid() = user_id);

alter publication supabase_realtime add table public.messages;
```

Open the chat in Remindly and enter the project's URL and anonymous/public key from Supabase Project Settings > API. Email magic-link sign-in is used for account access.