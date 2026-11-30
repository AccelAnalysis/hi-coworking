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

/** Variant tokens, e.g. "toilet mirror". */
function has(item: SeatMapElement, token: string) {
  return (item.variant || "").split(/\s+/).includes(token);
}

/** Flip an element left-to-right inside its own box. */
function mirrorFor(item: SeatMapElement) {
  return has(item, "mirror") ? `translate(${item.w} 0) scale(-1 1)` : undefined;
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
        ? <rect width={w} height={h} fill="#E2E8F0" stroke={WALL} strokeWidth="1.4" />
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
    case "door": {
      // Hinge at (0,0). The leaf is drawn open along the top edge (or half
      // open when "ajar"); the dashed quarter circle is its swing to the
      // closed position along the left edge.
      const ajar = has(item, "ajar");
      return (
        <g transform={mirrorFor(item)}>
          <line x1={0} y1={0} x2={ajar ? w * 0.75 : w} y2={ajar ? h * 0.66 : 0} stroke={WALL} strokeWidth={ajar ? 1.8 : 2} strokeLinecap="round" />
          <path d={`M ${w} 0 A ${w} ${h} 0 0 1 0 ${h}`} fill="none" stroke={SOFT} strokeWidth="1.2" strokeDasharray="3 2" />
        </g>
      );
    }
    case "desk":
      return <rect width={w} height={h} rx={item.variant === "reception" || item.variant === "office" ? 2 : 6} fill="#FFFFFF" stroke={item.variant ? "#334155" : LINE} strokeWidth="1.3" strokeDasharray={item.variant ? undefined : "4 3"} />;
    case "table":
      return <rect width={w} height={h} rx={10} fill="#FFFFFF" stroke="#334155" strokeWidth="1.5" />;
    case "divider":
      // Acoustic partition: two dashed rails.
      return w >= h ? (
        <g>
          <line x1={0} y1={h / 2 - 1.5} x2={w} y2={h / 2 - 1.5} stroke={SOFT} strokeWidth="1.2" strokeDasharray="4 3" />
          <line x1={0} y1={h / 2 + 1.5} x2={w} y2={h / 2 + 1.5} stroke={SOFT} strokeWidth="1.2" strokeDasharray="4 3" />
        </g>
      ) : (
        <g>
          <line x1={w / 2 - 1.5} y1={0} x2={w / 2 - 1.5} y2={h} stroke={SOFT} strokeWidth="1.2" strokeDasharray="4 3" />
          <line x1={w / 2 + 1.5} y1={0} x2={w / 2 + 1.5} y2={h} stroke={SOFT} strokeWidth="1.2" strokeDasharray="4 3" />
        </g>
      );
    case "label":
      return item.variant === "pill" ? (
        <g>
          <rect width={w} height={h} rx={h / 2} fill="#F1F5F9" stroke={SOFT} strokeWidth="1.3" />
          <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fill="#334155" fontSize="10.5" fontWeight="700">{item.label}</text>
        </g>
      ) : <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fill={LINE} fontSize="11" fontWeight="600">{item.label}</text>;
    case "fixture":
      return <Fixture item={item} showLabels={showLabels} />;
    default:
      return null;
  }
}

/** Top-down chair outline, back at the top: seat, curved backrest, arms. */
function ChairOutline({ w, h, stroke = LINE, fill = "#FFFFFF", dashed = false, strokeWidth = 1.3 }: { w: number; h: number; stroke?: string; fill?: string; dashed?: boolean; strokeWidth?: number }) {
  const dash = dashed ? "3 2" : undefined;
  return (
    <g>
      <rect x={w * 0.14} y={h * 0.14} width={w * 0.72} height={h * 0.68} rx={Math.min(w, h) * 0.16} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dash} />
      <path d={`M ${w * 0.14} ${h * 0.24} Q ${w / 2} ${-h * 0.04} ${w * 0.86} ${h * 0.24}`} fill="none" stroke={stroke} strokeWidth={strokeWidth + 0.9} strokeLinecap="round" strokeDasharray={dash} />
      <line x1={w * 0.04} y1={h * 0.36} x2={w * 0.04} y2={h * 0.68} stroke={stroke} strokeWidth={strokeWidth + 0.2} strokeLinecap="round" />
      <line x1={w * 0.96} y1={h * 0.36} x2={w * 0.96} y2={h * 0.68} stroke={stroke} strokeWidth={strokeWidth + 0.2} strokeLinecap="round" />
    </g>
  );
}

function Fixture({ item, showLabels }: { item: SeatMapElement; showLabels: boolean }) {
  const { w, h } = item;
  const label = showLabels && item.label ? (
    <text x={w / 2} y={h / 2 + 3} textAnchor="middle" fill="#64748B" fontSize="8.5" fontWeight="600" letterSpacing="0.04em">{item.label.toUpperCase()}</text>
  ) : null;
  const base = (item.variant || "").split(/\s+/)[0];
  switch (base) {
    case "tv":
      // Wall-mounted screen with its shelf line.
      return (
        <g>
          <rect width={w} height={h} rx={1} fill="#334155" />
          <line x1={w * 0.17} y1={h + 2} x2={w * 0.83} y2={h + 2} stroke={SOFT} strokeWidth="1" />
        </g>
      );
    case "sofa":
      return (
        <g>
          <rect width={w} height={h} rx={3} fill="#FFFFFF" stroke={LINE} strokeWidth="1.4" />
          <line x1={10} y1={0} x2={10} y2={h} stroke={LINE} strokeWidth="1.2" />
          <line x1={10} y1={h / 2} x2={w} y2={h / 2} stroke={LINE} strokeWidth="1.2" />
          {showLabels && item.label ? (
            <g transform={`translate(${w / 2} ${h / 2})`}>
              <rect x={-34} y={-10} width={68} height={20} rx={10} fill="#1E293B" />
              <text y={3.5} textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="700" letterSpacing="0.06em">{item.label.toUpperCase()}</text>
            </g>
          ) : null}
        </g>
      );
    case "lounge-chair":
      return <rect width={w} height={h} rx={2} fill="#FFFFFF" stroke={LINE} strokeWidth="1.3" />;
    case "chair":
      return <ChairOutline w={w} h={h} />;
    case "toilet":
      // Bowl, then the tank against the wall.
      return (
        <g transform={mirrorFor(item)}>
          <ellipse cx={w - 22} cy={h / 2} rx={14} ry={10} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
          <rect x={w - 8} y={0} width={8} height={h} rx={1} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
        </g>
      );
    case "sink":
      return (
        <g>
          <rect width={w} height={h} rx={4} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
          <rect x={w * 0.17} y={h * 0.17} width={w * 0.62} height={h * 0.66} rx={3} fill="#F8FAFC" stroke={LINE} strokeWidth="1" />
        </g>
      );
    case "turning":
      return <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) / 2} fill="none" stroke={SOFT} strokeWidth="1.1" strokeDasharray="4 3" />;
    case "closet":
      return (
        <g>
          <rect width={w} height={h} rx={2} fill="#FFFFFF" stroke={LINE} strokeWidth="1.3" />
          <rect x={2} y={h} width={w - 4} height={3} fill="#CBD5E1" stroke={LINE} strokeWidth="1" />
        </g>
      );
    case "counter-sink":
      return (
        <g>
          <rect width={w} height={h} fill="#FFFFFF" stroke={LINE} strokeWidth="1.3" />
          <rect x={10} y={6} width={w - 20} height={h - 15} rx={5} fill="#F8FAFC" stroke={LINE} strokeWidth="1.2" />
          <circle cx={w / 2} cy={20} r={3} fill="none" stroke={LINE} strokeWidth="1" />
          <line x1={w / 2} y1={3} x2={w / 2} y2={12} stroke={LINE} strokeWidth="1.5" />
        </g>
      );
    case "appliance":
      // Range/appliance with the angled front symbol below it.
      return (
        <g>
          <rect width={w} height={h} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
          <circle cx={w / 2} cy={h / 2} r={10} fill="none" stroke={LINE} strokeWidth="1.2" />
          <circle cx={w / 2} cy={h / 2} r={3} fill={LINE} />
          <path d={`M ${w / 2 - 15} ${h + 5} L ${w / 2} ${h + 15} L ${w / 2 + 15} ${h + 5}`} fill="none" stroke={LINE} strokeWidth="1.2" />
        </g>
      );
    case "cabinet":
      return (
        <g>
          <rect width={w} height={h} fill="#FFFFFF" stroke="#64748B" strokeWidth="1.2" />
          <rect x={w} y={h / 2 - 4} width={3} height={8} fill="#64748B" />
        </g>
      );
    case "credenza":
      return (
        <g>
          <rect width={w} height={h} fill="#FFFFFF" stroke={LINE} strokeWidth="1.3" />
          <line x1={0} y1={h - 4} x2={w} y2={h - 4} stroke={SOFT} strokeWidth="1" />
        </g>
      );
    case "printer":
      return (
        <g>
          <rect width={w} height={h} rx={8} fill="#FFFFFF" stroke="#64748B" strokeWidth="1.3" strokeDasharray="4 2" />
          <rect x={10} y={10} width={w - 20} height={h - 20} rx={3} fill="#F8FAFC" stroke="#64748B" strokeWidth="1.1" />
          {label}
        </g>
      );
    case "kitchen":
      return (
        <g>
          <rect width={w} height={h} fill="#FFFFFF" stroke={LINE} strokeWidth="1.3" />
          <rect x={6} y={6} width={Math.max(10, w * 0.22)} height={h - 12} rx={2} fill="#F8FAFC" stroke={LINE} strokeWidth="1" />
          <circle cx={w * 0.62} cy={h / 2} r={Math.min(10, h / 3)} fill="none" stroke={LINE} strokeWidth="1.1" />
        </g>
      );
    case "restroom":
      return (
        <g>
          <ellipse cx={w / 2} cy={h * 0.2} rx={Math.min(14, w / 3)} ry={10} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
          <rect x={w / 2 - 13} y={h * 0.62} width={26} height={30} rx={4} fill="#FFFFFF" stroke={LINE} strokeWidth="1.2" />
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

/** Seat-dot radius in plan units: 36 units across, like the reference. */
const DOT_R = 17;

/**
 * The numbered seat dot (D1-D7) in its tier colour, like the reference:
 * white with a coloured ring and number; filled with a soft halo once
 * picked; grey and struck through when taken.
 */
function SeatDot({ cx, cy, code, look, state, symbolOnly = false }: { cx: number; cy: number; code?: string; look: SeatMapTierLook; state: SeatState; symbolOnly?: boolean }) {
  const selected = state === "selected";
  const off = state === "unavailable";
  const staff = state === "staff";
  const color = off || staff ? "#94A3B8" : look.color;
  return (
    <g transform={`translate(${cx} ${cy})`} data-seat-dot={code || ""}>
      {selected ? <circle r={DOT_R + 6} fill={look.color} fillOpacity={0.18} /> : null}
      <circle
        r={DOT_R}
        fill={selected ? look.color : off || staff ? "#F1F5F9" : "#FFFFFF"}
        stroke={color}
        strokeWidth={selected ? 3 : 2.6}
        strokeDasharray={staff ? "3 2.5" : undefined}
      />
      {code && !symbolOnly ? (
        <text y={4.6} textAnchor="middle" fill={selected ? "#FFFFFF" : color} fontSize="13" fontWeight="700" fontFamily="var(--font-dm-sans), DM Sans, system-ui, sans-serif">
          {code}
        </text>
      ) : (
        <TierSymbolShape symbol={look.symbol} size={6} fill={selected ? "#FFFFFF" : color} />
      )}
      {off ? <line x1={-DOT_R * 0.72} y1={DOT_R * 0.72} x2={DOT_R * 0.72} y2={-DOT_R * 0.72} stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" /> : null}
    </g>
  );
}

function dotCenter(item: SeatMapElement) {
  return { cx: item.mx ?? item.w / 2, cy: item.my ?? item.h / 2 };
}

function SeatGlyph({ item, look, state }: { item: SeatMapElement; look: SeatMapTierLook; state: SeatState }) {
  const { cx, cy } = dotCenter(item);
  const code = item.code || item.label;
  // A staff seat without a number is just a dashed chair (the staff pod).
  if (state === "staff" && !code) {
    return (
      <g data-seat-state={state}>
        <ChairOutline w={item.w} h={item.h} stroke="#64748B" dashed />
      </g>
    );
  }
  return (
    <g data-seat-state={state}>
      {/* The whole desk-and-chair area highlights when picked. */}
      {state === "selected" ? <rect width={item.w} height={item.h} rx={8} fill={look.color} fillOpacity={0.08} stroke={look.color} strokeOpacity={0.5} strokeWidth="1.2" /> : null}
      <g transform={item.rotation ? `rotate(${-item.rotation} ${item.w / 2} ${item.h / 2})` : undefined}>
        <SeatDot cx={cx} cy={cy} code={code} look={look} state={state} />
      </g>
    </g>
  );
}

function RoomShape({ item, look, state, showLabels, design }: { item: SeatMapElement; look: SeatMapTierLook; state: SeatState; showLabels: boolean; design: boolean }) {
  const { w, h } = item;
  const selected = state === "selected";
  const muted = state === "unavailable" || state === "hidden";
  const table = item.variant === "table";
  if (!table) {
    // A whole room (the private office): no overlay on the map, just its
    // dot; the room itself is the tap target and tints when picked.
    const { cx, cy } = dotCenter(item);
    return (
      <g data-room-state={state}>
        <rect
          width={w}
          height={h}
          fill={selected ? look.color : "transparent"}
          fillOpacity={selected ? 0.07 : 0}
          stroke={design ? "#CBD5E1" : "none"}
          strokeDasharray={design ? "6 4" : undefined}
        />
        <SeatDot cx={cx} cy={cy} code={item.code} look={look} state={muted ? "unavailable" : state} />
      </g>
    );
  }
  return (
    <g data-room-state={state}>
      <rect
        width={w}
        height={h}
        rx={10}
        fill={selected ? "#EEF0F6" : "#FFFFFF"}
        stroke={selected ? NAVY : muted ? "#CBD5E1" : "#334155"}
        strokeWidth={selected ? 2.5 : 1.5}
      />
      {showLabels ? (
        <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fill={muted ? "#94A3B8" : "#334155"} fontSize="11" fontWeight="700" letterSpacing="0.06em"
          transform={item.rotation ? `rotate(${-item.rotation} ${w / 2} ${h / 2})` : undefined}>
          {(item.label || look.name).toUpperCase()}
        </text>
      ) : null}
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
    // Whole rooms (the private office) go last: an invisible tap target over
    // the room's furniture, with the room's dot on top.
    item.kind === "zone" ? 0 : item.kind === "room" && item.variant !== "table" ? (design ? 1 : 5) : item.kind === "seat" ? 4 : item.kind === "room" ? 3 : 2;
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
            ? <RoomShape item={item} look={look} state={state} showLabels design={design} />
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
            </g>
          );
        }

        if (!bookable || item.staffOnly || state === "hidden") {
          return <g key={item.id} transform={transformFor(item)} aria-hidden="true">{body}</g>;
        }
        const disabled = state === "unavailable";
        const label = labelFor ? labelFor(item, state) : look.name;
        // The element box is the whole desk-and-chair area (or room); a little
        // padding keeps every target at least 44 px on phones.
        const hitPad = item.kind === "seat" ? 4 : item.variant === "table" ? 3 : 0;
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
