-- circle-manager 第2段階（手順19〜24）用のSQL
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- 注意：このプロジェクトは開発段階で「安全性は求めない」方針のため、
-- 閲覧・登録・変更・削除を全員に許可する開発用の緩い設定（using (true) /
-- with check (true)）にしています。公開・運用を始めるときは、
-- ログインした本人だけが操作できる設定に見直してください。
--
-- このファイルの内容：
--   パート1（手順19）：events の変更・削除、participations の変更を許可する
--   パート2（手順21）：shifts（シフト）テーブルの作成
--   パート3（手順23）：attendance_sessions / attendances（出席管理）テーブルの作成
--   パート4（手順24）：minutes（議事録）テーブルの作成

-- ============================================================
-- パート1（手順19）：イベントの編集・削除、参加内容の編集を許可する
-- ============================================================
-- events テーブルは、これまで閲覧（select）と登録（insert）だけが
-- 許可されていました。編集画面では update、削除ボタンでは delete が
-- 必要になるため、その2つを許可します。

grant update, delete on table public.events to anon, authenticated;

create policy "events can be updated"
on public.events
for update
to anon, authenticated
using (true)
with check (true);

create policy "events can be deleted"
on public.events
for delete
to anon, authenticated
using (true);

-- participations テーブルも、参加内容の編集で update が必要になります。

grant update on table public.participations to anon, authenticated;

create policy "participations can be updated"
on public.participations
for update
to anon, authenticated
using (true)
with check (true);

-- ============================================================
-- パート2（手順21）：shifts（シフト）テーブル
-- ============================================================
-- 1件のシフトは「どのイベントの、どの役割を、どの時間帯に、誰が担当するか」です。
-- status は 'confirmed'（確定）と 'draft'（自動作成された下書き＝AI案）の2種類です。
-- member_id / member_name が空（null）のシフトは「担当者が未定」です。
-- events を削除すると、そのイベントのシフトも on delete cascade で一緒に消えます。

create table public.shifts (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  role text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  member_id text,
  member_name text,
  status text not null default 'confirmed',
  created_at timestamptz not null default now()
);

alter table public.shifts enable row level security;

grant select, insert, update, delete on table public.shifts to anon, authenticated;

create policy "shifts can be viewed"
on public.shifts
for select
to anon, authenticated
using (true);

create policy "shifts can be created"
on public.shifts
for insert
to anon, authenticated
with check (true);

create policy "shifts can be updated"
on public.shifts
for update
to anon, authenticated
using (true)
with check (true);

create policy "shifts can be deleted"
on public.shifts
for delete
to anon, authenticated
using (true);

-- ============================================================
-- パート3（手順23）：定例会の出席管理テーブル
-- ============================================================
-- attendance_sessions は「出席を取る会」です。主催者が決めた password を
-- 記録します（開発段階の方針のため、パスワードはそのまま保存されます）。
-- attendances は「誰がその会に出席したか」です。
-- unique (session_id, member_id) で、同じ人が同じ会に二重に出席登録
-- できないようにしています。

create table public.attendance_sessions (
  id bigint generated always as identity primary key,
  title text not null,
  password text not null,
  held_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.attendances (
  id bigint generated always as identity primary key,
  session_id bigint not null references public.attendance_sessions(id) on delete cascade,
  member_id text not null,
  member_name text not null,
  created_at timestamptz not null default now(),
  unique (session_id, member_id)
);

alter table public.attendance_sessions enable row level security;
alter table public.attendances enable row level security;

grant select, insert, delete on table public.attendance_sessions to anon, authenticated;
grant select, insert, delete on table public.attendances to anon, authenticated;

create policy "attendance_sessions can be viewed"
on public.attendance_sessions
for select
to anon, authenticated
using (true);

create policy "attendance_sessions can be created"
on public.attendance_sessions
for insert
to anon, authenticated
with check (true);

create policy "attendance_sessions can be deleted"
on public.attendance_sessions
for delete
to anon, authenticated
using (true);

create policy "attendances can be viewed"
on public.attendances
for select
to anon, authenticated
using (true);

create policy "attendances can be created"
on public.attendances
for insert
to anon, authenticated
with check (true);

create policy "attendances can be deleted"
on public.attendances
for delete
to anon, authenticated
using (true);

-- ============================================================
-- パート4（手順24）：minutes（議事録）テーブル
-- ============================================================
-- 1件の議事録は「タイトル、会議の日付、本文（content）」です。
-- 保存するたびに updated_at（最終更新日時）をアプリ側で新しい値に書き換えます。

create table public.minutes (
  id bigint generated always as identity primary key,
  title text not null,
  meeting_date date,
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.minutes enable row level security;

grant select, insert, update, delete on table public.minutes to anon, authenticated;

create policy "minutes can be viewed"
on public.minutes
for select
to anon, authenticated
using (true);

create policy "minutes can be created"
on public.minutes
for insert
to anon, authenticated
with check (true);

create policy "minutes can be updated"
on public.minutes
for update
to anon, authenticated
using (true)
with check (true);

create policy "minutes can be deleted"
on public.minutes
for delete
to anon, authenticated
using (true);
