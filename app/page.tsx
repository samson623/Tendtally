import type { Metadata } from "next";
import { TendTallyApp } from "./tendtally-app";

export const metadata: Metadata = {
  title: "TendTally — Care work, clearly accounted for",
  description:
    "Track the time, miles, expenses, and shared effort behind caring for someone you love.",
};

export default function Home() {
  return <TendTallyApp />;
}
