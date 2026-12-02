-- circle-manager 手順15：イベント参加登録用のテーブル
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- 注意：このプロジェクトは開発段階で「安全性は求めない」方針のため、
-- 閲覧・登録・削除を全員に許可する開発用の緩い設定（using (true) /
-- with check (true)）にしています。公開・運用を始めるときは、
-- ログインした本人だけが操作できる設定に見直してください。

create table public.participations (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  member_id text not null,
  member_name text not null,
  available_start timestamptz,
  available_end timestamptz,
  role text,
  created_at timestamptz not null default now(),
  unique (event_id, member_id)
);

alter table public.participations enable row level security;

grant select, insert, delete on table public.participations to anon, authenticated;

create policy "participations can be viewed"
on public.participations
for select
to anon, authenticated
using (true);

create policy "participations can be created"
on public.participations
for insert
to anon, authenticated
with check (true);

create policy "participations can be deleted"
on public.participations
for delete
to anon, authenticated
using (true);
