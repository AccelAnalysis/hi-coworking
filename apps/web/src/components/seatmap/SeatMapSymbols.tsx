import {
  ArrowUpDown,
  Cable,
  Coffee,
  Columns2,
  DoorClosed,
  LampDesk,
  Lock,
  Monitor,
  Plug,
  Presentation,
  Sun,
  Tv,
  Users,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import type { SeatMapAmenityIcon, SeatMapSymbol, SeatMapTierLook } from "@hi/shared";

export const AMENITY_ICON_COMPONENTS: Record<SeatMapAmenityIcon, LucideIcon> = {
  plug: Plug,
  sun: Sun,
  "arrow-up-down": ArrowUpDown,
  monitor: Monitor,
  cable: Cable,
  "columns-2": Columns2,
  "door-closed": DoorClosed,
  tv: Tv,
  presentation: Presentation,
  users: Users,
  coffee: Coffee,
  "lamp-desk": LampDesk,
  wifi: Wifi,
  lock: Lock,
};

/** Tier symbol as SVG, centered on 0,0. Shape is the second cue beside color. */
export function TierSymbolShape({ symbol, size = 7, fill, stroke }: { symbol: SeatMapSymbol; size?: number; fill: string; stroke?: string }) {
  const s = size;
  const common = { fill, stroke: stroke || "none", strokeWidth: stroke ? 1.2 : 0 };
  switch (symbol) {
    case "diamond":
      return <polygon points={`0,${-s} ${s},0 0,${s} ${-s},0`} {...common} />;
    case "star": {
      const pts: string[] = [];
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? s : s * 0.45;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`);
      }
      return <polygon points={pts.join(" ")} {...common} />;
    }
    case "square":
      return <rect x={-s * 0.8} y={-s * 0.8} width={s * 1.6} height={s * 1.6} rx={1.5} {...common} />;
    case "hexagon": {
      const pts: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI / 3) * i;
        pts.push(`${(Math.cos(a) * s).toFixed(2)},${(Math.sin(a) * s).toFixed(2)}`);
      }
      return <polygon points={pts.join(" ")} {...common} />;
    }
    default:
      return <circle r={s * 0.8} {...common} />;
  }
}

/** Small HTML swatch (legend, sheet header, designer lists). */
export function TierSwatch({ tier, size = 20 }: { tier: SeatMapTierLook; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-10 -10 20 20" aria-hidden="true" className="shrink-0">
      <rect x="-9" y="-9" width="18" height="18" rx="5" fill="#FFFFFF" stroke={tier.color} strokeWidth="2" />
      <TierSymbolShape symbol={tier.symbol} size={5} fill={tier.color} />
    </svg>
  );
}
