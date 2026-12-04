"use client";

import type { ReactNode } from "react";
import type { ThemeVars } from "./theme";

export function GroupCard({
  V,
  shadow,
  group,
  itemCount,
  overdueCount = 0,
  isCollapsed,
  onToggleCollapse,
  currLabel,
  total,
  paid,
  waived,
  due,
  remittanceSlot,
  children,
}: {
  V: ThemeVars;
  shadow: string;
  isDark: boolean;
  isMobile: boolean;
  group: string;
  itemCount: number;
  overdueCount?: number;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  currLabel: string;
  total: number;
  paid: number;
  waived: number;
  due: number;
  remittanceSlot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div style={{ background: V.card, border: `1px solid ${V.border}`, borderRadius: 14, overflow: "hidden", boxShadow: shadow }}>
      <div
        onClick={onToggleCollapse}
        role="button"
        aria-expanded={!isCollapsed}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggleCollapse();
          }
        }}
        style={{
          padding: "16px",
          borderBottom: isCollapsed ? undefined : `1px solid ${V.border}`,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          background: V.card,
          cursor: "pointer",
          userSelect: "none",
        }}
      >
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: V.faint, transition: "transform 0.2s", display: "inline-block", transform: isCollapsed ? "rotate(-90deg)" : "rotate(0deg)" }}>▾</span>
          <span style={{ fontSize: 17, fontWeight: 700 }}>{group}</span>
          <span style={{ fontSize: 12, color: V.faint }}>{itemCount} bills{overdueCount > 0 && <span style={{color:V.neg}}> · {overdueCount} overdue</span>}</span>
        </div>
        <div style={{ display: "grid", gap: 6, fontSize: 13, color: V.muted }}>
          {[[ "Total", total ], [ "Paid", paid ], ...(waived ? [["Waived", waived]] : []), ["Pending", due]].map(([label, value]) => (
            <div key={String(label)} style={{display:"flex",justifyContent:"space-between",gap:12}}>
              <span>{label}</span><strong style={{color:label==="Paid"?V.pos:label==="Pending"&&due>0?V.warn:V.text}}>{currLabel} {Number(value).toLocaleString("en-AE",{minimumFractionDigits:2,maximumFractionDigits:2})}</strong>
            </div>
          ))}
        </div>
      </div>

      {!isCollapsed && remittanceSlot}
      {!isCollapsed && children}
    </div>
  );
}
