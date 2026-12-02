// 「管理者かどうか」を判定する共通部品（手順37）。
//
// 管理者は、データベースの admins テーブルに会員IDが登録されている
// 会員のことです。最初の管理者は supabase/phase6.sql で登録され、
// 2人目以降は管理者ページの「管理者の管理」から追加・削除します。
//
// 注意：このアプリのログインは簡易ログイン（会員IDと名前をブラウザに
// 覚えているだけ）で、本人確認の仕組みではありません。そのため、
// ここでの判定はすべて「画面の出し分け」に使うもので、データベース側は
// これまでどおり誰でも読み書きできる設定のままです。
//
// このファイルの関数は、渡された Supabase クライアントを使うだけなので、
// ブラウザ側の部品から同じように使えます（lib/members.ts と同じ作り）。

import type { SupabaseClient } from "@supabase/supabase-js";

// admins テーブルから、管理者の会員IDの一覧（Set）を取ってくる。
// 取得に失敗したときは空の Set を返す（＝誰も管理者として扱わない）。
// 失敗で画面全体を止めないための決まりで、管理者ページのように
// 「管理者でなければ中身を見せない」画面では、失敗＝管理者ではない、
// という安全側の扱いになる。
export async function fetchAdminIds(
  client: SupabaseClient
): Promise<Set<string>> {
  const { data, error } = await client.from("admins").select("member_id");
  if (error) {
    return new Set<string>();
  }
  const ids = new Set<string>();
  for (const row of data ?? []) {
    const id = row.member_id;
    if (typeof id === "string" && id !== "") {
      ids.add(id);
    }
  }
  return ids;
}

// 会員IDが管理者の一覧に含まれているかどうかを返す。
// 会員IDが無い（未ログイン）場合は、必ず false（管理者ではない）。
export function isAdminId(
  memberId: string | null | undefined,
  adminIds: Set<string>
): boolean {
  if (!memberId) return false;
  return adminIds.has(memberId);
}
