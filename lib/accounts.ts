// 「登録アカウント」の一覧と削除を行う共通部品（手順42・46・47）。
//
//
// 一覧の土台は、会員アカウントのテーブル members（手順46）です。
// members の全行がそのまま一覧になり、名前と回生は「登録された値」を
// 表示します。記録が1件もない登録だけの人も、件数0で表示されます。
// 参加登録数と出席数だけは、記録（participations / attendances）を
// 会員IDごとに数えて付けます。管理者かどうかは admins を見ます。
//
// 手順42〜46の一覧は「記録に現れた会員IDを集める」作りでした。
// しかしイベントを削除すると、そのイベントの参加登録やシフトは
// 連動して消える（外部キーの cascade）ため、記録がそのイベントに
// しかなかった人は、一覧からも消えてしまいました。本人の members の
// 行は残っているのに「アカウントが消えた」ように見える問題が
// あったため、手順47で members を土台にする作りに変えました。
//
//
// members に登録が無いのに、記録だけに会員IDが残っている場合が
// あります（手順46の自動取り込みから漏れた人。例えば、作業ノートの
// 作成者としてだけ記録がある人は取り込み対象外でした）。
// そのIDはアカウントではないので、本体の一覧には混ぜず、
// fetchAllAccounts の戻り値の unregisteredIds として別に返します
// （管理者ページでは、本体の一覧の下に別枠で表示します）。
// 本人が同じ会員IDでアカウント登録をすれば、そのまま正式な
// アカウントになり、過去の記録とも同じ会員IDでつながります。
//
// 手順34の lib/members.ts（未回答者を数えるための「全体」）とは
// 目的が違うので、そちらには手を入れていません。
// シフトに「名前の手入力」だけで入った人（会員IDが無い担当者）は、
// 会員ID自体が無いので、どちらの一覧にも含めません。
//
//
// 削除は「記録を消す」のではなく、テーブルごとに次のように処理
// します（詳しくは deleteAccount のコメント参照）：
// - 参加登録・出席記録：行そのものを削除する
// - シフト：行は残し、担当者だけを空（未定）に戻す
// - イベント・議事録・出席の会：行は残し、作成者だけを空にする
// - 管理者：行を削除する（管理者権限が外れる）
// - 会員アカウント（members）：行を削除する（手順46で追加。
// 消さないと、その会員IDでまたログインできてしまうため）
//
// このファイルの関数は、渡された Supabase クライアントを使うだけ
// なので、ブラウザ側の部品から使えます（lib/members.ts と同じ作り）。

import type { SupabaseClient} from "@supabase/supabase-js";
import { compareGradeDesc} from "@/lib/grade";

export type Account = {
// 会員ID（簡易ログインで使うID）
id: string;
// 名前（members に登録された値）
name: string;
// 回生（1・2・3。members に登録が無ければ null＝不明）
grade: number | null;
// 参加登録の件数（記録から数える。無ければ0）
participationCount: number;
// 出席記録の件数（記録から数える。無ければ0）
attendanceCount: number;
// 管理者かどうか
isAdmin: boolean;
};

// members に登録が無いのに、記録だけに残っている会員ID（手順47）。
// アカウントではないので、本体の一覧とは分けて返す。
export type UnregisteredRecordId = {
// 会員ID
id: string;
// 記録に残っている名前（どの記録にも無ければ null）
name: string | null;
// どの記録に現れたか（表示用の名前。調べた順に並ぶ）
sources: string[];
};

export type FetchAccountsResult = {
// 登録アカウントの一覧（members の全行が土台）
accounts: Account[];
// 記録だけに残っている未登録のID（無ければ空）
unregisteredIds: UnregisteredRecordId[];
// members テーブル自体が読めなかった場合のエラーメッセージ
// （phase9.sql 未実行など）。読めた場合は null。
// この場合 accounts は空になり、記録にあるIDはすべて
// unregisteredIds 側に出る（画面には失敗したことを表示すること）。
membersError: string | null;
};

// 回生の値として使えるもの（1・2・3の整数）だけを取り出す。
// それ以外は null（不明）にする（lib/members.ts と同じ決まり）。
function toGrade(value: unknown): number | null {
return value === 1 || value === 2 || value === 3? value: null;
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
// 作業ノートのテーブル（phase8.sql）も同じ形で取ってくる。
async function fetchIdentityRows(
client: SupabaseClient,
table:
| "participations"
| "attendances"
| "shifts"
| "minutes"
| "work_note_weeks"
| "work_note_entries",
idColumn: "member_id" | "created_by_member_id" | "updated_by_member_id",
nameColumn:
| "member_name"
| "created_by_member_name"
| "updated_by_member_name",
gradeColumn:
| "member_grade"
| "created_by_member_grade"
| "updated_by_member_grade"
): Promise<IdentityRow[]> {
const withGrade = await client
.from(table)
.select(`${idColumn}, ${nameColumn}, ${gradeColumn}`);
if (!withGrade.error) {
return (withGrade.data?? []).map((row) => ({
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
return (withoutGrade.data?? []).map((row) => ({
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
const { data, error} = await client
.from(table)
.select(`${idColumn}, ${nameColumn}`);
if (error) {
return [];
}
return (data?? []).map((row) => ({
id: row[idColumn as keyof typeof row],
name: row[nameColumn as keyof typeof row],
}));
}

// 登録アカウントの一覧（手順47：members が土台）と、記録だけに
// 残っている未登録のIDを返す。
//
// 本体の一覧：
// - members の全行が対象。記録が無くても件数0で出る
// - 名前・回生は members の登録値（記録の値は使わない）
// - 参加登録数・出席数は participations / attendances を数える
// - 並びは「回生が大きい順 → 名前順」（登録された回生で比べる）
// 未登録のID：
// - 記録（参加登録・出席・シフト・議事録/イベント/会の作成者・
// 管理者・作業ノートの作成者と更新者）を調べ、members に無い
// 会員IDを、現れた記録の名前つきで集める
export async function fetchAllAccounts(
client: SupabaseClient
): Promise<FetchAccountsResult> {
// 土台になる members（会員アカウント）を読む。
// 読めなかった場合は membersError に入れて返し、一覧は空にする
// （記録にあるIDは、このあと全員「未登録」側に出る）。
let membersError: string | null = null;
type MemberRow = { id: string; name: string; grade: number | null};
const memberRows: MemberRow[] = [];
{
const { data, error} = await client
.from("members")
.select("member_id, name, grade");
if (error) {
membersError = error.message;
} else {
for (const row of data?? []) {
const id = row.member_id;
if (typeof id!== "string" || id === "") continue;
memberRows.push({
id,
name:
typeof row.name === "string" && row.name!== ""? row.name: id,
grade: toGrade(row.grade),
});
}
}
}
const memberIds = new Set(memberRows.map((row) => row.id));

const [
participationRows,
attendanceRows,
shiftRows,
minuteRows,
eventRows,
sessionRows,
adminRows,
noteWeekRows,
noteEntryCreatorRows,
noteEntryUpdaterRows,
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
fetchIdentityRows(
client,
"work_note_weeks",
"created_by_member_id",
"created_by_member_name",
"created_by_member_grade"
),
fetchIdentityRows(
client,
"work_note_entries",
"created_by_member_id",
"created_by_member_name",
"created_by_member_grade"
),
fetchIdentityRows(
client,
"work_note_entries",
"updated_by_member_id",
"updated_by_member_name",
"updated_by_member_grade"
),
]);

// 参加登録数・出席数と、管理者の集合は、記録から数える。
const participationCounts = new Map<string, number>();
for (const row of participationRows) {
if (typeof row.id === "string" && row.id!== "") {
participationCounts.set(
row.id,
(participationCounts.get(row.id)?? 0) + 1
);
}
}
const attendanceCounts = new Map<string, number>();
for (const row of attendanceRows) {
if (typeof row.id === "string" && row.id!== "") {
attendanceCounts.set(row.id, (attendanceCounts.get(row.id)?? 0) + 1);
}
}
const adminIds = new Set<string>();
for (const row of adminRows) {
if (typeof row.id === "string" && row.id!== "") {
adminIds.add(row.id);
}
}

const accounts: Account[] = memberRows
.map((row) => ({
id: row.id,
name: row.name,
grade: row.grade,
participationCount: participationCounts.get(row.id)?? 0,
attendanceCount: attendanceCounts.get(row.id)?? 0,
isAdmin: adminIds.has(row.id),
}))
.sort(compareGradeDesc);

// 記録だけに残っている未登録のIDを集める。
// 調べる順番は表示順（sources の並び）にもなる。
const recordSources: { label: string; rows: IdentityRow[]}[] = [
{ label: "参加登録", rows: participationRows},
{ label: "出席記録", rows: attendanceRows},
{ label: "シフトの担当", rows: shiftRows},
{ label: "議事録の作成者", rows: minuteRows},
{ label: "イベントの作成者", rows: eventRows},
{ label: "出席の会の作成者", rows: sessionRows},
{ label: "管理者", rows: adminRows},
{ label: "作業ノート（週）の作成者", rows: noteWeekRows},
{ label: "作業ノートの作成者", rows: noteEntryCreatorRows},
{ label: "作業ノートの更新者", rows: noteEntryUpdaterRows},
];
const unregisteredById = new Map<string, UnregisteredRecordId>();
for (const { label, rows} of recordSources) {
for (const row of rows) {
if (typeof row.id!== "string" || row.id === "") continue;
if (memberIds.has(row.id)) continue;
let entry = unregisteredById.get(row.id);
if (!entry) {
entry = { id: row.id, name: null, sources: []};
unregisteredById.set(row.id, entry);
}
if (!entry.sources.includes(label)) {
entry.sources.push(label);
}
if (
entry.name === null &&
typeof row.name === "string" &&
row.name!== ""
) {
entry.name = row.name;
}
}
}
const unregisteredIds = [...unregisteredById.values()].sort((a, b) => {
const byName = (a.name?? a.id).localeCompare(b.name?? b.id, "ja");
return byName!== 0? byName: a.id.localeCompare(b.id);
});

return { accounts, unregisteredIds, membersError};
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
