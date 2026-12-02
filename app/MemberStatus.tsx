"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   localStorage はブラウザ側でしか読めないため、表示直後（useEffect）に
   読み取って状態へ入れるのがこの部品の役割。そのためこのルールは無効化する。 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Member = {
  id: string;
  name: string;
};

export default function MemberStatus() {
  const router = useRouter();
  const [member, setMember] = useState<Member | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      try {
        setMember(JSON.parse(saved) as Member);
      } catch {
        setMember(null);
      }
    }
    setLoaded(true);
  }, []);

  function handleLogout() {
    localStorage.removeItem("circle-manager-member");
    setMember(null);
    router.refresh();
  }

  if (!loaded) {
    return null;
  }

  if (!member) {
    return (
      <p className="text-sm">
        <Link href="/login" className="text-blue-600 hover:underline">
          ログイン（名前を登録）
        </Link>
      </p>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <p className="text-gray-700">
        ログイン中：{member.name}（会員ID：{member.id}）
      </p>
      <button
        type="button"
        onClick={handleLogout}
        className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
      >
        ログアウト
      </button>
    </div>
  );
}
