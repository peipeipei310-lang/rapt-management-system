"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   localStorage はブラウザ側でしか読めないため、表示直後（useEffect）に
   読み取って状態へ入れるのがこの部品の役割。そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { updateMemberProfile } from "@/lib/memberAccount";
import { gradeLabel } from "@/lib/grade";

type Member = {
  id: string;
  name: string;
  // 回生（1・2・3）。分からなければ null。
  grade: number | null;
};

// localStorage の中身を Member の形に整える。回生は 1・2・3 の
// 整数だけを採用し、それ以外は null（不明）にする。
function parseMember(raw: string): Member | null {
  try {
    const data = JSON.parse(raw) as {
      id?: unknown;
      name?: unknown;
      grade?: unknown;
    };
    if (typeof data.id !== "string" || typeof data.name !== "string") {
      return null;
    }
    return {
      id: data.id,
      name: data.name,
      grade:
        data.grade === 1 || data.grade === 2 || data.grade === 3
          ? data.grade
          : null,
    };
  } catch {
    return null;
  }
}

const smallButtonClass =
  "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50";
const editInputClass =
  "rounded-lg border border-gray-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

export default function MemberStatus() {
  const router = useRouter();
  const [member, setMember] = useState<Member | null>(null);
  const [loaded, setLoaded] = useState(false);
  // 「名前・回生を変更」フォームの開閉と、その入力内容・結果メッセージ
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editGrade, setEditGrade] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      setMember(parseMember(saved));
    }
    setLoaded(true);
  }, []);

  function handleLogout() {
    localStorage.removeItem("circle-manager-member");
    setMember(null);
    setEditing(false);
    router.refresh();
  }

  function openEdit() {
    if (!member) return;
    setEditName(member.name);
    setEditGrade(member.grade === null ? "" : String(member.grade));
    setEditMessage("");
    setEditing(true);
  }

  // 名前・回生の変更（手順46）：members テーブルの自分の行と、
  // ブラウザに覚えている内容の両方を書き換える。
  // members 側の更新に失敗したら（phase9.sql 未実行など）、
  // ブラウザ側も書き換えず、失敗したことをそのまま表示する。
  // 過去の記録に残っている名前・回生は書き換えない（その時点の控え）。
  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!member) return;
    const name = editName.trim();
    const grade = editGrade === "" ? null : Number(editGrade);
    if (!name) {
      setEditMessage("名前を入力してください");
      return;
    }
    setSaving(true);
    const result = await updateMemberProfile(supabase, {
      id: member.id,
      name,
      grade,
    });
    setSaving(false);
    if (!result.ok) {
      setEditMessage(`保存に失敗しました：${result.message}`);
      return;
    }
    const updated: Member = { id: member.id, name, grade };
    localStorage.setItem("circle-manager-member", JSON.stringify(updated));
    setMember(updated);
    setEditing(false);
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

  if (editing) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="flex flex-wrap items-center gap-2 text-sm"
      >
        <label className="flex items-center gap-1 text-gray-700">
          名前
          <input
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
            className={`${editInputClass} w-32`}
          />
        </label>
        <label className="flex items-center gap-1 text-gray-700">
          回生
          <select
            value={editGrade}
            onChange={(e) => setEditGrade(e.target.value)}
            className={editInputClass}
          >
            <option value="">不明</option>
            <option value="1">1回生</option>
            <option value="2">2回生</option>
            <option value="3">3回生</option>
          </select>
        </label>
        <button type="submit" disabled={saving} className={smallButtonClass}>
          保存
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className={smallButtonClass}
        >
          キャンセル
        </button>
        {editMessage && <p className="w-full text-xs text-red-600">{editMessage}</p>}
      </form>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <p className="text-gray-700">
        ログイン中：{member.name}（会員ID：{member.id}
        {gradeLabel(member.grade) ? `・${gradeLabel(member.grade)}` : ""}）
      </p>
      <button type="button" onClick={openEdit} className={smallButtonClass}>
        名前・回生を変更
      </button>
      <button type="button" onClick={handleLogout} className={smallButtonClass}>
        ログアウト
      </button>
    </div>
  );
}
