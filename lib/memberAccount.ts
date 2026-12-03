// 「会員アカウント（members テーブル）」を読み書きする共通部品（手順46）。
//
// 手順45までの簡易ログインは、「入力された会員ID・名前・回生を
// そのままブラウザ（localStorage）に覚える」だけでした。members
// テーブルは無かったので、入力された会員IDはどれも「新しい本人」
// として扱われ、会員IDを打ち間違えると、同じ人が2人目の別人として
// 記録されてしまいました（記録が分かれる・管理者のアカウント一覧
// （手順42）に同じ人が2行出る、などの問題が出ます）。
//
// 手順46からは、会員IDは先に members テーブルへ「アカウント登録」
// したものだけがログインに使えます：
//   - ログイン：会員IDだけを入力し、このテーブルに登録された
//     名前・回生でログインする（ブラウザに覚える形
//     { id, name, grade } は今までどおり）
//   - アカウント登録：会員ID・名前・回生を入力して、このテーブルに
//     1行作る。会員IDが主キーなので、同じIDは2つ作れない
//   - 名前・回生の変更：このテーブルの自分の行を書き換える
//     （過去の記録に残っている名前・回生は、その時点の控えなので
//      書き換えません）
//
// ログインは今までどおり「名前をいちいち打ち込む手間を省くための
// 便利機能」で、パスワードによる本人確認は行いません
// （Supabase Auth も使いません）。
//
// このファイルの関数は、渡された Supabase クライアントを使うだけ
// なので、ブラウザ側の部品から使えます（lib/members.ts と同じ作り）。

import type { SupabaseClient } from "@supabase/supabase-js";

export type MemberAccount = {
  // 会員ID
  id: string;
  // 登録された名前
  name: string;
  // 回生（1・2・3）。登録が無ければ null（不明）。
  grade: number | null;
};

// 回生の値として使えるもの（1・2・3の整数）だけを取り出す。
// それ以外は null（不明）にする（lib/members.ts と同じ決まり）。
function toGrade(value: unknown): number | null {
  return value === 1 || value === 2 || value === 3 ? value : null;
}

export type FetchMemberResult =
  | { status: "found"; member: MemberAccount }
  | { status: "not_found" }
  // members テーブル自体が読めなかった場合（phase9.sql 未実行など）。
  // 「未登録」と区別して返すのは、案内文を正しく出すためです。
  | { status: "error"; message: string };

// 会員IDで members テーブルを検索する。ログインのときに使う。
export async function fetchMemberById(
  client: SupabaseClient,
  id: string
): Promise<FetchMemberResult> {
  const { data, error } = await client
    .from("members")
    .select("member_id, name, grade")
    .eq("member_id", id)
    .maybeSingle();
  if (error) {
    return { status: "error", message: error.message };
  }
  if (!data) {
    return { status: "not_found" };
  }
  return {
    status: "found",
    member: {
      id: data.member_id as string,
      name: data.name as string,
      grade: toGrade(data.grade),
    },
  };
}

export type RegisterMemberResult =
  | { ok: true; member: MemberAccount }
  // 会員IDがすでに使われている
  | { ok: false; reason: "taken"; message: string }
  // それ以外の失敗（phase9.sql 未実行など）
  | { ok: false; reason: "error"; message: string };

// アカウント登録：members テーブルに1行作る。
// 先に同じ会員IDが無いか確認し、あれば「使用済み」として返す。
// 確認と登録の間に割り込まれることは、このアプリの使い方では
// 想定しませんが、主キーの一意制約違反（エラーコード 23505）が
// 返ってきた場合も「使用済み」として扱います。
export async function registerMember(
  client: SupabaseClient,
  input: { id: string; name: string; grade: number | null }
): Promise<RegisterMemberResult> {
  const existing = await fetchMemberById(client, input.id);
  if (existing.status === "found") {
    return {
      ok: false,
      reason: "taken",
      message: "このIDは既に登録されています",
    };
  }
  if (existing.status === "error") {
    return { ok: false, reason: "error", message: existing.message };
  }

  const { error } = await client.from("members").insert({
    member_id: input.id,
    name: input.name,
    grade: input.grade,
  });
  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        reason: "taken",
        message: "このIDは既に登録されています",
      };
    }
    return { ok: false, reason: "error", message: error.message };
  }

  return {
    ok: true,
    member: { id: input.id, name: input.name, grade: toGrade(input.grade) },
  };
}

export type UpdateMemberProfileResult =
  | { ok: true }
  | { ok: false; message: string };

// 名前・回生の変更：members テーブルの自分の行を書き換える。
// 過去の記録（参加登録・出席・シフトなど）に残っている名前・回生は
// 「その時点の控え」なので、ここでは書き換えません。
export async function updateMemberProfile(
  client: SupabaseClient,
  input: { id: string; name: string; grade: number | null }
): Promise<UpdateMemberProfileResult> {
  const { error } = await client
    .from("members")
    .update({ name: input.name, grade: input.grade })
    .eq("member_id", input.id);
  if (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true };
}
