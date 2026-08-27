import { Fira_Code as FontMono } from "next/font/google";
import { GeistPixelSquare } from "geist/font/pixel";

export const fontSans = GeistPixelSquare;

export const fontMono = FontMono({
  subsets: ["latin"],
  variable: "--font-mono",
});
