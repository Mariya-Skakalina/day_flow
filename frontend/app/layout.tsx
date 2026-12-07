import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DayFlow — личный ритм дня",
  description: "DayFlow — личный ритм дня.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/favicon-v2-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-v2-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon-v2.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "DayFlow", statusBarStyle: "default" },
};

export const viewport:Viewport={themeColor:"#748950",width:"device-width",initialScale:1,viewportFit:"cover",interactiveWidget:"resizes-content"};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
