"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase から会の一覧を読み込むのがこの処理の役割。
   そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDateTime } from "@/lib/datetime";

type Member = {
  id: string;
  name: string;
};

type Session = {
  id: number;
  title: string;
  password: string;
  held_at: string | null;
  created_at: string;
};

type Attendance = {
  id: number;
  session_id: number;
  member_id: string;
  member_name: string;
  created_at: string;
};

// 定例会の出席管理ページ。
// (a) 主催者が「会」を作り、パスワードを決める。
// (b) 参加者は、その会にパスワードを入力して出席登録する。
// (c) 会ごとに出席者の一覧を表示する。
export default function AttendancePage() {
  const [member, setMember] = useState<Member | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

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
  }

  useEffect(() => {
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      try {
        setMember(JSON.parse(saved) as Member);
      } catch {
        setMember(null);
      }
    }
    loadAll();
  }, []);

  async function handleCreateSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const heldAt = formData.get("held_at");

    const { error } = await supabase.from("attendance_sessions").insert({
      title: formData.get("title"),
      password: formData.get("password"),
      held_at: heldAt ? heldAt : null,
    });

    if (error) {
      setMessage(`会の作成に失敗しました：${error.message}`);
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

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">出席管理</h1>
      <p className="mt-4 text-sm text-gray-600">
        定例会などの出席を取るページです。主催者が会とパスワードを作り、参加者はそのパスワードを入力すると出席になります。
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
          <div>
            <label htmlFor="session_title" className="mb-1 block text-sm font-medium text-gray-700">
              会のタイトル
            </label>
            <input id="session_title" name="title" type="text" required className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
          </div>
          <div>
            <label htmlFor="session_password" className="mb-1 block text-sm font-medium text-gray-700">
              パスワード（主催者が決める）
            </label>
            <input id="session_password" name="password" type="text" required className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
          </div>
          <div>
            <label htmlFor="session_held_at" className="mb-1 block text-sm font-medium text-gray-700">
              開催日時
            </label>
            <input id="session_held_at" name="held_at" type="datetime-local" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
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
            return (
              <article
                key={session.id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <h3 className="text-lg font-semibold">{session.title}</h3>
                <p className="mt-1 text-sm text-gray-600">
                  開催日時：{formatDateTime(session.held_at)}
                </p>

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
                        <label htmlFor={`member_id_${session.id}`} className="mb-1 block text-sm font-medium text-gray-700">
                          会員ID
                        </label>
                        <input
                          id={`member_id_${session.id}`}
                          name="member_id"
                          type="text"
                          required
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                        />
                      </div>
                      <div>
                        <label htmlFor={`member_name_${session.id}`} className="mb-1 block text-sm font-medium text-gray-700">
                          名前
                        </label>
                        <input
                          id={`member_name_${session.id}`}
                          name="member_name"
                          type="text"
                          required
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                        />
                      </div>
                    </>
                  )}
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label htmlFor={`password_${session.id}`} className="mb-1 block text-sm font-medium text-gray-700">
                        パスワード
                      </label>
                      <input
                        id={`password_${session.id}`}
                        name="password"
                        type="password"
                        required
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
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

                <h4 className="mt-5 font-semibold">
                  出席者一覧（{list.length}人）
                </h4>
                {list.length === 0 ? (
                  <p className="mt-1 text-sm text-gray-600">
                    まだ出席者はいません。
                  </p>
                ) : (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {list.map((a) => (
                      <li
                        key={a.id}
                        className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700"
                      >
                        {a.member_name}（会員ID：{a.member_id}）
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
