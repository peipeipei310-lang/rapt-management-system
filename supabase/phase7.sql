-- circle-manager 第7段階（手順38）用のSQL
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- 注意：このプロジェクトは開発段階で「安全性は求めない」方針のため、
-- 閲覧・登録・削除を全員に許可する開発用の緩い設定（using (true) /
-- with check (true)）のままです。今回のSQLは列の追加だけなので、
-- 権限（ポリシー）の変更はありません。作成者かどうか・管理者かどうかの
-- 出し分けは、アプリの画面側で行っています。
--
-- このファイルの内容：
--   パート1（手順38）：attendance_sessions（会）に作成者の列を追加
--   パート2（手順38）：各テーブルに「回生（学年）」の列を追加

-- ============================================================
-- パート1（手順38）：attendance_sessions（会）に作成者の列を追加
-- ============================================================
-- 会を作った人を記録できるようにします。作成者が記録されると、
-- その会の「出席者・未出席者の一覧」は、作成者本人と管理者だけが
-- 見られるようになります（画面側の出し分け）。
-- if not exists が付いているので、間違えてこのパートだけ2回実行しても
-- エラーにはなりません。既にある会の行は、作成者が空（null）のまま
-- 変わりません（＝作成者不明。手順27・37と同じ決まりで、この場合は
-- 一覧は全員に見えるままになります）。

alter table public.attendance_sessions
  add column if not exists created_by_member_id text;

alter table public.attendance_sessions
  add column if not exists created_by_member_name text;

-- ============================================================
-- パート2（手順38）：「回生（学年）」の列を追加
-- ============================================================
-- ログインのときに選んだ回生（1回生・2回生・3回生）を、それぞれの
-- 記録にも一緒に保存できるようにします。回生があると、名前を回生ごと
-- の色で表示したり、出席記録の表で「回生が大きい順（3回生→2回生→
-- 1回生）」に並べたりできます。
--
-- 回生は integer（整数）で、1・2・3 のどれかです。
-- 空（null）は「回生が不明」という意味で、昔の記録や、ログインせずに
-- 入力した記録は null のままになります（あとから自動では埋まりません。
-- その人が次に記録を作ったときから、新しい記録にだけ回生が付きます）。
-- どの列も if not exists 付きなので、2回実行してもエラーになりません。

-- 参加登録（誰が・どのイベントに参加するか）
alter table public.participations
  add column if not exists member_grade integer;

-- 定例会の出席（誰が・どの会に出席したか）
alter table public.attendances
  add column if not exists member_grade integer;

-- シフト（誰が・どの役割を担当するか）
alter table public.shifts
  add column if not exists member_grade integer;

-- 議事録の作成者（誰がその議事録を作ったか。列自体は手順37で追加済みで、
-- ここではその「回生」だけを足します）
alter table public.minutes
  add column if not exists created_by_member_grade integer;
