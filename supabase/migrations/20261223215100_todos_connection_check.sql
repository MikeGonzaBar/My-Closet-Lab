create table public.todos (
  id bigint generated always as identity primary key,
  title text not null
);

alter table public.todos enable row level security;

grant select on table public.todos to anon;

create policy "Todos are publicly readable"
  on public.todos
  for select
  to anon
  using (true);

insert into public.todos (title)
values ('Supabase connection check');