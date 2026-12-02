"use client";

import { FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    const memberId = formData.get("member_id");
    const name = formData.get("name");

    localStorage.setItem(
      "circle-manager-member",
      JSON.stringify({ id: memberId, name: name })
    );

    router.push("/");
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-bold">ログイン</h1>
      <p className="mt-4">
        会員IDと名前を入力してください。次回からは入力不要になります。
      </p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="member_id">会員ID</label>
          <input
            id="member_id"
            name="member_id"
            type="text"
            required
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="name">名前</label>
          <input
            id="name"
            name="name"
            type="text"
            required
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </div>
        <button
          type="submit"
          className="rounded bg-blue-600 px-4 py-2 text-white"
        >
          ログイン
        </button>
      </form>
    </main>
  );
}
