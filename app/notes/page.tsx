"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase から作業ノートの週一覧を読み込むのが
   この処理の役割。そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime, localInputToIso } from "@/lib/datetime";
import { fetchAdminIds, isAdminId } from "@/lib/admin";
import { gradeNameClass } from "@/lib/grade";

type NoteWeek = {
  id: number;
  meeting_date: string;
  deadline: string;
  created_by_member_id: string | null;
  created_by_member_name: string | null;
  created_by_member_grade: number | null;
  created_at: string;
};

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

// 入力された文字列を「空なら null」にそろえる（手順38のバグ修正と同じ
// 決まり。議事録の作成と同じ）。空白だけの入力も空として扱う。
// 空文字（""）をそのまま保存すると、「作成者不明」を表す null とは
// 別物として扱われ、「作成者本人か」の判定が誰にも当てはまらなく
// なってしまうため、保存前にここを通して空欄は必ず null にそろえる。
function blankToNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

// 作業ノートの週一覧ページ（手順44）。
// 定例会の前に「週」を作り、各班はその週のページでノートを提出する。
// 週を押すと、その週のページ（全班分をまとめて読む画面＋編集）へ進む。
// 週の削除は「作成者本人と管理者だけ」ができる（議事録の手順37と
// 同じ決まり。作成者が記録されていない週は誰でも削除できる）。
export default function NotesPage() {
  const [weeks, setWeeks] = useState<NoteWeek[]>([]);
  // 週ごとの「提出済みの班」の集合（week_id → 班名の Set）。
  const [submittedByWeek, setSubmittedByWeek] = useState<
    Map<number, Set<string>>
  >(new Map());
  // 「全◯班」の分母：これまでにいずれかの週で提出された班の種類の数。
  const [knownTeamCount, setKnownTeamCount] = useState(0);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  // 「今の時刻」（締め切りの前後判定用）。読み込みのたびに取り直す。
  // 描画の中で Date.now() を直接呼ぶと ESLint の純粋性ルールに触れるため、
  // 読み込み処理の中で state に入れておく。
  const [nowMs, setNowMs] = useState(0);
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）。
  const [member, setMember] = useState<Member | null>(null);
  // 管理者の会員IDの一覧（週の削除の出し分けに使う）
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      try {
        setMember(JSON.parse(saved) as Member);
      } catch {
        setMember(null);
      }
    }
    fetchAdminIds(supabase).then(setAdminIds);
  }, []);

  async function loadWeeks() {
    setNowMs(Date.now());
    const { data: weekData, error: weekError } = await supabase
      .from("work_note_weeks")
      .select("*")
      .order("meeting_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (weekError) {
      setMessage(
        `作業ノートの一覧の取得に失敗しました：${weekError.message}（supabase/phase8.sql を実行済みか確認してください）`
      );
      return;
    }
    setWeeks((weekData ?? []) as NoteWeek[]);

    // 提出状況の集計用に、全週のノートの「週と班」だけを読み取る。
    const { data: entryData, error: entryError } = await supabase
      .from("work_note_entries")
      .select("week_id, team");
    if (entryError) {
      setMessage(
        `提出状況の取得に失敗しました：${entryError.message}（supabase/phase8.sql を実行済みか確認してください）`
      );
      return;
    }
    const byWeek = new Map<number, Set<string>>();
    const allTeams = new Set<string>();
    for (const row of entryData ?? []) {
      const team = typeof row.team === "string" ? row.team : "";
      if (team === "") continue;
      allTeams.add(team);
      const set = byWeek.get(row.week_id) ?? new Set<string>();
      set.add(team);
      byWeek.set(row.week_id, set);
    }
    setSubmittedByWeek(byWeek);
    setKnownTeamCount(allTeams.size);
  }

  useEffect(() => {
    loadWeeks();
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    // フォーム要素は await の前に控えておく（await の後では
    // event.currentTarget が使えなくなることがあるため）。
    const form = event.currentTarget;
    const formData = new FormData(form);
    const meetingDate = formData.get("meeting_date");
    // 締め切りは datetime-local の文字列（タイムゾーン無し）なので、
    // そのまま送ると UTC と解釈されて9時間ずれてしまう。保存前に
    // localInputToIso で「東京の時刻」として正しい瞬間に直す（手順40）。
    const deadlineIso = localInputToIso(
      typeof formData.get("deadline") === "string"
        ? (formData.get("deadline") as string)
        : null
    );
    if (!meetingDate || !deadlineIso) {
      setMessage(
        "定例会の日付と締め切りを正しく入力してください。"
      );
      setIsSubmitting(false);
      return;
    }
    // 作成者：ログイン中ならその会員、未ログインなら下の入力欄の値を使う
    // （議事録の作成と同じやり方。手順37）。
    const creatorId = member
      ? member.id
      : blankToNull(formData.get("creator_member_id"));
    const creatorName = member
      ? member.name
      : blankToNull(formData.get("creator_member_name"));

    const { error } = await supabase.from("work_note_weeks").insert({
      meeting_date: meetingDate,
      deadline: deadlineIso,
      created_by_member_id: creatorId,
      created_by_member_name: creatorName,
      created_by_member_grade: member ? (member.grade ?? null) : null,
    });

    if (error) {
      setMessage(
        `作業ノートの作成に失敗しました：${error.message}（supabase/phase8.sql を実行済みか確認してください）`
      );
      setIsSubmitting(false);
      return;
    }

    setIsSubmitting(false);
    form.reset();
    await loadWeeks();
    setMessage("新しい作業ノートを作成しました。");
  }

  // その週を削除できるかどうか（議事録の手順37と同じ決まり）：
  //   - 作成者が記録されていない週は、誰でも削除できる
  //   - 作成者が記録されている週は、「作成者本人」と「管理者」だけ
  function canDeleteWeek(week: NoteWeek): boolean {
    const creatorId = week.created_by_member_id
      ? week.created_by_member_id
      : null;
    return (
      creatorId == null ||
      (member != null && member.id === creatorId) ||
      isAdminId(member?.id, adminIds)
    );
  }

  async function handleDeleteWeek(week: NoteWeek) {
    if (
      !window.confirm(
        `${formatDate(week.meeting_date)} の作業ノートを削除しますか？\nその週に提出された各班のノートも一緒に削除されます。`
      )
    ) {
      return;
    }
    setMessage("");
    setDeletingId(week.id);

    const { error } = await supabase
      .from("work_note_weeks")
      .delete()
      .eq("id", week.id);

    if (error) {
      setMessage(`削除に失敗しました：${error.message}`);
      setDeletingId(null);
      return;
    }

    setDeletingId(null);
    await loadWeeks();
  }

  // 締め切りを過ぎているかどうか（バッジ表示用）。
  function isPastDeadline(week: NoteWeek): boolean {
    const t = new Date(week.deadline).getTime();
    return !Number.isNaN(t) && t < nowMs;
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">作業ノート</h1>
      <p className="mt-4 text-sm text-gray-600">
        定例会の前に週ごとのノートを作成し、各班が締め切りまでに提出します。
        締め切りを過ぎても編集はできます。週を開くと、その週の全班のノートを
        まとめて読めます。
      </p>
      {message && (
        <p
          className={
            message.includes("失敗")
              ? "mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              : "mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700"
          }
        >
          {message}
        </p>
      )}

      <h2 className="mt-8 text-lg font-semibold">週の一覧</h2>
      <p className="mt-1 text-sm text-gray-500">
        「提出済み ◯班 / 全△班」の「全△班」は、これまでにいずれかの週で
        提出したことのある班の数です（まだどの班も提出していないうちは
        分母が0になります）。
      </p>
      {weeks.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">
          まだ作業ノートはありません。下のフォームから作成してください。
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {weeks.map((week) => {
            const submitted = submittedByWeek.get(week.id)?.size ?? 0;
            const past = isPastDeadline(week);
            return (
              <li
                key={week.id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/notes/${week.id}`}
                    className="text-lg font-semibold text-blue-600 hover:underline"
                  >
                    {formatDate(week.meeting_date)} の定例会
                  </Link>
                  {past ? (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                      締切後
                    </span>
                  ) : (
                    <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                      締切前
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-gray-600">
                  締め切り：{formatDateTime(week.deadline)}
                </p>
                <p className="text-sm text-gray-600">
                  提出状況：提出済み {submitted}班 / 全{knownTeamCount}班
                </p>
                {week.created_by_member_name && (
                  <p className="text-sm text-gray-600">
                    作成者：
                    <span
                      className={gradeNameClass(week.created_by_member_grade)}
                    >
                      {week.created_by_member_name}
                    </span>
                  </p>
                )}
                <div className="mt-3 border-t border-gray-100 pt-3">
                  {canDeleteWeek(week) ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteWeek(week)}
                      disabled={deletingId === week.id}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {deletingId === week.id ? "削除中..." : "この週を削除"}
                    </button>
                  ) : (
                    <p className="text-sm text-gray-500">
                      週の削除は作成者と管理者のみ可能です
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">新しいノートを作成</h2>
        <p className="mt-1 text-sm text-gray-600">
          定例会の日付を選ぶと、その週のノートが作成されます。各班のノートは、
          作成された週のページで班を選んで書きます。
        </p>
        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
            <p>
              作成者は記録され、週の削除は作成者と管理者だけが行えます。
            </p>
            {member ? (
              <p className="mt-1">
                作成者：{member.name}（会員ID：{member.id}）として記録されます。
              </p>
            ) : (
              <div className="mt-3 space-y-4">
                <div>
                  <label htmlFor="creator_member_id" className="mb-1 block text-sm font-medium text-gray-700">
                    作成者の会員ID（未ログインのため入力してください）
                  </label>
                  <input id="creator_member_id" name="creator_member_id" type="text" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label htmlFor="creator_member_name" className="mb-1 block text-sm font-medium text-gray-700">
                    作成者の名前
                  </label>
                  <input id="creator_member_name" name="creator_member_name" type="text" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="note_meeting_date" className="mb-1 block text-sm font-medium text-gray-700">
              定例会の日付
            </label>
            <input id="note_meeting_date" name="meeting_date" type="date" required className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
          </div>
          <div>
            <label htmlFor="note_deadline" className="mb-1 block text-sm font-medium text-gray-700">
              提出の締め切り
            </label>
            <input id="note_deadline" name="deadline" type="datetime-local" required className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
            <p className="mt-1 text-xs text-gray-500">
              締め切りを過ぎてもノートの編集はできます（締め切りは表示のためだけに使います）。
            </p>
          </div>
          <button type="submit" disabled={isSubmitting} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {isSubmitting ? "作成中..." : "作成する"}
          </button>
        </form>
      </section>
    </main>
  );
}
