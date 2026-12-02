"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase から議事録の一覧を読み込むのがこの処理の役割。
   そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { gradeNameClass } from "@/lib/grade";

type Minute = {
  id: number;
  title: string;
  meeting_date: string | null;
  content: string;
  updated_at: string;
  // 作成者（手順37）。phase6.sql 実行前・実行前からある議事録では
  // この項目自体が無い（undefined）ので、使うときは null と同じ扱いにする。
  created_by_member_id?: string | null;
  created_by_member_name?: string | null;
  // 作成者の回生（手順38）。phase7.sql 実行前は項目自体が無いので任意。
  created_by_member_grade?: number | null;
};

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

// 入力された文字列を「空なら null」にそろえる（手順38のバグ修正）。
// 空白だけの入力も空として扱う。
// 以前は、未ログインで作成者欄を空欄のまま議事録を作ると、作成者の
// 会員IDに「空文字（""）」が保存されることがあった。空文字は
// 「作成者不明」を表す null とは別物として扱われるため、編集画面の
// 「作成者本人か」という判定が誰にも当てはまらず（誰の会員IDも
// 空文字にはならない）、管理者以外は削除ボタンが出なくなっていた。
// 保存前にここを通して、空欄は必ず null にそろえる。
function blankToNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

// 議事録の一覧ページ。タイトルを押すとエディタ（編集画面）へ進む。
// 下のフォームから、新しい議事録を作ってそのままエディタへ進むこともできる。
export default function MinutesPage() {
  const router = useRouter();
  const [minutes, setMinutes] = useState<Minute[]>([]);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）。
  // 議事録の作成者として記録するために使う（手順37）。
  const [member, setMember] = useState<Member | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      try {
        setMember(JSON.parse(saved) as Member);
      } catch {
        setMember(null);
      }
    }
  }, []);

  async function loadMinutes() {
    const { data, error } = await supabase
      .from("minutes")
      .select("*")
      .order("meeting_date", { ascending: false });
    if (error) {
      setMessage(
        `議事録一覧の取得に失敗しました：${error.message}（supabase/phase2.sql を実行済みか確認してください）`
      );
      return;
    }
    setMinutes((data ?? []) as Minute[]);
  }

  useEffect(() => {
    loadMinutes();
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const meetingDate = formData.get("meeting_date");
    // 作成者：ログイン中ならその会員、未ログインなら下の入力欄の値を使う
    // （イベント作成と同じやり方。手順37）。
    // 入力欄が空欄・空白だけのときは、空文字ではなく null（作成者不明）
    // にそろえる（手順38のバグ修正。blankToNull のコメント参照）。
    const creatorId = member
      ? member.id
      : blankToNull(formData.get("creator_member_id"));
    const creatorName = member
      ? member.name
      : blankToNull(formData.get("creator_member_name"));

    const { data, error } = await supabase
      .from("minutes")
      .insert({
        title: formData.get("title"),
        meeting_date: meetingDate ? meetingDate : null,
        content: "",
        created_by_member_id: creatorId,
        created_by_member_name: creatorName,
        // 作成者の回生（手順38）：ログイン中の会員の回生を記録する。
        // 未ログインの場合は null（不明）。
        created_by_member_grade: member ? (member.grade ?? null) : null,
      })
      .select("id")
      .single();

    if (error || !data) {
      setMessage(`議事録の作成に失敗しました：${error ? error.message : "不明なエラー"}（supabase/phase6.sql と phase7.sql を実行済みか確認してください）`);
      setIsSubmitting(false);
      return;
    }

    router.push(`/minutes/${data.id}`);
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">議事録</h1>
      <p className="mt-4 text-sm text-gray-600">
        会議の意見をメモするための議事録の一覧です。
      </p>
      {message && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {message}
        </p>
      )}

      <h2 className="mt-8 text-lg font-semibold">議事録一覧</h2>
      {minutes.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">まだ議事録はありません。</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {minutes.map((m) => (
            <li
              key={m.id}
              className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow"
            >
              <Link
                href={`/minutes/${m.id}`}
                className="text-lg font-semibold text-blue-600 hover:underline"
              >
                {m.title}
              </Link>
              <p className="mt-1 text-sm text-gray-600">
                会議の日付：{formatDate(m.meeting_date)}
              </p>
              {m.created_by_member_name && (
                <p className="text-sm text-gray-600">
                  作成者：
                  <span className={gradeNameClass(m.created_by_member_grade)}>
                    {m.created_by_member_name}
                  </span>
                </p>
              )}
              <p className="text-sm text-gray-600">
                最終更新：{formatDateTime(m.updated_at)}
              </p>
            </li>
          ))}
        </ul>
      )}

      <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">新しい議事録を作る</h2>
        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
            <p>
              議事録の作成者は記録され、削除は作成者と管理者だけが行えます。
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
            <label htmlFor="minute_title" className="mb-1 block text-sm font-medium text-gray-700">
              タイトル
            </label>
            <input id="minute_title" name="title" type="text" required className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
          </div>
          <div>
            <label htmlFor="minute_meeting_date" className="mb-1 block text-sm font-medium text-gray-700">
              会議の日付
            </label>
            <input id="minute_meeting_date" name="meeting_date" type="date" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
          </div>
          <button type="submit" disabled={isSubmitting} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {isSubmitting ? "作成中..." : "作成して編集する"}
          </button>
        </form>
      </section>
    </main>
  );
}
