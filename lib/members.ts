// 「このアプリが知っている会員」の一覧を作る共通部品（手順34）。
//
// このアプリには members（会員）テーブルがありません。会員は、
// 簡易ログインで「会員IDと名前」をブラウザに覚えているだけです。
// そのため「サークルにいる人全員」の正確な名簿はアプリ側に存在せず、
// 未回答者を数えるときの「全体」は、次の記録から組み立てるしかありません：
//
//   1. participations（参加登録）に出てきた会員
//   2. attendances（定例会の出席）に出てきた会員
//   3. events の作成者として記録された会員
//
// 注意：アプリの中で一度も記録を残したことがない会員は、この一覧には
// 現れません（＝未回答者としても数えられません）。これは、このアプリの
// 仕組み上の限界として、そのまま受け入れています。
//
// このファイルの関数は、渡された Supabase クライアントを使うだけなので、
// サーバー側（管理者ページ）でもブラウザ側（詳細ページの部品）でも
// 同じように使えます。

import type { SupabaseClient } from "@supabase/supabase-js";

export type KnownMember = {
  id: string;
  name: string;
};

// アプリが知っている会員の一覧を、名前順で返す。
// どれか1つのテーブルの取得に失敗しても、残りから作れた分だけ返す
// （テーブルが無い環境でも画面全体を止めないため）。
export async function fetchKnownMembers(
  client: SupabaseClient
): Promise<KnownMember[]> {
  const [participations, attendances, events] = await Promise.all([
    client.from("participations").select("member_id, member_name"),
    client.from("attendances").select("member_id, member_name"),
    client
      .from("events")
      .select("created_by_member_id, created_by_member_name"),
  ]);

  // 会員IDをキーにして、最初に見つけた名前を採用する
  const byId = new Map<string, string>();
  const add = (id: unknown, name: unknown) => {
    if (typeof id !== "string" || id === "") return;
    if (byId.has(id)) return;
    byId.set(id, typeof name === "string" && name !== "" ? name : id);
  };

  for (const row of participations.data ?? []) {
    add(row.member_id, row.member_name);
  }
  for (const row of attendances.data ?? []) {
    add(row.member_id, row.member_name);
  }
  for (const row of events.data ?? []) {
    add(row.created_by_member_id, row.created_by_member_name);
  }

  return [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

// 「全体」から「回答済みの会員IDの集まり」を引いた残り＝未回答者を返す。
export function unansweredMembers(
  universe: KnownMember[],
  answeredMemberIds: Iterable<string>
): KnownMember[] {
  const answered = new Set(answeredMemberIds);
  return universe.filter((m) => !answered.has(m.id));
}
