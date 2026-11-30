"use client";

import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { SeatMapElement, SeatMapLayoutDoc, SeatMapTierLook } from "@hi/shared";
import { TierSymbolShape } from "./SeatMapSymbols";

export type SeatState = "available" | "unavailable" | "selected" | "staff" | "hidden";
export type DesignHandle = "move" | "resize" | "rotate";

const NAVY = "#101D4B";
const LINE = "#475569";
const WALL = "#1E293B";
const SOFT = "#94A3B8";

function tierLook(tiers: SeatMapTierLook[], id?: string): SeatMapTierLook {
  return tiers.find((tier) => tier.id === id) || { id: "basic", name: "Seat", color: "#64748B", symbol: "circle" };
}

/** Place an element: move to its corner, then rotate around its own center. */
function transformFor(item: SeatMapElement) {
  return `translate(${item.x} ${item.y})${item.rotation ? ` rotate(${item.rotation} ${item.w / 2} ${item.h / 2})` : ""}`;
}

function Structure({ item, showLabels }: { item: SeatMapElement; showLabels: boolean }) {
  const { w, h } = item;
  switch (item.kind) {
    case "zone": {
      const fill = item.variant === "service" ? "#F1F5F9" : item.variant === "porch" ? "#FFFFFF" : "#F8FAFC";
      return (
        <g>
          <rect width={w} height={h} fill={fill} stroke={item.variant === "porch" ? "#CBD5E1" : "none"} strokeDasharray={item.variant === "porch" ? "3 3" : undefined} />
          {showLabels && item.label ? (
            <text x={8} y={16} fill={SOFT} fontSize="9" fontWeight="600" letterSpacing="0.06em">{item.label.toUpperCase()}</text>
          ) : null}
        </g>
      );
    }
    case "wall":
      return item.variant === "partition"
        ? <rect width={w} height={h} fill="#334155" />
        : <rect width={w} height={h} fill="url(#hic-v2-hatch)" stroke={WALL} strokeWidth="1.6" />;
    case "window": {
      const vertical = h > w;
      return (
        <g>
          <rect width={w} height={h} fill="#FFFFFF" stroke={WALL} strokeWidth="1.4" />
          {vertical
            ? <line x1={w / 2} y1={0} x2={w / 2} y2={h} stroke="#64748B" strokeWidth="1.2" />
            : <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="#64748B" strokeWidth="1.2" />}
        </g>
      );
    }
    case "door":
      return (
        <g>
          <line x1={0} y1={0} x2={w} y2={0} stroke={WALL} strokeWidth="2" />
          <path d={`M ${w} 0 A ${w} ${h} 0 0 1 0 ${h}`} fill="none" stroke={SOFT} strokeWidth="1.2" strokeDasharray="3 2" />
        </g>
      );
    case "desk":
      return <rect width={w} height={h} rx={item.variant === "reception" || item.variant === "office" ? 2 : 6} fill="#FFFFFF" stroke={item.variant ? "#334155" : LINE} strokeWidth="1.3" />;
    case "table":
      return <rect width={w} height={h} rx={10} fill="#FFFFFF" stroke="#334155" strokeWidth="1.5" />;
    case "divider":
      return <rect width={w} height={h} fill="#E2E8F0" stroke={SOFT} strokeWidth="1" strokeDasharray="4 3" />;
    case "label":
      return <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fill={LINE} fontSize="11" fontWeight="600">{item.label}</text>;
    case "fixture":
      return <Fixture item={item} showLabels={showLabels} />;
    default:
      return null;
  }
}

function Fixture({ item, showLabels }: { item: SeatMapElement; showLabels: boolean }) {
  const { w, h } = item;
  const label = showLabels && item.label ? (
    <text x={w / 2} y={h / 2 + 3} textAnchor="middle" fill="#64748B" fontSize="8.5" fontWeight="600">{item.label}</text>
  ) : null;
  switch (item.variant) {
    case "tv":
      return <rect width={w} height={h} rx={1} fill="#334155" />;
    case "sofa":
      return (
        <g>
          <rect width={w} height={h} rx={6} fill="#FFFFFF" stroke={LINE} strokeWidth="1.4" />
          <line x1={10} y1={4} x2={10} y2={h - 4} stroke={LINE} strokeWidth="1.1" />
          {label}
        </g>
      );
    case "restroom":
      return (
        <g>
          <ellipse cx={w / 2} cy={h * 0.2} rx={Math.min(14, w / 3)} ry={10} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
          <rect x={w / 2 - 13} y={h * 0.62} width={26} height={30} rx={4} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
        </g>
      );
    case "kitchen":
      return (
        <g>
          <rect width={w} height={h} fill="#FFFFFF" stroke={LINE} strokeWidth="1.3" />
          <rect x={6} y={6} width={Math.max(10, w * 0.22)} height={h - 12} rx={2} fill="#F8FAFC" stroke={LINE} strokeWidth="1" />
          <circle cx={w * 0.62} cy={h / 2} r={Math.min(10, h / 3)} fill="none" stroke={LINE} strokeWidth="1.1" />
          {showLabels && item.label ? (
            <text x={w / 2} y={h + 12} textAnchor="middle" fill="#64748B" fontSize="8.5" fontWeight="600">{item.label}</text>
          ) : null}
        </g>
      );
    default:
      return (
        <g>
          <rect width={w} height={h} rx={6} fill="#FFFFFF" stroke="#64748B" strokeWidth="1.2" strokeDasharray="4 2" />
          {label}
        </g>
      );
  }
}

function SeatGlyph({ item, look, state }: { item: SeatMapElement; look: SeatMapTierLook; state: SeatState }) {
  const { w, h } = item;
  const size = Math.min(w, h);
  const x = (w - size) / 2;
  const y = (h - size) / 2;
  let fill = "#FFFFFF";
  let stroke = look.color;
  let symbolFill = look.color;
  let dash: string | undefined;
  if (state === "selected") {
    fill = NAVY;
    stroke = NAVY;
    symbolFill = "#FFFFFF";
  } else if (state === "unavailable") {
    fill = "#F1F5F9";
    stroke = "#CBD5E1";
    symbolFill = "#CBD5E1";
  } else if (state === "staff") {
    fill = "#F1F5F9";
    stroke = "#94A3B8";
    dash = "3 2";
  }
  return (
    <g data-seat-state={state}>
      {/* seat back, shows which way the seat faces */}
      <rect x={x + 3} y={y - 4} width={size - 6} height={7} rx={3.5} fill={state === "selected" ? NAVY : state === "available" ? look.color : "#CBD5E1"} opacity={state === "available" ? 0.55 : 1} />
      <rect x={x} y={y} width={size} height={size} rx={size * 0.28} fill={fill} stroke={stroke} strokeWidth={state === "selected" ? 2.5 : 2} strokeDasharray={dash} />
      <g transform={`translate(${w / 2} ${h / 2})${item.rotation ? ` rotate(${-item.rotation})` : ""}`}>
        {state === "selected" ? (
          <path d="M -6 0.5 L -2 4.5 L 6.5 -4" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        ) : state === "staff" ? (
          <rect x={-5} y={-5} width={10} height={10} rx={2} fill="none" stroke="#94A3B8" strokeWidth="1.4" />
        ) : (
          <TierSymbolShape symbol={look.symbol} size={size * 0.2} fill={symbolFill} />
        )}
        {state === "unavailable" ? <line x1={-size * 0.32} y1={size * 0.32} x2={size * 0.32} y2={-size * 0.32} stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" /> : null}
      </g>
    </g>
  );
}

function RoomShape({ item, look, state, showLabels }: { item: SeatMapElement; look: SeatMapTierLook; state: SeatState; showLabels: boolean }) {
  const { w, h } = item;
  const selected = state === "selected";
  const muted = state === "unavailable" || state === "hidden";
  const table = item.variant === "table";
  return (
    <g data-room-state={state}>
      <rect
        width={w}
        height={h}
        rx={10}
        fill={table ? (selected ? "#EEF0F6" : "#FFFFFF") : selected ? NAVY : muted ? "#F1F5F9" : look.color}
        fillOpacity={table ? 1 : selected ? 0.12 : muted ? 0.8 : 0.07}
        stroke={selected ? NAVY : muted ? "#CBD5E1" : table ? "#334155" : look.color}
        strokeWidth={selected ? 2.5 : 1.5}
        strokeDasharray={table ? undefined : "6 4"}
      />
      <g transform={`translate(${w / 2} ${table ? h / 2 : 22})${item.rotation ? ` rotate(${-item.rotation})` : ""}`}>
        <g transform="translate(0 -6)">
          {selected ? (
            <path d="M -6 0.5 L -2 4.5 L 6.5 -4" fill="none" stroke={NAVY} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <TierSymbolShape symbol={look.symbol} size={6} fill={muted ? "#CBD5E1" : look.color} />
          )}
        </g>
        {showLabels ? (
          <text y={12} textAnchor="middle" fill={muted ? "#94A3B8" : LINE} fontSize="10" fontWeight="700" letterSpacing="0.04em">
            {(item.label || look.name).toUpperCase()}
          </text>
        ) : null}
      </g>
    </g>
  );
}

export function SeatMapCanvas({
  layout,
  tiers,
  mode,
  stateFor,
  onSelect,
  labelFor,
  selectedId,
  onDesignPointerDown,
  onBackgroundPointerDown,
  onCanvasPointerMove,
  onCanvasPointerUp,
  svgRef,
  title = "Hi Coworking floor plan",
  className = "",
  children,
}: {
  layout: SeatMapLayoutDoc;
  tiers: SeatMapTierLook[];
  mode: "book" | "design";
  /** Book mode: state per bookable element. */
  stateFor?: (item: SeatMapElement) => SeatState;
  onSelect?: (item: SeatMapElement) => void;
  /** Book mode accessible name for a bookable element. */
  labelFor?: (item: SeatMapElement, state: SeatState) => string;
  selectedId?: string | null;
  onDesignPointerDown?: (event: ReactPointerEvent<SVGElement>, item: SeatMapElement, handle: DesignHandle) => void;
  onBackgroundPointerDown?: (event: ReactPointerEvent<SVGElement>) => void;
  onCanvasPointerMove?: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onCanvasPointerUp?: (event: ReactPointerEvent<SVGSVGElement>) => void;
  svgRef?: React.Ref<SVGSVGElement>;
  title?: string;
  className?: string;
  children?: ReactNode;
}) {
  const { canvas } = layout;
  const design = mode === "design";
  // Draw floor first, then structure, then furniture, then bookables on top.
  const order = (item: SeatMapElement) =>
    item.kind === "zone" ? 0 : item.kind === "room" && item.variant !== "table" ? 1 : item.kind === "seat" ? 4 : item.kind === "room" ? 3 : 2;
  const elements = [...layout.elements].sort((a, b) => order(a) - order(b));
  const selected = design ? layout.elements.find((item) => item.id === selectedId) : undefined;

  return (
    <svg
      ref={svgRef}
      viewBox={`${canvas.x} ${canvas.y} ${canvas.width} ${canvas.height}`}
      className={`block h-auto w-full select-none ${className}`}
      role={design ? "application" : "group"}
      aria-label={title}
      data-seat-map-v2={mode}
      style={{ touchAction: design ? "none" : "manipulation" }}
      onPointerMove={onCanvasPointerMove}
      onPointerUp={onCanvasPointerUp}
      onPointerCancel={onCanvasPointerUp}
    >
      <defs>
        <pattern id="hic-v2-hatch" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#FFFFFF" />
          <line x1="0" y1="0" x2="0" y2="6" stroke={SOFT} strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect
        x={canvas.x}
        y={canvas.y}
        width={canvas.width}
        height={canvas.height}
        fill="#FFFFFF"
        onPointerDown={onBackgroundPointerDown}
      />
      {elements.map((item) => {
        const bookable = (item.kind === "seat" || item.kind === "room") && Boolean(item.resourceId);
        const look = tierLook(tiers, item.tierId);
        const state: SeatState = design
          ? item.staffOnly ? "staff" : "available"
          : bookable && stateFor ? stateFor(item) : "available";
        const body = item.kind === "seat"
          ? <SeatGlyph item={item} look={look} state={item.staffOnly && !design ? "staff" : state} />
          : item.kind === "room"
            ? <RoomShape item={item} look={look} state={state} showLabels />
            : <Structure item={item} showLabels />;

        if (design) {
          return (
            <g
              key={item.id}
              transform={transformFor(item)}
              data-element-id={item.id}
              data-kind={item.kind}
              onPointerDown={(event) => onDesignPointerDown?.(event, item, "move")}
              style={{ cursor: "move" }}
            >
              {body}
              {item.kind === "seat" && item.label ? (
                <text x={item.w / 2} y={item.h + 12} textAnchor="middle" fill="#64748B" fontSize="9" fontWeight="600"
                  transform={item.rotation ? `rotate(${-item.rotation} ${item.w / 2} ${item.h / 2})` : undefined}>
                  {item.label}
                </text>
              ) : null}
            </g>
          );
        }

        if (!bookable || item.staffOnly || state === "hidden") {
          return <g key={item.id} transform={transformFor(item)} aria-hidden="true">{body}</g>;
        }
        const disabled = state === "unavailable";
        const label = labelFor ? labelFor(item, state) : look.name;
        const hitPad = item.kind === "seat" ? 9 : 0;
        return (
          <g
            key={item.id}
            transform={transformFor(item)}
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={label}
            aria-pressed={state === "selected"}
            aria-disabled={disabled || undefined}
            data-resource-id={item.resourceId}
            className={`outline-none transition-transform duration-150 ${disabled ? "cursor-not-allowed" : "cursor-pointer [&:focus-visible>rect:first-child]:stroke-[#101D4B]"}`}
            onClick={() => {
              if (!disabled) onSelect?.(item);
            }}
            onKeyDown={(event: KeyboardEvent<SVGGElement>) => {
              if (disabled) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect?.(item);
              }
            }}
          >
            {/* Invisible hit area: at least 44 px on phones once the map is at its minimum width. */}
            <rect x={-hitPad} y={-hitPad} width={item.w + hitPad * 2} height={item.h + hitPad * 2} fill="transparent" stroke="none" />
            {body}
          </g>
        );
      })}
      {selected ? <SelectionFrame item={selected} onDesignPointerDown={onDesignPointerDown} /> : null}
      {children}
    </svg>
  );
}

function SelectionFrame({
  item,
  onDesignPointerDown,
}: {
  item: SeatMapElement;
  onDesignPointerDown?: (event: ReactPointerEvent<SVGElement>, item: SeatMapElement, handle: DesignHandle) => void;
}) {
  return (
    <g transform={transformFor(item)} data-selection-frame={item.id}>
      <rect x={-4} y={-4} width={item.w + 8} height={item.h + 8} fill="none" stroke={NAVY} strokeWidth="1.5" strokeDasharray="5 3" pointerEvents="none" />
      <line x1={item.w / 2} y1={-4} x2={item.w / 2} y2={-24} stroke={NAVY} strokeWidth="1.2" pointerEvents="none" />
      <circle
        cx={item.w / 2}
        cy={-28}
        r={8}
        fill="#FFFFFF"
        stroke={NAVY}
        strokeWidth="2"
        data-handle="rotate"
        style={{ cursor: "grab" }}
        onPointerDown={(event) => onDesignPointerDown?.(event, item, "rotate")}
      />
      <rect
        x={item.w - 5}
        y={item.h - 5}
        width={14}
        height={14}
        rx={3}
        fill={NAVY}
        data-handle="resize"
        style={{ cursor: "nwse-resize" }}
        onPointerDown={(event) => onDesignPointerDown?.(event, item, "resize")}
      />
    </g>
  );
}
