"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  VariantCartography,
  type VariantId,
} from "@/components/moodboards/VariantCartography";
import { VariantEditorial } from "@/components/moodboards/VariantEditorial";
import { VariantTwilight } from "@/components/moodboards/VariantTwilight";

function MoodboardsRouter() {
  const searchParams = useSearchParams();
  const q = searchParams.get("variant");
  const initial: VariantId = q === "2" || q === "3" ? q : "1";
  const [active, setActive] = useState<VariantId>(initial);

  if (active === "2") {
    return <VariantEditorial active={active} onSelect={setActive} />;
  }
  if (active === "3") {
    return <VariantTwilight active={active} onSelect={setActive} />;
  }
  return <VariantCartography active={active} onSelect={setActive} />;
}

export default function MoodboardsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[#C9D1CE] flex items-center justify-center font-mono text-xs text-[#1B2321]">
          Loading PRANA-108 Architectural Mood Boards...
        </div>
      }
    >
      <MoodboardsRouter />
    </Suspense>
  );
}
