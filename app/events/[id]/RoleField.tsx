"use client";

import { useState } from "react";

// 役割を選ぶ入力部品（手順30）。
// 参加登録の部品（ParticipationSection）とシフトの部品（ShiftsSection）の
// 両方から使うため、共通部品にしました。
//
// 動き：
//   - イベントに登録された役割の候補が select（プルダウン）の選択肢になる。
//   - 最後の選択肢「その他（自由入力）」を選ぶと、その下に自由入力欄が出る。
//   - フォーム送信のときに読まれる値は、隠し入力（type="hidden"、name="role"）
//     に入った「最終的に決まった役割」なので、親のフォームは今までどおり
//     formData.get("role") で読み取れる。
//   - required が false のフォーム（参加登録）では、先頭に「選択しない」
//     という空の選択肢が付く。

const OTHER_VALUE = "__other__";

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";

export default function RoleField({
  candidates,
  defaultValue,
  idPrefix,
  label,
  required = false,
}: {
  candidates: string[];
  defaultValue?: string | null;
  idPrefix: string;
  label: string;
  required?: boolean;
}) {
  // 最初に選ばれている選択肢を、保存済みの値（defaultValue）から決める：
  //   - 値が無い → 空（required のときは候補の先頭）
  //   - 値が候補の中にある → その候補
  //   - 値が候補に無い（昔に自由入力で保存された役割）→「その他」で、
  //     自由入力欄にその値を入れておく
  const [selected, setSelected] = useState<string>(() => {
    if (!defaultValue) {
      return required && candidates.length > 0 ? candidates[0] : "";
    }
    return candidates.includes(defaultValue) ? defaultValue : OTHER_VALUE;
  });
  const [freeText, setFreeText] = useState<string>(
    defaultValue && !candidates.includes(defaultValue) ? defaultValue : ""
  );

  // フォームに渡る最終的な役割：「その他」なら自由入力の文字、それ以外は選んだ候補
  const resolved = selected === OTHER_VALUE ? freeText : selected;

  return (
    <div>
      <label htmlFor={`${idPrefix}_select`} className={labelClass}>
        {label}
      </label>
      <select
        id={`${idPrefix}_select`}
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        required={required}
        className={inputClass}
      >
        {!required && <option value="">選択しない</option>}
        {candidates.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        <option value={OTHER_VALUE}>その他（自由入力）</option>
      </select>
      {selected === OTHER_VALUE && (
        <input
          type="text"
          value={freeText}
          onChange={(e) => setFreeText(e.target.value)}
          placeholder="役割を入力してください"
          aria-label={label}
          className={`${inputClass} mt-2`}
        />
      )}
      <input type="hidden" name="role" value={resolved} />
    </div>
  );
}
