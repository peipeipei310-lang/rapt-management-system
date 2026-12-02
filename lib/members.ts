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
// 手順38で、各会員に「回生（学年）」も持たせるようにしました。
// participations と attendances には回生の列（member_grade）があるので、
// その人の記録のどれかに回生が入っていれば、最初に見つけた回生を
// その人の回生として採用します。どの記録にも回生が無ければ null
// （＝回生不明）です。events の作成者には回生の列が無いので、
// 作成者としてだけ知られている人の回生は不明のままです。
//
// このファイルの関数は、渡された Supabase クライアントを使うだけなので、
// サーバー側（管理者ページ）でもブラウザ側（詳細ページの部品）でも
// 同じように使えます。

import type { SupabaseClient } from "@supabase/supabase-js";

export type KnownMember = {
  id: string;
  name: string;
  // 回生（1・2・3）。分からなければ null。
  grade: number | null;
};

// 回生の値として使えるもの（1・2・3の整数）だけを取り出す。
// それ以外（null・文字列・範囲外の数など）は null（不明）にする。
function toGrade(value: unknown): number | null {
  return value === 1 || value === 2 || value === 3 ? value : null;
}

// テーブルから「会員ID・名前・回生」の行を取ってくる。
// 回生の列が無い環境（phase7.sql 未実行）では列ありの取得がエラーに
// なるので、その場合は回生なしで取り直す（会員そのものは拾えるように）。
async function fetchMemberRows(
  client: SupabaseClient,
  table: "participations" | "attendances"
): Promise<{ member_id: unknown; member_name: unknown; member_grade?: unknown }[]> {
  const withGrade = await client
    .from(table)
    .select("member_id, member_name, member_grade");
  if (!withGrade.error) {
    return withGrade.data ?? [];
  }
  const withoutGrade = await client
    .from(table)
    .select("member_id, member_name");
  return withoutGrade.data ?? [];
}

// アプリが知っている会員の一覧を、名前順で返す。
// どれか1つのテーブルの取得に失敗しても、残りから作れた分だけ返す
// （テーブルが無い環境でも画面全体を止めないため）。
export async function fetchKnownMembers(
  client: SupabaseClient
): Promise<KnownMember[]> {
  const [participationRows, attendanceRows, events] = await Promise.all([
    fetchMemberRows(client, "participations"),
    fetchMemberRows(client, "attendances"),
    client
      .from("events")
      .select("created_by_member_id, created_by_member_name"),
  ]);

  // 会員IDをキーにして組み立てる。名前は最初に見つけたものを採用し、
  // 回生は「最初に見つけた、空でないもの」を採用する。
  const byId = new Map<string, KnownMember>();
  const add = (id: unknown, name: unknown, gradeValue: unknown) => {
    if (typeof id !== "string" || id === "") return;
    const grade = toGrade(gradeValue);
    const existing = byId.get(id);
    if (existing) {
      if (existing.grade === null && grade !== null) {
        existing.grade = grade;
      }
      return;
    }
    byId.set(id, {
      id,
      name: typeof name === "string" && name !== "" ? name : id,
      grade,
    });
  };

  for (const row of participationRows) {
    add(row.member_id, row.member_name, row.member_grade);
  }
  for (const row of attendanceRows) {
    add(row.member_id, row.member_name, row.member_grade);
  }
  for (const row of events.data ?? []) {
    add(row.created_by_member_id, row.created_by_member_name, null);
  }

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

// 「全体」から「回答済みの会員IDの集まり」を引いた残り＝未回答者を返す。
export function unansweredMembers(
  universe: KnownMember[],
  answeredMemberIds: Iterable<string>
): KnownMember[] {
  const answered = new Set(answeredMemberIds);
  return universe.filter((m) => !answered.has(m.id));
}
