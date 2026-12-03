import React from "react";
import appIconUrl from "../assets/app-icon.png";

export const CATEGORY_COLORS: Record<string, string> = {
  Politics: "var(--cat-politics)",
  Spirits: "var(--cat-spirits)",
  Military: "var(--cat-military)",
  Industry: "var(--cat-industry)",
  Research: "var(--cat-research)",
  Events: "var(--cat-events)",
  War: "var(--cat-war)",
  Map: "var(--cat-map)",
  Diplomacy: "var(--cat-diplomacy)",
  Logic: "var(--cat-custom)",
  Custom: "var(--cat-custom)",
  Meta: "#94a3b8",
};

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? "var(--accent)";
}

export const StudioEmblem: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <img
    src={appIconUrl}
    width={size}
    height={size}
    alt=""
    draggable={false}
    style={{
      width: size,
      height: size,
      flexShrink: 0,
      display: "block",
      objectFit: "contain",
      userSelect: "none",
    }}
    aria-hidden="true"
  />
);
