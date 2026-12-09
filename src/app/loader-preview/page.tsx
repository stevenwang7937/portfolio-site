import type { Metadata } from "next";
import FallingLights from "@/components/fallinglights";

export const metadata: Metadata = {
  title: "Loader preview",
  robots: { index: false, follow: false },
};

// Full-screen, never-ending view of the loading effect, for tuning it.
export default function LoaderPreview() {
  return (
    <main style={{ position: "fixed", inset: 0, background: "#0a1113" }}>
      <FallingLights />
    </main>
  );
}
