-- circle-manager 第8段階（手順44）用のSQL
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- 注意：このプロジェクトは開発段階で「安全性は求めない」方針のため、
-- 閲覧・登録・変更・削除を全員に許可する開発用の緩い設定（using (true) /
-- with check (true)）にしています。公開・運用を始めるときは、
-- ログインした本人だけが操作できる設定に見直してください。
-- 誰が作ったか・誰が更新したかは記録しますが、削除できる人の
-- 出し分け（作成者と管理者だけ）は、アプリの画面側で行っています
-- （データベース側では誰でも読み書きできる設定のままです）。
--
-- このファイルの内容：
--   パート1（手順44）：work_note_weeks（作業ノートの「週」）テーブルの作成
--   パート2（手順44）：work_note_entries（班ごとのノート）テーブルの作成

-- ============================================================
-- パート1（手順44）：work_note_weeks（作業ノートの「週」）テーブル
-- ============================================================
-- 定例会の前に作る「作業ノートの週」です。1行が1回分の定例会に
-- 対応し、「いつの定例会か（meeting_date）」と「提出の締め切り
-- （deadline）」を持ちます。各班のノートそのものは、パート2の
-- work_note_entries に週への参照（week_id）付きで入ります。
--
-- 締め切りを過ぎてもノートは編集できる決まりなので、deadline は
-- 「締め切りを過ぎたかどうか」を画面に表示するためだけに使い、
-- データベース側で保存を止めることはしません。
--
-- 作成者（created_by_member_id / created_by_member_name /
-- created_by_member_grade）は、議事録（手順37・38）と同じ形で記録
-- します。作成者が記録されると、その週の削除は「作成者本人と
-- 管理者だけ」ができるようになります（画面側の出し分け）。
-- 週を削除すると、その週の班ノートも on delete cascade で
-- 一緒に消えます。

create table public.work_note_weeks (
  id bigint generated always as identity primary key,
  meeting_date date not null,
  deadline timestamptz not null,
  created_by_member_id text,
  created_by_member_name text,
  created_by_member_grade integer,
  created_at timestamptz not null default now()
);

alter table public.work_note_weeks enable row level security;

grant select, insert, update, delete on table public.work_note_weeks to anon, authenticated;

create policy "work_note_weeks can be viewed"
on public.work_note_weeks
for select
to anon, authenticated
using (true);

create policy "work_note_weeks can be created"
on public.work_note_weeks
for insert
to anon, authenticated
with check (true);

create policy "work_note_weeks can be updated"
on public.work_note_weeks
for update
to anon, authenticated
using (true)
with check (true);

create policy "work_note_weeks can be deleted"
on public.work_note_weeks
for delete
to anon, authenticated
using (true);

-- ============================================================
-- パート2（手順44）：work_note_entries（班ごとのノート）テーブル
-- ============================================================
-- 1行が「ある週のある班のノート」です。どの週か（week_id）と、
-- どの班か（team）で1件が決まります。
-- unique (week_id, team) で、同じ週に同じ班のノートが2件できて
-- しまうことを防いでいます（保存は「無ければ作る・あれば更新」の
-- 形で行います）。
--
-- 作成者（created_by_*）は最初にノートを作った人、更新者
-- （updated_by_*）は最後に保存した人です。作成者は最初の保存の
-- ときだけ記録し、保存のたびに updated_by と updated_at を
-- 書き換えます（アプリ側で処理します）。
-- 作成者・更新者の回生（*_member_grade）は、議事録（手順38）と
-- 同じく 1・2・3 の整数で、無ければ null（不明）です。
-- 班ノートの削除は「作成者本人と管理者だけ」ができます
-- （画面側の出し分け。議事録の手順37と同じ決まりです）。

create table public.work_note_entries (
  id bigint generated always as identity primary key,
  week_id bigint not null references public.work_note_weeks(id) on delete cascade,
  team text not null,
  content text not null default '',
  created_by_member_id text,
  created_by_member_name text,
  created_by_member_grade integer,
  updated_by_member_id text,
  updated_by_member_name text,
  updated_by_member_grade integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (week_id, team)
);

alter table public.work_note_entries enable row level security;

grant select, insert, update, delete on table public.work_note_entries to anon, authenticated;

create policy "work_note_entries can be viewed"
on public.work_note_entries
for select
to anon, authenticated
using (true);

create policy "work_note_entries can be created"
on public.work_note_entries
for insert
to anon, authenticated
with check (true);

create policy "work_note_entries can be updated"
on public.work_note_entries
for update
to anon, authenticated
using (true)
with check (true);

create policy "work_note_entries can be deleted"
on public.work_note_entries
for delete
to anon, authenticated
using (true);
