// 日時表示の共通部品（手順28）。
//
// データベースに保存されている日時は、UTC（世界標準時）の文字列
// （例：2026-12-03T06:30:00+00:00）です。これをそのまま画面に出すと
// 分かりにくいだけでなく、日本時間より 9 時間ずれた時刻に見えてしまいます。
// このファイルの関数が、すべての日時を日本時間（Asia/Tokyo）に直して
// 「2026年12月3日（木）15:30」のような読みやすい形に整えます。
//
// タイムゾーンは Asia/Tokyo に固定しています。メンバー全員が日本にいる
// 前提で、サーバー側で描画されるページでも、見る人のブラウザの設定に
// 左右されず、必ず日本時間で表示されるようにするためです。

const TIME_ZONE = "Asia/Tokyo";

// 年月日・曜日・時分を部品ごとに取り出すためのフォーマッター。
// formatToParts を使うと、「2026」「12」「3」「木」「15」「30」のように
// 部品が分かれて返ってくるので、好きな並びに組み立て直せます。
const partsFormatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

type DateParts = {
  year: string;
  month: string;
  day: string;
  weekday: string;
  hour: string;
  minute: string;
};

// 文字列を Date に変換する。null・空・解釈できない文字列なら null を返す。
function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Date から日本時間の部品（年月日・曜日・時分）を取り出す。
function partsOf(d: Date): DateParts {
  const parts = partsFormatter.formatToParts(d);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    weekday: get("weekday"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

// 同じ日本時間の日かどうかを比べるためのキー（例：「2026-12-3」）。
function dayKey(p: DateParts): string {
  return `${p.year}-${p.month}-${p.day}`;
}

// 「2026年12月3日（木）15:30」の形にする。値が無い・解釈できない場合は「未設定」。
export function formatDateTime(value: string | null | undefined): string {
  const d = parseDate(value);
  if (!d) return "未設定";
  const p = partsOf(d);
  return `${p.year}年${p.month}月${p.day}日（${p.weekday}）${p.hour}:${p.minute}`;
}

// 「2026年12月3日（木）」の形にする（日付だけを表示したい場所用）。
// 議事録の meeting_date のような「日付だけの文字列（2026-12-03）」は、
// UTC の真夜中として解釈され、日本時間では同じ日の午前9時になるため、
// 日付がずれることはありません。
export function formatDate(value: string | null | undefined): string {
  const d = parseDate(value);
  if (!d) return "未設定";
  const p = partsOf(d);
  return `${p.year}年${p.month}月${p.day}日（${p.weekday}）`;
}

// 「15:30」の形にする（時刻だけを表示したい場所用）。
export function formatTime(value: string | null | undefined): string {
  const d = parseDate(value);
  if (!d) return "未設定";
  const p = partsOf(d);
  return `${p.hour}:${p.minute}`;
}

// 開始〜終了の範囲を1つの文字列にする。
//   同じ日の範囲：「2026年12月3日（木）15:30〜15:50」
//   日をまたぐ範囲：「2026年12月3日（木）15:30〜12月4日（金）10:00」
//     （左側だけ年まで含む完全な形、右側は月日と時刻だけ）
// どちらか片方しか無い場合は、その1つを完全な形で表示する。
// 両方とも無い場合は「未設定」。
export function formatTimeRange(
  start: string | null | undefined,
  end: string | null | undefined
): string {
  const startDate = parseDate(start);
  const endDate = parseDate(end);

  if (!startDate && !endDate) return "未設定";
  if (!startDate) return formatDateTime(end);
  if (!endDate) return formatDateTime(start);

  const sp = partsOf(startDate);
  const ep = partsOf(endDate);
  const left = `${sp.year}年${sp.month}月${sp.day}日（${sp.weekday}）${sp.hour}:${sp.minute}`;

  if (dayKey(sp) === dayKey(ep)) {
    return `${left}〜${ep.hour}:${ep.minute}`;
  }
  return `${left}〜${ep.month}月${ep.day}日（${ep.weekday}）${ep.hour}:${ep.minute}`;
}

// 2つの日時が日本時間で何日分にまたがるかを調べるときなどに使う、
// 日付キーの組を作る内部関数（手順32の表表示で「日付を出すか」を決める）。
export function jstDayKey(value: string | null | undefined): string | null {
  const d = parseDate(value);
  if (!d) return null;
  return dayKey(partsOf(d));
}
