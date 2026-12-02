"use client";

import { useState } from "react";

// 役割の候補を編集する部品（手順30、手順35で必要人数を追加）。
// イベント作成フォームと編集フォームの両方から使うため、共通部品にしました。
// 候補の一覧そのものは親（フォーム）が持ち、この部品は「入力欄＋追加ボタン」と
// 「候補の一覧（名前＋必要人数の入力欄＋削除ボタン）」を表示して、
// 追加・削除・人数変更のたびに親へ知らせます。
// データベースへの保存は親が行います。
//
// 候補1つは { name, requiredCount } の組です（手順35）。
// requiredCount は「その役割に最低何人必要か」で、null は「未設定」です。

export type RoleCandidate = {
  name: string;
  requiredCount: number | null;
};

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";

export default function RoleCandidatesEditor({
  roles,
  onChange,
}: {
  roles: RoleCandidate[];
  onChange: (roles: RoleCandidate[]) => void;
}) {
  // 入力欄に今打たれている文字
  const [input, setInput] = useState("");

  function addRole() {
    const name = input.trim();
    if (!name) return;
    // 同じ名前の候補が既にある場合は追加しない
    if (roles.some((r) => r.name === name)) {
      setInput("");
      return;
    }
    onChange([...roles, { name, requiredCount: null }]);
    setInput("");
  }

  function removeRole(name: string) {
    onChange(roles.filter((r) => r.name !== name));
  }

  // 必要人数の入力が変わったら、その候補の requiredCount だけ差し替える。
  // 空文字・0未満・数字でない入力は「未設定（null）」として扱う。
  function changeRequiredCount(name: string, raw: string) {
    const parsed = Number.parseInt(raw, 10);
    const next =
      raw.trim() === "" || Number.isNaN(parsed) || parsed < 0 ? null : parsed;
    onChange(
      roles.map((r) => (r.name === name ? { ...r, requiredCount: next } : r))
    );
  }

  return (
    <div>
      <span className={labelClass}>役割の候補</span>
      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // 入力欄で Enter を押してもフォーム全体は送信せず、
            // 「追加」と同じ動作にする
            if (e.key === "Enter") {
              e.preventDefault();
              addRole();
            }
          }}
          placeholder="例：受付"
          className={inputClass}
        />
        <button
          type="button"
          onClick={addRole}
          className="shrink-0 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          追加
        </button>
      </div>
      {roles.length > 0 && (
        <ul className="mt-2 space-y-2">
          {roles.map((role) => (
            <li
              key={role.name}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800"
            >
              <span className="font-medium">{role.name}</span>
              <label
                htmlFor={`required_count_${role.name}`}
                className="ml-2 text-xs text-blue-700"
              >
                必要人数
              </label>
              <input
                id={`required_count_${role.name}`}
                type="number"
                min={0}
                step={1}
                value={role.requiredCount ?? ""}
                onChange={(e) => changeRequiredCount(role.name, e.target.value)}
                placeholder="未設定"
                className="w-24 rounded-lg border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
              <span className="text-xs text-blue-700">人</span>
              <button
                type="button"
                onClick={() => removeRole(role.name)}
                aria-label={`${role.name}を候補から削除`}
                className="ml-auto font-bold text-blue-400 hover:text-blue-700"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-gray-500">
        ここで登録した候補が、参加登録の「希望する役割」とシフト作成の「役割」の選択肢になります。候補が無くても、あとから自由入力で登録できます。「必要人数」を入れると、イベント詳細ページで役割ごとの充足・不足が分かるようになります（空欄＝未設定）。
      </p>
    </div>
  );
}
