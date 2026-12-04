"use client";

import type { ReactNode } from "react";
import type { ThemeVars } from "./theme";

export type StatCardData = {
  label: string;
  value: ReactNode;
  color?: string;
  note?: string;
};

export function StatGrid({ V, shadow, cards }: { V: ThemeVars; shadow: string; cards: StatCardData[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}>
      {cards.map((card) => (
        <div key={card.label} style={{ background: V.card, border: `1px solid ${V.border}`, borderRadius: 14, padding: "14px 12px", boxShadow: shadow, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 500, color: V.muted }}>{card.label}</div>
          <div style={{ fontSize: "clamp(15px, 3.8vw, 22px)", fontWeight: 700, color: card.color ?? V.text, marginTop: 4, lineHeight: 1.25, overflowWrap: "anywhere" }}>{card.value}</div>
          {card.note && <div style={{ fontSize: 10, color: V.faint, marginTop: 3 }}>{card.note}</div>}
        </div>
      ))}
    </div>
  );
}
