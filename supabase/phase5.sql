-- circle-manager 第5段階（手順35）用のSQL
-- Supabase の SQL Editor で1回だけ実行してください。
--
-- このファイルの内容：
--   event_roles（役割の候補）テーブルに required_count（必要人数）の
--   列を追加する、それだけです。新しいテーブルや許可の変更はありません。
--
-- required_count は「その役割に最低何人必要か」を表す数字です。
--   - 数字が入っている行：その役割の必要人数
--   - 空（null）の行：必要人数は未設定（イベント作成・編集画面で
--     「必要人数」を空のままにした場合）
-- イベント詳細ページの「役割の充足状況」では、確定済みシフトの人数と
-- この数字を比べて、「充足」か「不足 N人」かを表示します。
--
-- if not exists が付いているので、間違えて2回実行してもエラーに
-- なりません。既にある候補の行は、required_count が空（未設定）の
-- まま変わりません。

alter table public.event_roles
  add column if not exists required_count integer;
