import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NEUROWEAVE | Neuroscience Research Workspace",
  description:
    "A multimodal neuroscience research concept connecting EEG, MRI, scientific evidence and reproducible computational experiments.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
