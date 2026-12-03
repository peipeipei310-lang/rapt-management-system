"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase から週とノートを読み込むのがこの処理の役割で、
   読み込み用の関数（loadAll）は保存・削除のあとも使い回すため部品の外に
   置いている。そのためこのルールは無効化する（議事録一覧と同じ扱い）。 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { fetchAdminIds, isAdminId } from "@/lib/admin";
import { gradeNameClass } from "@/lib/grade";

type NoteWeekRow = {
  id: number;
  meeting_date: string;
  deadline: string;
  created_by_member_id: string | null;
  created_by_member_name: string | null;
  created_by_member_grade: number | null;
};

type NoteEntry = {
  id: number;
  week_id: number;
  team: string;
  content: string;
  created_by_member_id: string | null;
  created_by_member_name: string | null;
  created_by_member_grade: number | null;
  updated_by_member_id: string | null;
  updated_by_member_name: string | null;
  updated_by_member_grade: number | null;
  created_at: string;
  updated_at: string;
};

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

// 班の選択肢で「新しい班（自由入力）」を表す特別な値（役割の入力部品
// RoleField の「その他（自由入力）」と同じやり方）。
const NEW_TEAM_VALUE = "__new__";

// 入力された文字列を「空なら null」にそろえる（手順38のバグ修正と同じ
// 決まり）。空文字を保存すると「作成者不明」の null と別物になり、
// 「作成者本人か」の判定が誰にも当てはまらなくなってしまうため。
function blankToNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

// 作業ノートの「週」のページ（手順44）。
// 上半分は「読む」画面：その週の全班のノートを、班ごとに区切って
// 1ページに続けて表示する（定例会の報告でみんなで見るための形）。
// まだ提出していない班は「未提出」と表示するので、足りない班が
// その場で分かる。
// 下半分は「書く」画面：班を選ぶと、その班のノートがエディタに
// 読み込まれ、保存すると読む画面にも反映される。
//
// 「班」の一覧（既知の班）は、全ての週のノートで使われた班名を
// 初めて使われた順に集めたもの。このアプリには班の名簿が無いため、
// まだ一度も提出したことのない班は「未提出」にも現れない
// （最初にその班が提出した週から、他の週でも未提出として出る）。
//
// 締め切りを過ぎても編集はできる（ロックはしない）。締め切りは
// 「過ぎたかどうか」の表示のためだけに使う。
export default function NoteWeek() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [week, setWeek] = useState<NoteWeekRow | null>(null);
  // この週のノート（班名 → ノート）
  const [entriesByTeam, setEntriesByTeam] = useState<Map<string, NoteEntry>>(
    new Map()
  );
  // 既知の班（全週で使われた班名、初登場順）
  const [knownTeams, setKnownTeams] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  // 「今の時刻」（締め切りの前後判定用）。読み込みのたびに取り直す。
  // 描画の中で Date.now() を直接呼ぶと ESLint の純粋性ルールに触れるため、
  // 読み込み処理の中で state に入れておく。
  const [nowMs, setNowMs] = useState(0);
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）
  const [member, setMember] = useState<Member | null>(null);
  // 管理者の会員IDの一覧（ノート削除の出し分けに使う）
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());

  // エディタの状態
  const [teamSelect, setTeamSelect] = useState<string>(NEW_TEAM_VALUE);
  const [freeTeam, setFreeTeam] = useState("");
  const [content, setContent] = useState("");
  // 未ログインのときの記録者入力欄（議事録の作成と同じ扱い）
  const [actorIdInput, setActorIdInput] = useState("");
  const [actorNameInput, setActorNameInput] = useState("");

  // 実際に選ばれている班名（自由入力のときは入力欄の文字）
  const resolvedTeam =
    teamSelect === NEW_TEAM_VALUE ? freeTeam.trim() : teamSelect;
  const selectedEntry =
    resolvedTeam !== "" ? (entriesByTeam.get(resolvedTeam) ?? null) : null;

  async function loadAll(selectTeam?: string) {
    const { data: weekData, error: weekError } = await supabase
      .from("work_note_weeks")
      .select("*")
      .eq("id", id)
      .single();
    setNowMs(Date.now());

    if (weekError || !weekData) {
      setMessage(
        `作業ノートの週が見つかりません：${weekError ? weekError.message : "指定された週は存在しません。"}（supabase/phase8.sql を実行済みか確認してください）`
      );
      setIsLoading(false);
      return;
    }
    setWeek(weekData as NoteWeekRow);

    // ログイン中の会員と管理者一覧も読み取る（削除の出し分けに使う）。
    // 最初の取得（await の後）に置くのは、議事録エディタと同じ作法。
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      try {
        setMember(JSON.parse(saved) as Member);
      } catch {
        setMember(null);
      }
    }
    setAdminIds(await fetchAdminIds(supabase));

    // この週のノート
    const { data: entryData, error: entryError } = await supabase
      .from("work_note_entries")
      .select("*")
      .eq("week_id", id);
    if (entryError) {
      setMessage(
        `ノートの取得に失敗しました：${entryError.message}（supabase/phase8.sql を実行済みか確認してください）`
      );
      setIsLoading(false);
      return;
    }
    const byTeam = new Map<string, NoteEntry>();
    for (const row of (entryData ?? []) as NoteEntry[]) {
      byTeam.set(row.team, row);
    }
    setEntriesByTeam(byTeam);

    // 既知の班：全週のノートを古い順にたどり、班名が初めて現れた
    // 順番に集める（役割の候補の並びと同じ「初登場順」の決まり）。
    const { data: allData } = await supabase
      .from("work_note_entries")
      .select("team, created_at, id")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    const teams: string[] = [];
    for (const row of allData ?? []) {
      const team = typeof row.team === "string" ? row.team : "";
      if (team !== "" && !teams.includes(team)) {
        teams.push(team);
      }
    }
    setKnownTeams(teams);

    // エディタの初期選択：指定があればその班、無ければ先頭の既知の班。
    // その班のノートがあれば内容を読み込んでおく。
    const initialTeam = selectTeam ?? teams[0] ?? NEW_TEAM_VALUE;
    setTeamSelect(initialTeam);
    if (initialTeam !== NEW_TEAM_VALUE) {
      const entry = byTeam.get(initialTeam);
      setContent(entry ? entry.content : "");
    }

    setIsLoading(false);
  }

  useEffect(() => {
    loadAll();
    // loadAll は保存・削除のあとも呼ぶ共通処理なので部品の外に置いてある。
    // 画面の表示時は id が変わったときだけ読み直せばよい。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // 班の選択を変えたとき：その班のノートがあればエディタに読み込む。
  function handleTeamSelectChange(value: string) {
    setTeamSelect(value);
    setMessage("");
    if (value === NEW_TEAM_VALUE) {
      setContent("");
      return;
    }
    const entry = entriesByTeam.get(value);
    setContent(entry ? entry.content : "");
  }

  // 自由入力の班名が変わったとき：その名前の班のノートがすでに
  // あれば（＝実は既知の班だった場合）、内容を読み込む。
  function handleFreeTeamChange(value: string) {
    setFreeTeam(value);
    const team = value.trim();
    const entry = team !== "" ? entriesByTeam.get(team) : undefined;
    setContent(entry ? entry.content : "");
  }

  // 保存する人の情報：ログイン中ならその会員、未ログインなら入力欄。
  // 空欄は null（記録者不明）にそろえる。
  function actorInfo(): {
    id: string | null;
    name: string | null;
    grade: number | null;
  } {
    if (member) {
      return {
        id: member.id,
        name: member.name,
        grade: member.grade ?? null,
      };
    }
    return {
      id: blankToNull(actorIdInput),
      name: blankToNull(actorNameInput),
      grade: null,
    };
  }

  async function handleSave() {
    if (!week) return;
    if (resolvedTeam === "") {
      setMessage("班を選ぶか、新しい班の名前を入力してください。");
      return;
    }
    setMessage("");
    setIsSaving(true);

    const actor = actorInfo();
    const nowIso = new Date().toISOString();
    let error = null;

    if (selectedEntry) {
      // すでにあるノートの更新：作成者はそのまま、更新者だけ書き換える。
      const result = await supabase
        .from("work_note_entries")
        .update({
          content,
          updated_by_member_id: actor.id,
          updated_by_member_name: actor.name,
          updated_by_member_grade: actor.grade,
          updated_at: nowIso,
        })
        .eq("id", selectedEntry.id);
      error = result.error;
    } else {
      // 初めての提出：作成者と更新者の両方を記録する。
      // (week_id, team) の unique 制約があるので、同じ班のノートが
      // 二重にできることはない。
      const result = await supabase.from("work_note_entries").insert({
        week_id: week.id,
        team: resolvedTeam,
        content,
        created_by_member_id: actor.id,
        created_by_member_name: actor.name,
        created_by_member_grade: actor.grade,
        updated_by_member_id: actor.id,
        updated_by_member_name: actor.name,
        updated_by_member_grade: actor.grade,
        updated_at: nowIso,
      });
      error = result.error;
    }

    if (error) {
      setMessage(
        `保存に失敗しました：${error.message}（supabase/phase8.sql を実行済みか確認してください）`
      );
      setIsSaving(false);
      return;
    }

    setIsSaving(false);
    await loadAll(resolvedTeam);
    setMessage("保存しました。");
  }

  // その班のノートを削除できるかどうか（議事録の手順37と同じ決まり）：
  //   - 作成者が記録されていないノートは、誰でも削除できる
  //   - 作成者が記録されているノートは、「作成者本人」と「管理者」だけ
  function canDeleteEntry(entry: NoteEntry): boolean {
    const creatorId = entry.created_by_member_id
      ? entry.created_by_member_id
      : null;
    return (
      creatorId == null ||
      (member != null && member.id === creatorId) ||
      isAdminId(member?.id, adminIds)
    );
  }

  async function handleDeleteEntry() {
    if (!selectedEntry) return;
    if (
      !window.confirm(
        `「${selectedEntry.team}」のノートを削除しますか？`
      )
    ) {
      return;
    }
    setMessage("");
    setIsDeleting(true);

    const { error } = await supabase
      .from("work_note_entries")
      .delete()
      .eq("id", selectedEntry.id);

    if (error) {
      setMessage(`削除に失敗しました：${error.message}`);
      setIsDeleting(false);
      return;
    }

    setIsDeleting(false);
    setContent("");
    await loadAll(resolvedTeam);
    setMessage("削除しました。");
  }

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">作業ノート</h1>
        <p className="mt-4 text-gray-600">読み込み中...</p>
      </main>
    );
  }

  if (!week) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">作業ノート</h1>
        {message && (
          <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {message}
          </p>
        )}
        <p className="mt-4">
          <Link href="/notes" className="text-blue-600 hover:underline">
            作業ノートの一覧に戻る
          </Link>
        </p>
      </main>
    );
  }

  const deadlineMs = new Date(week.deadline).getTime();
  const pastDeadline = !Number.isNaN(deadlineMs) && deadlineMs < nowMs;
  const submittedCount = knownTeams.filter((team) =>
    entriesByTeam.has(team)
  ).length;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">
        {formatDate(week.meeting_date)} の作業ノート
      </h1>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-600">
        <span>締め切り：{formatDateTime(week.deadline)}</span>
        {pastDeadline ? (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
            締切後
          </span>
        ) : (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
            締切前
          </span>
        )}
        <span>
          提出状況：提出済み {submittedCount}班 / 全{knownTeams.length}班
        </span>
      </div>
      {week.created_by_member_name && (
        <p className="mt-1 text-sm text-gray-600">
          週の作成者：
          <span className={gradeNameClass(week.created_by_member_grade)}>
            {week.created_by_member_name}
          </span>
        </p>
      )}
      {message && (
        <p
          className={
            message.includes("失敗") || message.includes("見つかりません")
              ? "mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              : "mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700"
          }
        >
          {message}
        </p>
      )}

      {/* 読む画面：全班のノートを1ページに続けて表示する */}
      <h2 className="mt-8 text-lg font-semibold">各班のノート</h2>
      {knownTeams.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">
          まだどの班も提出していません。下の「ノートを書く」から、
          最初の班として提出してください。
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {knownTeams.map((team) => {
            const entry = entriesByTeam.get(team);
            return (
              <section
                key={team}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <h3 className="text-base font-semibold">{team}</h3>
                {entry ? (
                  <>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-600">
                      <span>提出：{formatDateTime(entry.created_at)}</span>
                      {new Date(entry.created_at).getTime() > deadlineMs && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                          締切後に提出
                        </span>
                      )}
                      <span>
                        最終更新：{formatDateTime(entry.updated_at)}
                        {entry.updated_by_member_name && (
                          <>
                            （更新者：
                            <span
                              className={gradeNameClass(
                                entry.updated_by_member_grade
                              )}
                            >
                              {entry.updated_by_member_name}
                            </span>
                            ）
                          </>
                        )}
                      </span>
                    </p>
                    <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">
                      {entry.content}
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-sm font-medium text-gray-400">
                    未提出
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* 書く画面：班を選んでエディタで書く */}
      <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">ノートを書く</h2>
        {pastDeadline && (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
            締め切りを過ぎていますが、編集できます。
          </p>
        )}
        <div className="mt-4 space-y-4">
          {!member && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
              <p>
                未ログインのため、記録者（作成者・更新者として残る名前）を
                入力してください。空欄のまま保存すると記録者不明になります。
              </p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="actor_member_id" className="mb-1 block text-sm font-medium text-gray-700">
                    記録者の会員ID
                  </label>
                  <input id="actor_member_id" type="text" value={actorIdInput} onChange={(e) => setActorIdInput(e.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label htmlFor="actor_member_name" className="mb-1 block text-sm font-medium text-gray-700">
                    記録者の名前
                  </label>
                  <input id="actor_member_name" type="text" value={actorNameInput} onChange={(e) => setActorNameInput(e.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
              </div>
            </div>
          )}
          <div>
            <label htmlFor="note_team_select" className="mb-1 block text-sm font-medium text-gray-700">
              班
            </label>
            <select
              id="note_team_select"
              value={teamSelect}
              onChange={(e) => handleTeamSelectChange(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            >
              {knownTeams.map((team) => (
                <option key={team} value={team}>
                  {team}
                  {entriesByTeam.has(team) ? "（提出済み）" : "（未提出）"}
                </option>
              ))}
              <option value={NEW_TEAM_VALUE}>新しい班（自由入力）</option>
            </select>
            {teamSelect === NEW_TEAM_VALUE && (
              <input
                type="text"
                value={freeTeam}
                onChange={(e) => handleFreeTeamChange(e.target.value)}
                placeholder="班の名前を入力してください（例：電装）"
                aria-label="新しい班の名前"
                className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
            )}
            {selectedEntry && (
              <p className="mt-1 text-xs text-gray-500">
                この班のノートは提出済みです。内容は下のエディタに読み込まれています（保存すると上書きされます）。
              </p>
            )}
          </div>
          <div>
            <label htmlFor="note_content" className="mb-1 block text-sm font-medium text-gray-700">
              ノートの内容
            </label>
            <textarea
              id="note_content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={14}
              className="min-h-[40vh] w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
              placeholder="今週の作業内容・進捗・連絡事項などを書いてください。"
            />
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {isSaving ? "保存中..." : "保存"}
            </button>
            <Link href="/notes" className="text-blue-600 hover:underline">
              作業ノートの一覧に戻る
            </Link>
          </div>
          {selectedEntry && (
            <div className="border-t border-gray-100 pt-4">
              {canDeleteEntry(selectedEntry) ? (
                <button
                  type="button"
                  onClick={handleDeleteEntry}
                  disabled={isDeleting}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {isDeleting ? "削除中..." : "この班のノートを削除"}
                </button>
              ) : (
                <p className="text-sm text-gray-500">
                  この班のノートの削除は、作成者と管理者のみ可能です
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
