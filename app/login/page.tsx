"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchMemberById, registerMember } from "@/lib/memberAccount";

// 入力欄とラベルの見た目（このページ共通）
const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";
const submitButtonClass =
  "w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";

// ログインの方法（手順46）：
//   - ログイン：会員IDだけを入力する。members テーブルに登録された
//     名前・回生でログインする。登録されていない会員IDでは
//     ログインできない（打ち間違いで別人が生まれるのを防ぐため）。
//   - アカウント登録：会員ID・名前・回生を入力して、members
//     テーブルにアカウントを作る。作れたら、そのままログインする。
// どちらの場合も、ブラウザ（localStorage）に覚える形
// { id, name, grade } は今までどおりです。
// ログインは「名前をいちいち打ち込む手間を省くための便利機能」で、
// パスワードによる本人確認は行いません。

type Mode = "login" | "register";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // ログインできたら、登録された名前・回生と一緒にブラウザへ覚えて、
  // トップページへ移動する。
  function completeLogin(member: { id: string; name: string; grade: number | null }) {
    localStorage.setItem(
      "circle-manager-member",
      JSON.stringify({ id: member.id, name: member.name, grade: member.grade })
    );
    router.push("/");
    router.refresh();
  }

  // ログイン：会員IDだけを members テーブルで引く。
  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const formData = new FormData(event.currentTarget);
    const memberId = String(formData.get("member_id") ?? "").trim();
    if (!memberId) {
      setMessage("会員IDを入力してください");
      return;
    }
    setBusy(true);
    const result = await fetchMemberById(supabase, memberId);
    setBusy(false);
    if (result.status === "found") {
      completeLogin(result.member);
    } else if (result.status === "not_found") {
      setMessage(
        "このIDはまだ登録されていません。先にアカウント登録をしてください"
      );
    } else {
      setMessage(`会員情報を確認できませんでした：${result.message}`);
    }
  }

  // アカウント登録：members テーブルに1行作る。作れたらそのままログイン。
  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const formData = new FormData(event.currentTarget);
    const memberId = String(formData.get("member_id") ?? "").trim();
    const name = String(formData.get("name") ?? "").trim();
    // 回生（手順38）：1回生・2回生・3回生の3択。数字として保存する。
    const grade = Number(formData.get("grade"));
    if (!memberId || !name || !(grade >= 1 && grade <= 3)) {
      setMessage("会員ID・名前・回生をすべて入力してください");
      return;
    }
    setBusy(true);
    const result = await registerMember(supabase, {
      id: memberId,
      name,
      grade,
    });
    setBusy(false);
    if (result.ok) {
      completeLogin(result.member);
    } else if (result.reason === "taken") {
      setMessage("このIDは既に登録されています");
    } else {
      setMessage(`アカウント登録に失敗しました：${result.message}`);
    }
  }

  function switchMode(next: Mode) {
    setMode(next);
    setMessage("");
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <div className="mx-auto max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold md:text-3xl">
          {mode === "login" ? "ログイン" : "アカウント登録"}
        </h1>
        {message && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {message}
          </p>
        )}
        {mode === "login" ? (
          <>
            <p className="mt-4 text-sm text-gray-600">
              会員IDだけを入力してください。名前と回生は、登録されたものが
              使われます。次回からは入力不要になります。
            </p>
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="member_id" className={labelClass}>
                  会員ID
                </label>
                <input
                  id="member_id"
                  name="member_id"
                  type="text"
                  required
                  className={inputClass}
                />
              </div>
              <button type="submit" disabled={busy} className={submitButtonClass}>
                ログイン
              </button>
            </form>
            <p className="mt-6 text-sm text-gray-600">
              まだアカウントが無い人は、先に登録してください。
            </p>
            <button
              type="button"
              onClick={() => switchMode("register")}
              className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              アカウント登録はこちら
            </button>
          </>
        ) : (
          <>
            <p className="mt-4 text-sm text-gray-600">
              会員ID・名前・回生を登録します。会員IDは他の人と重複できません。
              登録できたら、そのままログインします。
            </p>
            <form onSubmit={handleRegister} className="mt-6 space-y-4">
              <div>
                <label htmlFor="member_id" className={labelClass}>
                  会員ID
                </label>
                <input
                  id="member_id"
                  name="member_id"
                  type="text"
                  required
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="name" className={labelClass}>
                  名前
                </label>
                <input
                  id="name"
                  name="name"
                  type="text"
                  required
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="grade" className={labelClass}>
                  回生
                </label>
                <select
                  id="grade"
                  name="grade"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    選んでください
                  </option>
                  <option value="1">1回生</option>
                  <option value="2">2回生</option>
                  <option value="3">3回生</option>
                </select>
              </div>
              <button type="submit" disabled={busy} className={submitButtonClass}>
                登録してログイン
              </button>
            </form>
            <button
              type="button"
              onClick={() => switchMode("login")}
              className="mt-6 w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              ログインはこちら
            </button>
          </>
        )}
      </div>
    </main>
  );
}
