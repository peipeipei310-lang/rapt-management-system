"use client";

// カレンダーの色を選ぶ部品（手順31）。
// イベント作成フォームと編集フォームの両方から使うため、共通部品にしました。
// 色は「#2563eb」のような16進数カラーコードで親（フォーム）に渡します。
// 「指定なし」を選ぶと null（色の指定なし）になります。

// 選べる色のプリセット（名前はボタンの説明用）。
export const EVENT_COLOR_PRESETS: { name: string; value: string }[] = [
  { name: "青", value: "#2563eb" },
  { name: "緑", value: "#16a34a" },
  { name: "赤", value: "#dc2626" },
  { name: "オレンジ", value: "#ea580c" },
  { name: "紫", value: "#9333ea" },
  { name: "ピンク", value: "#db2777" },
  { name: "ティール", value: "#0d9488" },
  { name: "グレー", value: "#6b7280" },
];

const labelClass = "mb-1 block text-sm font-medium text-gray-700";

export default function ColorPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (color: string | null) => void;
}) {
  return (
    <div>
      <span className={labelClass}>カレンダーの色</span>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={
            value === null
              ? "rounded-lg border border-gray-800 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 ring-2 ring-gray-800 ring-offset-2"
              : "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          }
        >
          指定なし
        </button>
        {EVENT_COLOR_PRESETS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            title={preset.name}
            aria-label={`色：${preset.name}`}
            onClick={() => onChange(preset.value)}
            style={{ backgroundColor: preset.value }}
            className={
              value === preset.value
                ? "h-8 w-8 rounded-lg ring-2 ring-gray-800 ring-offset-2"
                : "h-8 w-8 rounded-lg ring-1 ring-gray-300 hover:ring-gray-400"
            }
          />
        ))}
      </div>
      <p className="mt-1 text-xs text-gray-500">
        カレンダーでこのイベントを表示するときの色です。指定なしの場合は、参加済み＝緑、その他＝青で表示されます。
      </p>
    </div>
  );
}
