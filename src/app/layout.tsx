import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "빨뚜 PvP 시뮬레이터 — 윙파이터 40초 전투 예측";
const description =
  "윙파이터 PvP 상대 스탯 스크린샷을 올리면 40초 승률, 구사일생 4분기, 역전 처방까지 바로 계산합니다. 실전 로그로 보정한 비공식 팬 툴, 빨뚜 제작.";

export const metadata: Metadata = {
  title,
  description,
  applicationName: "빨뚜 PvP 시뮬레이터",
  authors: [{ name: "빨뚜" }],
  creator: "빨뚜",
  keywords: ["윙파이터", "Wing Fighter", "PvP", "시뮬레이터", "승률", "빨뚜"],
  openGraph: {
    title,
    description,
    siteName: "빨뚜 PvP 시뮬레이터",
    type: "website",
    locale: "ko_KR",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#070a0e",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
