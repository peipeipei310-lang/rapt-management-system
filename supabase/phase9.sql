-- circle-manager 第9段階（手順46）用のSQL
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- 注意：このプロジェクトは開発段階で「安全性は求めない」方針のため、
-- 閲覧・登録・変更・削除を全員に許可する開発用の緩い設定（using (true) /
-- with check (true)）にしています。公開・運用を始めるときは、
-- ログインした本人だけが操作できる設定に見直してください。
-- ログインは今までどおり「名前をいちいち打ち込む手間を省くための
-- 便利機能」で、本人確認（パスワードなど）は行いません。
-- ただし今回から、会員IDは「アカウント登録」で先に登録したもの
-- だけがログインに使えるようになります（手順46）。
--
-- このファイルの内容：
--   パート1（手順46）：members（会員アカウント）テーブルの作成
--   パート2（手順46）：今までの記録に出てきた会員を members へ
--                      自動で取り込む（既存会員の登録）
--
-- ============================================================
-- パート1（手順46）：members（会員アカウント）テーブル
-- ============================================================
-- 1行が「会員アカウント1つ」です。会員ID（member_id）が主キー
-- （primary key）なので、同じ会員IDのアカウントは2つ作れません。
-- これが今回の肝で、今までの簡易ログインは「入力された会員ID・
-- 名前・回生をそのままブラウザに覚える」だけだったため、会員IDを
-- 打ち間違えると、同じ人が2人目の別人として記録されてしまい、
-- 記録が分かれたり、管理者のアカウント一覧（手順42）に同じ人が
-- 2行出たりしていました。
-- 今回からは、先にこのテーブルへ「アカウント登録」した会員ID
-- だけがログインに使えます。ログインのときは会員IDだけを入力し、
-- 名前と回生はこのテーブルに登録されたものが使われます
-- （ブラウザに覚える形 { id, name, grade } は今までどおりです）。
-- grade（回生）は 1・2・3 の整数で、空（null）は「不明」です。
-- パスワードの列はありません（便利機能としてのログインなので、
-- 本人確認はしない、という方針は手順46でも変わりません）。

create table public.members (
  member_id text primary key,
  name text not null,
  grade integer,
  created_at timestamptz not null default now()
);

alter table public.members enable row level security;

grant select, insert, update, delete on table public.members to anon, authenticated;

create policy "members can be viewed"
on public.members
for select
to anon, authenticated
using (true);

create policy "members can be created"
on public.members
for insert
to anon, authenticated
with check (true);

create policy "members can be updated"
on public.members
for update
to anon, authenticated
using (true)
with check (true);

create policy "members can be deleted"
on public.members
for delete
to anon, authenticated
using (true);

-- ============================================================
-- パート2（手順46）：既存会員の自動取り込み
-- ============================================================
-- 今までの記録（参加登録・出席・シフト・議事録の作成者・イベントの
-- 作成者・出席の会の作成者・管理者）に出てきた会員IDを、members へ
-- 先に登録しておきます。これにより、今までの会員は改めて
-- アカウント登録をしなくても、会員IDだけでログインできて、
-- 過去の記録とも同じ会員IDでつながったままになります。
--
-- 名前と回生は、記録ごとに食い違うことがあるので、次の決まりで
-- 1つに決めます（管理者のアカウント一覧＝手順42と同じ考え方です）：
--   - 調べる順番は「参加登録 → 出席 → シフト → 議事録の作成者 →
--     イベントの作成者 → 出席の会の作成者 → 管理者」
--   - 名前は「空でないもののうち、順番が早い記録のもの」
--   - 回生は「空でないもののうち、順番が早い記録のもの」
--     （名前と回生は、別々の記録から拾うことがあります）
--   - どの記録にも名前が無い会員（例：管理者としてだけ登録されて
--     いる Junpei210）は、名前の代わりに会員IDを入れておきます
--     （members の name は空にできないため。あとから本人が
--      「名前・回生を変更」で直せます）
-- 会員IDが空（null や空文字）の記録は取り込みません
-- （シフトの「担当者未定」の行などは会員ではありません）。
-- on conflict do nothing が付いているので、すでに members に
-- いる会員IDは上書きされません
-- （※ただし create table の部分は2回目はエラーになるので、
-- 　ファイル全体は1回だけ実行してください）。

insert into public.members (member_id, name, grade)
select
  identities.member_id,
  coalesce(
    (array_agg(identities.name
       order by (identities.name is null), identities.priority, identities.name))[1],
    identities.member_id
  ) as name,
  (array_agg(identities.grade
     order by (identities.grade is null), identities.priority, identities.grade))[1] as grade
from (
  select member_id, member_name as name, member_grade as grade, 1 as priority
  from public.participations
  union all
  select member_id, member_name, member_grade, 2
  from public.attendances
  union all
  select member_id, member_name, member_grade, 3
  from public.shifts
  union all
  select created_by_member_id, created_by_member_name, created_by_member_grade, 4
  from public.minutes
  union all
  select created_by_member_id, created_by_member_name, null, 5
  from public.events
  union all
  select created_by_member_id, created_by_member_name, null, 6
  from public.attendance_sessions
  union all
  select member_id, member_name, null, 7
  from public.admins
) as identities
where identities.member_id is not null
  and identities.member_id <> ''
group by identities.member_id
on conflict (member_id) do nothing;
