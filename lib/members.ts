// 「このアプリの会員全体」の一覧を作る共通部品（手順34で新設、手順48で改訂）。
//
// 手順48での変更：
// 未回答者・未出席者を数えるときの「全体」は、手順46で作った
// members（会員アカウント）テーブルの全員になりました。
// 名前・回生も、登録されている値（members の name / grade）を
// そのまま使います。アカウント登録をした会員は、アプリの中で
// 一度も記録を残していなくても「全体」に含まれます
// （＝未回答者・未出席者として数えられます）。
//
// 手順34〜47までの「全体」は、members テーブルが無かったため、
// 次の記録から組み立てていました：
//   1. participations（参加登録）に出てきた会員
//   2. attendances（定例会の出席）に出てきた会員
//   3. events の作成者として記録された会員
// その方式では「一度も記録がない人は全体に現れない」という限界が
// ありましたが、手順46で会員が登録制になったので、その限界は
// 解消されています（手順47の登録アカウント一覧と同じ考え方です）。
//
// 取得に失敗した場合（members テーブルが無い＝phase9.sql 未実行
// など）は、黙って記録ベースの組み立てに戻すことはしません。
// 戻り値の error に失敗内容を入れて返すので、呼び出した画面側は
// それをエラーメッセージとして表示してください
// （手順47の fetchAllAccounts の membersError と同じ方針）。
//
// このファイルの関数は、渡された Supabase クライアントを使うだけ
// なので、サーバー側（管理者ページ）でもブラウザ側（詳細ページの
// 部品）でも同じように使えます。

import type { SupabaseClient } from "@supabase/supabase-js";

export type KnownMember = {
  id: string;
  name: string;
  // 回生（1・2・3）。登録されていなければ null。
  grade: number | null;
};

export type KnownMembersResult = {
  // 登録されている会員の一覧（名前順）。取得に失敗したときは空。
  members: KnownMember[];
  // 取得に失敗したときの内容（Supabase のエラーメッセージ）。
  // 成功したときは null。
  error: string | null;
};

// 回生の値として使えるもの（1・2・3の整数）だけを取り出す。
// それ以外（null・文字列・範囲外の数など）は null（不明）にする。
function toGrade(value: unknown): number | null {
  return value === 1 || value === 2 || value === 3 ? value : null;
}

// 登録されている会員の一覧を、名前順で返す（手順48）。
// 土台は members（会員アカウント）テーブルの全行で、名前・回生は
// 登録値を使います。
export async function fetchKnownMembers(
  client: SupabaseClient
): Promise<KnownMembersResult> {
  const { data, error } = await client
    .from("members")
    .select("member_id, name, grade");
  if (error) {
    return { members: [], error: error.message };
  }

  const members: KnownMember[] = [];
  for (const row of data ?? []) {
    const id = row.member_id as unknown;
    if (typeof id !== "string" || id === "") continue;
    const name = row.name as unknown;
    members.push({
      id,
      name: typeof name === "string" && name !== "" ? name : id,
      grade: toGrade(row.grade as unknown),
    });
  }
  members.sort((a, b) => a.name.localeCompare(b.name, "ja"));
  return { members, error: null };
}

// 「全体」から「回答済みの会員IDの集まり」を引いた残り＝未回答者を返す。
export function unansweredMembers(
  universe: KnownMember[],
  answeredMemberIds: Iterable<string>
): KnownMember[] {
  const answered = new Set(answeredMemberIds);
  return universe.filter((m) => !answered.has(m.id));
}
