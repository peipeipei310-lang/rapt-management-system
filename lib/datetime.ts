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

// 秒まで含めて日本時間の部品を取り出すためのフォーマッター。
// localInputToIso が「この時刻は、東京では何時として表示されるか」を
// Intl（JavaScript に組み込まれた日時整形の仕組み）へ尋ねるために使う。
const tokyoPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

type TokyoParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

// Date が表す瞬間を、東京の年月日時分秒として取り出す。
function tokyoPartsOf(date: Date): TokyoParts {
  const parts = tokyoPartsFormatter.formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    // h23 では真夜中は 0 になる想定だが、環境差で 24 が返った場合は
    // 「その日の 0 時」として扱えるよう 24 で割った余りにそろえる。
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

// ある瞬間について、UTC と東京の時計表示の差（ミリ秒）を返す。
// 例えば東京が UTC より 9 時間進んでいる瞬間では 9 時間分を返す。
// Intl が返した東京の部品を「もし UTC の部品だったら」と仮に組み立て、
// もとの瞬間（秒単位）と比べることで差を求める。
function tokyoOffsetMs(date: Date): number {
  const secondMs = Math.floor(date.getTime() / 1000) * 1000;
  const p = tokyoPartsOf(new Date(secondMs));
  const representedAsUtcMs = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second
  );
  return representedAsUtcMs - secondMs;
}

// datetime-local 入力欄の文字列を、東京の壁時計の時刻として解釈し、
// その瞬間を表す ISO 文字列（UTC）に変換する。
//
// 入力欄の値（例：「2026-12-03T22:00」）にはタイムゾーンが含まれない。
// そのまま Supabase へ送ると、Postgres の timestamptz が文字列を UTC と
// 解釈してしまう。そこで保存前にこの関数を通し、東京の 22:00 が表す
// 本当の瞬間（UTC では 13:00）を ISO 文字列で返す。
//
// やり方：入力された年月日時分秒を、いったん「UTC の部品」と仮置きして
// Date.UTC で数値化する。次に、その数値が表す瞬間について Intl に
// 東京での表示を尋ね、UTC と東京の差を求める。仮置きした数値から差を
// 引くと、東京で入力どおりに表示される瞬間になる。最後にもう一度
// Intl で確認し、入力と一致しなければ変換できなかったものとして
// null を返す。実行しているブラウザやサーバーのタイムゾーンには
// 依存しない（差は毎回 Intl の Asia/Tokyo 指定から求めるため）。
// 空・null・形式が違う・存在しない日時は null を返す。
export function localInputToIso(
  value: string | null | undefined
): string | null {
  if (typeof value !== "string") return null;
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(
      value.trim()
    );
  if (!match) return null;

  const input = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6] ?? "0"),
  };
  const millisecond = Number((match[7] ?? "0").padEnd(3, "0"));

  if (
    input.month < 1 ||
    input.month > 12 ||
    input.day < 1 ||
    input.day > 31 ||
    input.hour > 23 ||
    input.minute > 59 ||
    input.second > 59
  ) {
    return null;
  }

  // 「UTC の部品」と仮置きしたときの数値。2月30日のような存在しない
  // 日付は Date.UTC が翌月へ繰り上げてしまうので、部品を読み戻して
  // 入力と一致するかを確認し、違う場合は変換しない。
  const wallSecondMs = Date.UTC(
    input.year,
    input.month - 1,
    input.day,
    input.hour,
    input.minute,
    input.second
  );
  const wallDate = new Date(wallSecondMs);
  if (
    wallDate.getUTCFullYear() !== input.year ||
    wallDate.getUTCMonth() + 1 !== input.month ||
    wallDate.getUTCDate() !== input.day ||
    wallDate.getUTCHours() !== input.hour ||
    wallDate.getUTCMinutes() !== input.minute ||
    wallDate.getUTCSeconds() !== input.second
  ) {
    return null;
  }

  // 仮置きした数値から東京と UTC の差を引く。差は候補となる瞬間の
  // 場所でもう一度求め直し、最大で 3 回まで確かめる（日本には現在
  // 夏時間がないため通常は 9 時間で一致するが、求め方自体は
  // タイムゾーン規則の変更にも追随できる形にしてある）。
  let candidateSecondMs = wallSecondMs;
  for (let i = 0; i < 3; i++) {
    const offset = tokyoOffsetMs(new Date(candidateSecondMs));
    const next = wallSecondMs - offset;
    if (next === candidateSecondMs) break;
    candidateSecondMs = next;
  }

  const candidate = new Date(candidateSecondMs + millisecond);
  const p = tokyoPartsOf(candidate);
  if (
    p.year !== input.year ||
    p.month !== input.month ||
    p.day !== input.day ||
    p.hour !== input.hour ||
    p.minute !== input.minute ||
    p.second !== input.second
  ) {
    return null;
  }
  return candidate.toISOString();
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
