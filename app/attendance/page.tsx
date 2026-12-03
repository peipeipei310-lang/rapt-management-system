"use client";

import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDateTime, localInputToIso } from "@/lib/datetime";
import { fetchAdminIds, isAdminId } from "@/lib/admin";
import {
  fetchKnownMembers,
  unansweredMembers,
  type KnownMember,
} from "@/lib/members";
import { compareGradeDesc, gradeLabel, gradeNameClass } from "@/lib/grade";

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

type Session = {
  id: number;
  title: string;
  password: string;
  held_at: string | null;
  created_at: string;
  // 作成者（手順38）。phase7.sql 実行前・実行前からある会では
  // この項目自体が無い（undefined）ので、使うときは null と同じ扱いにする。
  created_by_member_id?: string | null;
  created_by_member_name?: string | null;
};

type Attendance = {
  id: number;
  session_id: number;
  member_id: string;
  member_name: string;
  // 回生（手順38）。phase7.sql 実行前の行には項目自体が無いので任意。
  member_grade?: number | null;
  created_at: string;
};

// 入力された文字列を「空なら null」にそろえる（手順38）。
// 空白だけの入力も空として扱う。作成者の会員IDが「空文字のまま」
// 保存されると、誰のIDとも一致せず「作成者不明（null）」とも違う
// 中途半端な状態になり、出し分けがおかしくなるため（議事録の
// バグと同じ原因）、保存前に必ずここを通す。
function blankToNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

// 会の作成者IDを「不明なら null」にそろえて取り出す。
// 空文字が保存されていた場合も null（作成者不明）として扱う。
function sessionCreatorId(session: Session): string | null {
  return session.created_by_member_id ? session.created_by_member_id : null;
}

// 定例会の出席管理ページ。
// (a) 主催者が「会」を作り、パスワードを決める。作成者は記録される。
// (b) 参加者は、その会にパスワードを入力して出席登録する（全員に開放）。
// (c) 出席者・未出席者の一覧は、会の作成者と管理者だけが見られる
//     （手順38）。未出席者を先に目立つ形で、出席者を後に控えめに表示する。
// (d) 会の削除は管理者だけができる（手順38）。
// (e) 管理者には、画面の下に「全会×全会員」の出席記録表も表示する。
export default function AttendancePage() {
  const [member, setMember] = useState<Member | null>(null);
  // 管理者の会員IDの一覧（admins テーブルから読み取る）
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());
  // 登録されている会員全体（手順48。未出席者の計算と出席記録表に使う）
  const [universe, setUniverse] = useState<KnownMember[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ログイン中の会員が管理者かどうか
  const isAdmin = isAdminId(member?.id, adminIds);

  async function loadAll() {
    const { data: sessionData, error: sessionError } = await supabase
      .from("attendance_sessions")
      .select("*")
      .order("created_at", { ascending: false });
    if (sessionError) {
      setMessage(
        `会の一覧の取得に失敗しました：${sessionError.message}（supabase/phase2.sql を実行済みか確認してください）`
      );
      return;
    }
    setSessions((sessionData ?? []) as Session[]);

    const { data: attendanceData } = await supabase
      .from("attendances")
      .select("*")
      .order("created_at", { ascending: true });
    setAttendances((attendanceData ?? []) as Attendance[]);

    // 「全体」は members テーブル（登録されている会員全員）。
    // 取得に失敗したら、記録ベースの組み立てには戻さず画面に表示する。
    const universeResult = await fetchKnownMembers(supabase);
    setUniverse(universeResult.members);
    if (universeResult.error) {
      setMessage(
        `会員アカウント（members）の取得に失敗しました：${universeResult.error}（supabase/phase9.sql を実行済みか確認してください）`
      );
    }
  }

  useEffect(() => {
    (async () => {
      const saved = localStorage.getItem("circle-manager-member");
      if (saved) {
        try {
          setMember(JSON.parse(saved) as Member);
        } catch {
          setMember(null);
        }
      }
      setAdminIds(await fetchAdminIds(supabase));
      await loadAll();
    })();
  }, []);

  async function handleCreateSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const heldAt = formData.get("held_at");
    // 作成者（手順38）：ログイン中ならその会員、未ログインなら下の
    // 入力欄の値を使う（議事録と同じやり方）。空欄は null にそろえる。
    const creatorId = member
      ? member.id
      : blankToNull(formData.get("creator_member_id"));
    const creatorName = member
      ? member.name
      : blankToNull(formData.get("creator_member_name"));

    const { error } = await supabase.from("attendance_sessions").insert({
      title: formData.get("title"),
      password: formData.get("password"),
      // datetime-local の文字列は東京の時刻として解釈し、ISO 文字列（UTC）で保存する（手順40）。
      held_at: localInputToIso(heldAt as string | null),
      created_by_member_id: creatorId,
      created_by_member_name: creatorName,
    });

    if (error) {
      setMessage(
        `会の作成に失敗しました：${error.message}（supabase/phase7.sql を実行済みか確認してください）`
      );
      setIsSubmitting(false);
      return;
    }

    setMessage("会を作成しました。参加者にパスワードを伝えてください。");
    setIsSubmitting(false);
    form.reset();
    await loadAll();
  }

  async function handleAttend(session: Session, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    const form = event.currentTarget;
    const formData = new FormData(form);
    const entered = String(formData.get("password") ?? "");

    // 入力されたパスワードが、会のパスワードと一致するかを確認する。
    // 一致しない場合は出席登録をしない。
    if (entered !== session.password) {
      setMessage("パスワードが違います。");
      return;
    }

    const memberId = member ? member.id : formData.get("member_id");
    const memberName = member ? member.name : formData.get("member_name");
    if (!memberId || !memberName) {
      setMessage("会員IDと名前を入力してください。");
      return;
    }

    const { error } = await supabase.from("attendances").insert({
      session_id: session.id,
      member_id: memberId,
      member_name: memberName,
      // 回生（手順38）：ログイン中の会員の回生を一緒に記録する。
      // 未ログイン（入力欄から登録）の場合は null（不明）。
      member_grade: member ? (member.grade ?? null) : null,
    });

    if (error) {
      if (error.code === "23505" || error.message.includes("duplicate")) {
        setMessage("すでにこの会に出席登録されています。");
      } else {
        setMessage(`出席登録に失敗しました：${error.message}`);
      }
      return;
    }

    setMessage(`「${session.title}」に出席登録しました。`);
    form.reset();
    await loadAll();
  }

  // 会の削除（手順38）：管理者だけが押せるボタンから呼ばれる。
  // 出席記録（attendances）は、会を消すとデータベース側で一緒に
  // 消える設定（on delete cascade）になっている。
  async function handleDeleteSession(session: Session) {
    if (
      !window.confirm(
        `会「${session.title}」を削除しますか？この会の出席記録も一緒に削除されます。`
      )
    ) {
      return;
    }
    setMessage("");

    const { error } = await supabase
      .from("attendance_sessions")
      .delete()
      .eq("id", session.id);

    if (error) {
      setMessage(`会の削除に失敗しました：${error.message}`);
      return;
    }

    setMessage(`会「${session.title}」を削除しました。`);
    await loadAll();
  }

  // その会の出席者・未出席者を見られるかどうか（手順38）：
  //   - 作成者が記録されていない会（昔の会）は、誰でも見られる
  //     （手順27・37と同じ「作成者不明」の決まり）。
  //   - 作成者が記録されている会は、「作成者本人」と「管理者」だけ。
  function canViewLists(session: Session): boolean {
    const creatorId = sessionCreatorId(session);
    return (
      creatorId === null ||
      (member != null && member.id === creatorId) ||
      isAdmin
    );
  }

  // 出席記録表（管理者用）の材料：
  // 行＝会を開催日時の古い順（無ければ作成順）に並べる。
  // 列＝会員を「回生が大きい順→名前順」に並べる（左が高回生）。
  const recordSessions = [...sessions].sort((a, b) => {
    const ka = a.held_at ?? a.created_at;
    const kb = b.held_at ?? b.created_at;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  const recordMembers = [...universe].sort(compareGradeDesc);
  const attendedKeys = new Set(
    attendances.map((a) => `${a.session_id}:${a.member_id}`)
  );

  const inputClass =
    "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";
  const labelClass = "mb-1 block text-sm font-medium text-gray-700";

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">出席管理</h1>
      <p className="mt-4 text-sm text-gray-600">
        定例会などの出席を取るページです。主催者が会とパスワードを作り、参加者はそのパスワードを入力すると出席になります。出席者・未出席者の確認は、会の作成者と管理者だけができます。
      </p>
      {message && (
        <p
          className={
            message.includes("失敗") ||
            message.includes("違います") ||
            message.includes("すでに") ||
            message.includes("入力してください")
              ? "mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              : "mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700"
          }
        >
          {message}
        </p>
      )}

      <section className="mt-8 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">会を作成する（主催者）</h2>
        <form onSubmit={handleCreateSession} className="mt-4 space-y-4">
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
            <p>
              会の作成者は記録され、出席者・未出席者の確認は作成者と管理者だけが行えます。
            </p>
            {member ? (
              <p className="mt-1">
                作成者：{member.name}（会員ID：{member.id}）として記録されます。
              </p>
            ) : (
              <div className="mt-3 space-y-4">
                <div>
                  <label htmlFor="creator_member_id" className={labelClass}>
                    作成者の会員ID（未ログインのため入力してください）
                  </label>
                  <input id="creator_member_id" name="creator_member_id" type="text" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="creator_member_name" className={labelClass}>
                    作成者の名前
                  </label>
                  <input id="creator_member_name" name="creator_member_name" type="text" className={inputClass} />
                </div>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="session_title" className={labelClass}>
              会のタイトル
            </label>
            <input id="session_title" name="title" type="text" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="session_password" className={labelClass}>
              パスワード（主催者が決める）
            </label>
            <input id="session_password" name="password" type="text" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="session_held_at" className={labelClass}>
              開催日時
            </label>
            <input id="session_held_at" name="held_at" type="datetime-local" className={inputClass} />
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isSubmitting ? "作成中..." : "会を作成"}
          </button>
        </form>
      </section>

      <h2 className="mt-10 text-lg font-semibold">会の一覧・出席登録</h2>
      {sessions.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">まだ会はありません。</p>
      ) : (
        <div className="mt-4 space-y-6">
          {sessions.map((session) => {
            const list = attendances.filter((a) => a.session_id === session.id);
            const viewable = canViewLists(session);
            const absent = viewable
              ? unansweredMembers(
                  universe,
                  list.map((a) => a.member_id)
                )
              : [];
            return (
              <article
                key={session.id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold">{session.title}</h3>
                    <p className="mt-1 text-sm text-gray-600">
                      開催日時：{formatDateTime(session.held_at)}
                    </p>
                    {session.created_by_member_name && (
                      <p className="text-sm text-gray-600">
                        作成者：{session.created_by_member_name}
                      </p>
                    )}
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(session)}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                    >
                      この会を削除（管理者）
                    </button>
                  )}
                </div>

                <form
                  onSubmit={(e) => handleAttend(session, e)}
                  className="mt-4 space-y-4"
                >
                  {member ? (
                    <p className="text-sm text-gray-700">
                      出席者：{member.name}（会員ID：{member.id}）
                    </p>
                  ) : (
                    <>
                      <div>
                        <label htmlFor={`member_id_${session.id}`} className={labelClass}>
                          会員ID
                        </label>
                        <input
                          id={`member_id_${session.id}`}
                          name="member_id"
                          type="text"
                          required
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor={`member_name_${session.id}`} className={labelClass}>
                          名前
                        </label>
                        <input
                          id={`member_name_${session.id}`}
                          name="member_name"
                          type="text"
                          required
                          className={inputClass}
                        />
                      </div>
                    </>
                  )}
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label htmlFor={`password_${session.id}`} className={labelClass}>
                        パスワード
                      </label>
                      <input
                        id={`password_${session.id}`}
                        name="password"
                        type="password"
                        required
                        className={inputClass}
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
                    >
                      出席する
                    </button>
                  </div>
                </form>

                {viewable ? (
                  <>
                    {/* 未出席者を先に、目立つ形で表示する（手順38）。
                        「誰が出ていないか」がこの画面で一番知りたい情報のため。 */}
                    <div className="mt-5 rounded-xl border-2 border-red-300 bg-red-50 p-4">
                      <h4 className="flex items-center gap-2 font-semibold text-red-800">
                        未出席者
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
                          {absent.length}人
                        </span>
                      </h4>
                      {absent.length === 0 ? (
                        <p className="mt-2 text-sm text-red-700">
                          未出席者はいません（登録されている全員が出席しています）。
                        </p>
                      ) : (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {absent.map((m) => (
                            <li
                              key={m.id}
                              className="rounded-full border border-red-200 bg-white px-3 py-1 text-sm font-medium"
                            >
                              <span className={gradeNameClass(m.grade)}>
                                {m.name}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* 出席者は後に、控えめな見た目で表示する */}
                    <h4 className="mt-5 text-sm font-semibold text-gray-500">
                      出席者（{list.length}人）
                    </h4>
                    {list.length === 0 ? (
                      <p className="mt-1 text-sm text-gray-500">
                        まだ出席者はいません。
                      </p>
                    ) : (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {list.map((a) => (
                          <li
                            key={a.id}
                            className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600"
                          >
                            <span className={gradeNameClass(a.member_grade)}>
                              {a.member_name}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    出席者・未出席者の確認は、会の作成者と管理者のみ可能です。
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* 出席記録一覧（手順38）：管理者にだけ表示する。
          非管理者には、このセクション自体を一切出さない。 */}
      {isAdmin && (
        <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">出席記録一覧（管理者用）</h2>
          <p className="mt-2 text-sm text-gray-600">
            行が会（古い順）、列が会員です。列は回生が大きい順（3回生→2回生→1回生）に左から並んでいます。○は出席、―は未出席です。
          </p>
          {recordSessions.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">まだ会がありません。</p>
          ) : recordMembers.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">
              まだ登録されている会員がいません。
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="text-left text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2 font-medium text-gray-600">
                      会
                    </th>
                    {recordMembers.map((m) => (
                      <th
                        key={m.id}
                        className="whitespace-nowrap px-3 py-2 font-medium text-gray-600"
                      >
                        <span className={gradeNameClass(m.grade)}>{m.name}</span>
                        {gradeLabel(m.grade) && (
                          <span className="block text-xs font-normal text-gray-500">
                            {gradeLabel(m.grade)}
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recordSessions.map((session) => (
                    <tr key={session.id}>
                      <th className="whitespace-nowrap border-t border-gray-100 px-3 py-2 font-medium text-gray-700">
                        {formatDateTime(session.held_at ?? session.created_at)}
                        <span className="block text-xs font-normal text-gray-500">
                          {session.title}
                        </span>
                      </th>
                      {recordMembers.map((m) => (
                        <td
                          key={m.id}
                          className="border-t border-gray-100 px-3 py-2 text-center"
                        >
                          {attendedKeys.has(`${session.id}:${m.id}`) ? (
                            "○"
                          ) : (
                            <span className="text-gray-400">―</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
