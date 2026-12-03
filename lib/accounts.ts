// 「登録アカウント」の一覧と削除を行う共通部品（手順42）。
//
// 手順46で members（会員アカウント）テーブルができましたが、
// 「登録アカウント一覧」の作り方は手順42のまま変えていません：
// 会員IDが現れるすべての記録を集めて組み立てます。
// （members テーブルには「一度も記録を残していない登録だけの人」も
//  いますが、この一覧の対象は手順42どおり「記録に出てきた人」です。
//  アカウント削除のほうは、手順46で members の行の削除も
//  段階に加えました。下の deleteAccount のコメント参照。）
// 手順34の lib/members.ts（未回答者を数えるための
// 「全体」）とは目的が違うので、そちらには手を入れず、このファイルで
// 別に組み立てます。違いは次のとおりです：
//
//   lib/members.ts の「全体」：参加登録・出席・イベント作成者だけ
//     （＝未回答者を数えるための分母。意味を変えないため変更しない）
//   このファイルのアカウント：上記に加えて、シフトの担当者、
//     議事録の作成者、出席の「会」の作成者、管理者も含める
//     （アカウント削除で消し残しが出ないようにするため）
//
// どちらの一覧でも、一度も記録を残したことがない人は現れません
// （アプリの仕組み上の限界で、手順34と同じです）。
// シフトに「名前の手入力」だけで入った人（会員IDが無い担当者）は、
// アカウントではないので、この一覧には含めません。
//
// アカウントの削除は「記録を消す」のではなく、テーブルごとに
// 次のように処理します（詳しくは deleteAccount のコメント参照）：
//   - 参加登録・出席記録：行そのものを削除する
//   - シフト：行は残し、担当者だけを空（未定）に戻す
//   - イベント・議事録・出席の会：行は残し、作成者だけを空にする
//   - 管理者：行を削除する（管理者権限が外れる）
//   - 会員アカウント（members）：行を削除する（手順46で追加。
//     消さないと、その会員IDでまたログインできてしまうため）
//
// このファイルの関数は、渡された Supabase クライアントを使うだけ
// なので、ブラウザ側の部品から使えます（lib/members.ts と同じ作り）。

import type { SupabaseClient } from "@supabase/supabase-js";
import { compareGradeDesc } from "@/lib/grade";

export type Account = {
  // 会員ID（簡易ログインで使うID）
  id: string;
  // 名前。名前がどの記録にも無ければ会員IDで表示する。
  name: string;
  // 回生（1・2・3）。どの記録にも無ければ null（不明）。
  grade: number | null;
  // 参加登録の件数
  participationCount: number;
  // 出席記録の件数
  attendanceCount: number;
  // 管理者かどうか
  isAdmin: boolean;
};

// 回生の値として使えるもの（1・2・3の整数）だけを取り出す。
// それ以外は null（不明）にする（lib/members.ts と同じ決まり）。
function toGrade(value: unknown): number | null {
  return value === 1 || value === 2 || value === 3 ? value : null;
}

type IdentityRow = {
  id: unknown;
  name: unknown;
  grade?: unknown;
};

// 回生の列があるテーブルから「会員ID・名前・回生」の行を取ってくる。
// 回生の列が無い環境（phase7.sql 未実行）では列ありの取得がエラーに
// なるので、その場合は回生なしで取り直す（lib/members.ts と同じ配慮）。
// 2回とも失敗したら空の配列を返す（失敗した分は一覧から漏れるが、
// 画面全体は止めない。lib/members.ts と同じ方針）。
async function fetchIdentityRows(
  client: SupabaseClient,
  table: "participations" | "attendances" | "shifts" | "minutes",
  idColumn: "member_id" | "created_by_member_id",
  nameColumn: "member_name" | "created_by_member_name",
  gradeColumn: "member_grade" | "created_by_member_grade"
): Promise<IdentityRow[]> {
  const withGrade = await client
    .from(table)
    .select(`${idColumn}, ${nameColumn}, ${gradeColumn}`);
  if (!withGrade.error) {
    return (withGrade.data ?? []).map((row) => ({
      id: row[idColumn as keyof typeof row],
      name: row[nameColumn as keyof typeof row],
      grade: row[gradeColumn as keyof typeof row],
    }));
  }
  const withoutGrade = await client
    .from(table)
    .select(`${idColumn}, ${nameColumn}`);
  if (withoutGrade.error) {
    return [];
  }
  return (withoutGrade.data ?? []).map((row) => ({
    id: row[idColumn as keyof typeof row],
    name: row[nameColumn as keyof typeof row],
  }));
}

// 回生の列が無いテーブル（events・attendance_sessions・admins）から
// 「会員ID・名前」の行を取ってくる。取得に失敗したら空の配列を返す。
async function fetchPlainIdentityRows(
  client: SupabaseClient,
  table: "events" | "attendance_sessions" | "admins",
  idColumn: "created_by_member_id" | "member_id",
  nameColumn: "created_by_member_name" | "member_name"
): Promise<IdentityRow[]> {
  const { data, error } = await client
    .from(table)
    .select(`${idColumn}, ${nameColumn}`);
  if (error) {
    return [];
  }
  return (data ?? []).map((row) => ({
    id: row[idColumn as keyof typeof row],
    name: row[nameColumn as keyof typeof row],
  }));
}

// 登録アカウントの一覧を、「回生が大きい順 → 名前順」で返す。
// 名前と回生は、記録を次の順に調べ、最初に見つけたものを採用する：
// 参加登録 → 出席 → シフト → 議事録 → イベント → 出席の会 → 管理者。
// （参加登録と出席は、本人がログインして残した記録なので優先する。
//  回生が記録ごとに違う場合は、この順で最初に見つけた回生になる。）
export async function fetchAllAccounts(
  client: SupabaseClient
): Promise<Account[]> {
  const [
    participationRows,
    attendanceRows,
    shiftRows,
    minuteRows,
    eventRows,
    sessionRows,
    adminRows,
  ] = await Promise.all([
    fetchIdentityRows(
      client,
      "participations",
      "member_id",
      "member_name",
      "member_grade"
    ),
    fetchIdentityRows(
      client,
      "attendances",
      "member_id",
      "member_name",
      "member_grade"
    ),
    fetchIdentityRows(client, "shifts", "member_id", "member_name", "member_grade"),
    fetchIdentityRows(
      client,
      "minutes",
      "created_by_member_id",
      "created_by_member_name",
      "created_by_member_grade"
    ),
    fetchPlainIdentityRows(
      client,
      "events",
      "created_by_member_id",
      "created_by_member_name"
    ),
    fetchPlainIdentityRows(
      client,
      "attendance_sessions",
      "created_by_member_id",
      "created_by_member_name"
    ),
    fetchPlainIdentityRows(client, "admins", "member_id", "member_name"),
  ]);

  const byId = new Map<string, Account>();
  const ensure = (id: unknown): Account | null => {
    if (typeof id !== "string" || id === "") return null;
    const existing = byId.get(id);
    if (existing) return existing;
    const created: Account = {
      id,
      name: id,
      grade: null,
      participationCount: 0,
      attendanceCount: 0,
      isAdmin: false,
    };
    byId.set(id, created);
    return created;
  };
  // 名前は「最初に見つけた、空でないもの」、回生は「最初に見つけた、
  // 空でないもの」を採用する（lib/members.ts と同じ決まり）。
  const addIdentity = (row: IdentityRow) => {
    const account = ensure(row.id);
    if (!account) return;
    if (
      account.name === account.id &&
      typeof row.name === "string" &&
      row.name !== ""
    ) {
      account.name = row.name;
    }
    if (account.grade === null) {
      account.grade = toGrade(row.grade);
    }
  };

  for (const row of participationRows) {
    addIdentity(row);
    const account = ensure(row.id);
    if (account) account.participationCount += 1;
  }
  for (const row of attendanceRows) {
    addIdentity(row);
    const account = ensure(row.id);
    if (account) account.attendanceCount += 1;
  }
  for (const row of shiftRows) addIdentity(row);
  for (const row of minuteRows) addIdentity(row);
  for (const row of eventRows) addIdentity(row);
  for (const row of sessionRows) addIdentity(row);
  for (const row of adminRows) {
    addIdentity(row);
    const account = ensure(row.id);
    if (account) account.isAdmin = true;
  }

  return [...byId.values()].sort(compareGradeDesc);
}

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; step: string; message: string };

// アカウントを削除する。手順は固定で、途中で失敗したら、その段階の
// 名前とエラーを返して止まる（呼び出し側は「全部消えた」とは
// 表示しないこと）。すでに終わった段階は元に戻らないので、失敗時は
// 「どこまで進んだか」が分かるよう、段階名を必ず返す。
//
// 段階ごとの処理と理由：
//   1. 参加登録（participations）：行を削除する。
//      残すと未回答者の「全体」やアカウント一覧に残り続けるため。
//   2. 出席記録（attendances）：行を削除する。理由は参加登録と同じ。
//   3. シフト（shifts）：行は残し、担当者（member_id・member_name・
//      member_grade）だけを空に戻す。シフトの枠（時間と役割）自体は
//      イベントの予定なので、担当者だけを「未定」に戻す。
//      status（下書き／確定）はそのまま。役割の充足状況は「担当者が
//      決まっている確定済みシフト」だけを数えるので、担当が空に
//      なれば数えられなくなり、整合性は保たれる。
//   4. イベント（events）：行は残し、作成者だけを空にする。
//      作成者が空のイベントは「作成者不明の昔のイベント」として
//      全員が扱える決まり（手順27）なので、イベント自体は残る。
//   5. 議事録（minutes）：行は残し、作成者だけを空にする。
//      理由はイベントと同じ（手順37の決まり）。
//   6. 出席の会（attendance_sessions）：行は残し、作成者だけを
//      空にする。理由はイベントと同じ（手順38の決まり）。
//   7. 管理者（admins）：行を削除する（管理者権限が外れる）。
//   8. 会員アカウント（members）：行を削除する（手順46で追加）。
//      残っていると、その会員IDでまたログインできてしまう。
//      削除後は、同じ会員IDでも「未登録」として扱われ、
//      アカウント登録から作り直すことができる。
export async function deleteAccount(
  client: SupabaseClient,
  memberId: string
): Promise<DeleteAccountResult> {
  const fail = (step: string, message: string): DeleteAccountResult => ({
    ok: false,
    step,
    message,
  });

  // 1. 参加登録の削除
  {
    const { error } = await client
      .from("participations")
      .delete()
      .eq("member_id", memberId);
    if (error) return fail("参加登録の削除", error.message);
  }

  // 2. 出席記録の削除
  {
    const { error } = await client
      .from("attendances")
      .delete()
      .eq("member_id", memberId);
    if (error) return fail("出席記録の削除", error.message);
  }

  // 3. シフトの担当解除（行は残す）
  {
    let { error } = await client
      .from("shifts")
      .update({ member_id: null, member_name: null, member_grade: null })
      .eq("member_id", memberId);
    if (error) {
      // 回生の列が無い環境（phase7.sql 未実行）では、回生なしでやり直す
      ({ error } = await client
        .from("shifts")
        .update({ member_id: null, member_name: null })
        .eq("member_id", memberId));
    }
    if (error) return fail("シフトの担当解除", error.message);
  }

  // 4. イベントの作成者を空にする（行は残す。events に回生の列は無い）
  {
    const { error } = await client
      .from("events")
      .update({ created_by_member_id: null, created_by_member_name: null })
      .eq("created_by_member_id", memberId);
    if (error) return fail("イベントの作成者情報の削除", error.message);
  }

  // 5. 議事録の作成者を空にする（行は残す）
  {
    let { error } = await client
      .from("minutes")
      .update({
        created_by_member_id: null,
        created_by_member_name: null,
        created_by_member_grade: null,
      })
      .eq("created_by_member_id", memberId);
    if (error) {
      // 回生の列が無い環境（phase7.sql 未実行）では、回生なしでやり直す
      ({ error } = await client
        .from("minutes")
        .update({
          created_by_member_id: null,
          created_by_member_name: null,
        })
        .eq("created_by_member_id", memberId));
    }
    if (error) return fail("議事録の作成者情報の削除", error.message);
  }

  // 6. 出席の会の作成者を空にする（行は残す。回生の列は無い）
  {
    const { error } = await client
      .from("attendance_sessions")
      .update({ created_by_member_id: null, created_by_member_name: null })
      .eq("created_by_member_id", memberId);
    if (error) return fail("出席の会の作成者情報の削除", error.message);
  }

  // 7. 管理者登録の削除
  {
    const { error } = await client
      .from("admins")
      .delete()
      .eq("member_id", memberId);
    if (error) return fail("管理者登録の削除", error.message);
  }

  // 8. 会員アカウント（members）の削除（手順46）
  {
    const { error } = await client
      .from("members")
      .delete()
      .eq("member_id", memberId);
    if (error) return fail("会員アカウントの削除", error.message);
  }

  return { ok: true };
}
