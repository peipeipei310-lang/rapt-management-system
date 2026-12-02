-- circle-manager 第4段階（手順30・31）用のSQL
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- 注意：このプロジェクトは開発段階で「安全性は求めない」方針のため、
-- 閲覧・登録・削除を全員に許可する開発用の緩い設定（using (true) /
-- with check (true)）にしています。公開・運用を始めるときは、
-- ログインした本人だけが操作できる設定に見直してください。
--
-- このファイルの内容：
--   パート1（手順30）：event_roles（イベントごとの役割の候補）テーブルの作成
--   パート2（手順31）：events テーブルに color（カレンダーの色）の列を追加

-- ============================================================
-- パート1（手順30）：event_roles（役割の候補）テーブル
-- ============================================================
-- 1行が「そのイベントで選べる役割の候補1つ」です。
-- イベント作成・編集のときに候補を登録しておくと、参加登録の
-- 「希望する役割」と、シフト作成の「役割」を、自由入力ではなく
-- この候補から選ぶ形にできます。
-- sort_order は候補の表示順です（登録した順に 0, 1, 2, ...）。
-- 候補の「変更」は、アプリ側で「全件削除して登録し直す」やり方のため、
-- update の許可は用意していません（select / insert / delete だけ）。
-- events を削除すると、そのイベントの候補も on delete cascade で
-- 一緒に消えます。
-- unique (event_id, name) で、同じイベントに同じ名前の候補が
-- 二重に登録されないようにしています。

create table public.event_roles (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (event_id, name)
);

alter table public.event_roles enable row level security;

grant select, insert, delete on table public.event_roles to anon, authenticated;

create policy "event_roles can be viewed"
on public.event_roles
for select
to anon, authenticated
using (true);

create policy "event_roles can be created"
on public.event_roles
for insert
to anon, authenticated
with check (true);

create policy "event_roles can be deleted"
on public.event_roles
for delete
to anon, authenticated
using (true);

-- ============================================================
-- パート2（手順31）：events に color（カレンダーの色）の列を追加
-- ============================================================
-- イベント作成・編集のときに選んだ色を、「#2563eb」のような
-- 16進数カラーコードの文字列で保存します。
-- 空（null）のイベントは「色の指定なし」で、カレンダーでは
-- これまでどおり「参加済み＝緑、それ以外＝青」で表示されます。
-- if not exists が付いているので、間違えて2回実行してもエラーに
-- なりません。既にあるイベントの行は、color が空のまま変わりません。

alter table public.events
  add column if not exists color text;
