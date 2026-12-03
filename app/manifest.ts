import type { MetadataRoute } from "next";

// Webアプリマニフェスト（手順43）。
// ブラウザが /manifest.webmanifest として配信し、Android Chrome が
// 「ホーム画面に追加」のときの名前・アイコン・テーマ色をここから読み取る。
// アイコン画像は public/icons/ に置いた PNG を指す。
// 背景色とテーマ色は、アイコンの絵柄（黒地に白いロゴ）に合わせて黒にした。
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RAPT管理システム",
    short_name: "RAPT管理",
    description:
      "立命館大学飛行機研究会（RAPT）のイベント・シフト管理システム",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
