import { Mukta, Tiro_Devanagari_Hindi } from "next/font/google";

/** UI font: Mukta covers Latin and Devanagari with one family. */
export const mukta = Mukta({
  subsets: ["latin", "devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mukta",
  display: "swap",
});

/** Display font for headings and gift cards. */
export const tiro = Tiro_Devanagari_Hindi({
  subsets: ["latin", "devanagari"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-tiro",
  display: "swap",
});
