-- circle-manager 第6段階（手順37）用のSQL
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- 注意：このプロジェクトは開発段階で「安全性は求めない」方針のため、
-- 閲覧・登録・削除を全員に許可する開発用の緩い設定（using (true) /
-- with check (true)）にしています。公開・運用を始めるときは、
-- ログインした本人だけが操作できる設定に見直してください。
-- 管理者かどうか・作成者かどうかの出し分けは、アプリの画面側で
-- 行っています（データベース側では誰でも読み書きできる設定のままです）。
--
-- このファイルの内容：
--   パート1（手順37）：admins（管理者）テーブルの作成と、
--                      最初の管理者（オーナー）の登録
--   パート2（手順37）：minutes（議事録）テーブルに作成者の列を追加

-- ============================================================
-- パート1（手順37）：admins（管理者）テーブル
-- ============================================================
-- 1行が「管理者1人」です。member_id は簡易ログインで使う会員IDで、
-- この表に入っている会員IDでログインした人だけが、
--   - 管理者ページを開ける
--   - 他人のイベントの編集・削除ができる
--   - 他人の議事録の削除ができる
-- ようになります（画面側の出し分けです）。
-- 管理者の追加・削除は、管理者ページの「管理者の管理」から行います。
-- member_id が主キー（primary key）なので、同じ会員IDを二重に
-- 登録することはできません。

create table public.admins (
  member_id text primary key,
  member_name text,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

grant select, insert, delete on table public.admins to anon, authenticated;

create policy "admins can be viewed"
on public.admins
for select
to anon, authenticated
using (true);

create policy "admins can be created"
on public.admins
for insert
to anon, authenticated
with check (true);

create policy "admins can be deleted"
on public.admins
for delete
to anon, authenticated
using (true);

-- 最初の管理者として、オーナー（会員ID：Junpei210）を登録します。
-- member_name は分からなければ空（null）のままで構いません
-- （管理者ページでは、名前が無い行は会員IDで表示されます）。
-- on conflict do nothing が付いているので、すでに登録済みの場合は
-- 何も起きません（このファイルを2回実行しても、この行だけは安全です。
-- ※ただし create table の部分は2回目はエラーになるので、
-- 　ファイル全体は1回だけ実行してください）。
-- 2人目以降の管理者は、管理者ページの「管理者の管理」から追加します。

insert into public.admins (member_id, member_name)
values ('Junpei210', null)
on conflict (member_id) do nothing;

-- ============================================================
-- パート2（手順37）：minutes（議事録）に作成者の列を追加
-- ============================================================
-- イベント（手順27）と同じく、議事録にも「作った人」を記録できる
-- ようにします。作成者が記録されると、議事録の削除は
-- 「作成者本人と管理者だけ」ができるようになります（画面側の出し分け）。
-- if not exists が付いているので、間違えてこのパートだけ2回実行しても
-- エラーにはなりません。既にある議事録の行は、作成者が空（null）の
-- まま変わりません（＝作成者不明。削除ボタンは全員に出ます。
-- これは手順27の「昔のイベント」と同じ扱いです）。

alter table public.minutes
  add column if not exists created_by_member_id text;

alter table public.minutes
  add column if not exists created_by_member_name text;
