"use client";

import { FormEvent } from "react";
import { useRouter } from "next/navigation";

// 入力欄とラベルの見た目（このページ共通）
const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";

export default function LoginPage() {
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    const memberId = formData.get("member_id");
    const name = formData.get("name");
    // 回生（手順38）：1回生・2回生・3回生の3択。数字として保存する。
    // 回生は、名前を回生ごとの色で表示したり、出席記録の表で
    // 回生順に並べたりするために使う。
    const grade = Number(formData.get("grade"));

    localStorage.setItem(
      "circle-manager-member",
      JSON.stringify({ id: memberId, name: name, grade: grade })
    );

    router.push("/");
    router.refresh();
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <div className="mx-auto max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold md:text-3xl">ログイン</h1>
        <p className="mt-4 text-sm text-gray-600">
          会員IDと名前と回生を入力してください。次回からは入力不要になります。
        </p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
          <button
            type="submit"
            className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            ログイン
          </button>
        </form>
      </div>
    </main>
  );
}
