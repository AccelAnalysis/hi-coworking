"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Copy, Redo2, RotateCw, Save, Star, Trash2, Undo2 } from "lucide-react";
import {
  BUILTIN_SEAT_MAP_LAYOUT_IDS,
  CURRENT_SEAT_MAP_LAYOUT_ID,
  SEAT_MAP_AMENITY_ICONS,
  SEAT_MAP_DESK_TIER_KEYS,
  SEAT_MAP_SYMBOLS,
  SEAT_MAP_TIER_KEYS,
  builtinSeatMapLayout,
  currentSeatMapLayout,
  defaultSeatMapSettings,
  newSeatMapLayoutId,
  type SeatMapAmenityIcon,
  type SeatMapElement,
  type SeatMapElementKind,
  type SeatMapLayoutDoc,
  type SeatMapPremiumDoc,
  type SeatMapSettingsDoc,
  type SeatMapSymbol,
  type SeatMapTierKey,
} from "@hi/shared";
import { useAuth } from "@/lib/authContext";
import { loadSeatMapLayout, loadSeatMapSettings, saveSeatMapLayout, saveSeatMapSettings } from "@/lib/seatMapDesignStore";
import { HIG_PRIMARY, HIG_TINTED } from "@/components/forms/HigControls";
import { SeatMapCanvas, type DesignHandle } from "./SeatMapCanvas";
import { AMENITY_ICON_COMPONENTS, TierSwatch } from "./SeatMapSymbols";
import { SEAT_MAP_TIER_PRICES } from "../../../../functions/src/payments/seatMapPricing";

/**
 * Seat-map designer (CI-23). Opens on the active layout (or the built-in
 * current setup), edits a draft, and writes nothing until Save. Fixes from
 * the old builder: drags never move the view, new elements land in the
 * middle of the plan, rotation turns around the element's center, labels move
 * with their element, history is recorded outside state updaters, and
 * undefined values are stripped before every Firestore write.
 */

const RESOURCES: Array<{ id: string; label: string; kind: "seat" | "room" }> = [
  { id: "seat-1", label: "Desk 1 (seat-1)", kind: "seat" },
  { id: "seat-2", label: "Desk 2 (seat-2)", kind: "seat" },
  { id: "seat-3", label: "Desk 3 (seat-3)", kind: "seat" },
  { id: "seat-4", label: "Desk 4 (seat-4)", kind: "seat" },
  { id: "seat-5", label: "Desk 5 (seat-5)", kind: "seat" },
  { id: "seat-6", label: "Desk 6 (seat-6)", kind: "seat" },
  { id: "seat-7", label: "Reception (seat-7, staff only)", kind: "seat" },
  { id: "private-office", label: "Private office", kind: "room" },
  { id: "mode-conference", label: "Conference room", kind: "room" },
];

const ADD_KINDS: Array<{ kind: SeatMapElementKind; label: string; w: number; h: number; variant?: string }> = [
  { kind: "seat", label: "Seat", w: 34, h: 34 },
  { kind: "desk", label: "Desk", w: 82, h: 54 },
  { kind: "table", label: "Table", w: 180, h: 58 },
  { kind: "room", label: "Room", w: 200, h: 160, variant: "area" },
  { kind: "divider", label: "Divider", w: 4, h: 120 },
  { kind: "wall", label: "Wall", w: 160, h: 8, variant: "partition" },
  { kind: "window", label: "Window", w: 66, h: 15 },
  { kind: "door", label: "Door", w: 56, h: 56 },
  { kind: "fixture", label: "Sofa", w: 52, h: 150, variant: "sofa" },
  { kind: "label", label: "Label", w: 120, h: 24 },
];

const usd = (cents: number | null) => (cents == null ? "—" : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`);
const round = (n: number, step = 2) => Math.round(n / step) * step;

type Drag = {
  id: string;
  handle: DesignHandle;
  start: { x: number; y: number };
  original: SeatMapElement;
  moved: boolean;
};

export function SeatMapDesigner() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<SeatMapSettingsDoc>(() => defaultSeatMapSettings());
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [layout, setLayout] = useState<SeatMapLayoutDoc>(() => currentSeatMapLayout());
  const [savedLayout, setSavedLayout] = useState<string>(() => JSON.stringify(currentSeatMapLayout().elements));
  const [history, setHistory] = useState<SeatMapElement[][]>([]);
  const [future, setFuture] = useState<SeatMapElement[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"tiers" | "amenities" | "addons" | "premiums">("tiers");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const addCount = useRef(0);

  const openLayout = useCallback(async (layoutId: string) => {
    const next = (await loadSeatMapLayout(layoutId)) || currentSeatMapLayout();
    setLayout(next);
    setSavedLayout(JSON.stringify(next.elements));
    setHistory([]);
    setFuture([]);
    setSelectedId(null);
  }, []);

  useEffect(() => {
    void (async () => {
      const { settings: loaded, saved } = await loadSeatMapSettings();
      setSettings(loaded);
      setSettingsSaved(saved);
      await openLayout(loaded.activeLayoutId);
      setLoading(false);
    })();
  }, [openLayout]);

  const dirty = JSON.stringify(layout.elements) !== savedLayout;
  const selected = layout.elements.find((item) => item.id === selectedId) || null;
  const isActive = settingsSaved && settings.activeLayoutId === layout.id && settings.layoutIds.includes(layout.id);
  const layoutChoices = useMemo(() => {
    // Built-in layouts are always offered, saved or not; saving one adds it to the list.
    const ids = [...BUILTIN_SEAT_MAP_LAYOUT_IDS.filter((id) => !settings.layoutIds.includes(id)), ...settings.layoutIds];
    const ordered = [...BUILTIN_SEAT_MAP_LAYOUT_IDS.filter((id) => ids.includes(id)), ...ids.filter((id) => !BUILTIN_SEAT_MAP_LAYOUT_IDS.includes(id))];
    return ordered.includes(layout.id) ? ordered : [...ordered, layout.id];
  }, [settings.layoutIds, layout.id]);

  /** Record the current elements, then apply a change. History is kept outside the updater. */
  function commit(next: SeatMapElement[]) {
    setHistory((past) => [...past.slice(-49), layout.elements]);
    setFuture([]);
    setLayout((current) => ({ ...current, elements: next }));
  }

  function update(id: string, patch: Partial<SeatMapElement>) {
    commit(layout.elements.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function undo() {
    const previous = history[history.length - 1];
    if (!previous) return;
    setFuture((items) => [layout.elements, ...items]);
    setHistory((items) => items.slice(0, -1));
    setLayout((current) => ({ ...current, elements: previous }));
  }

  function redo() {
    const next = future[0];
    if (!next) return;
    setHistory((items) => [...items, layout.elements]);
    setFuture((items) => items.slice(1));
    setLayout((current) => ({ ...current, elements: next }));
  }

  function svgPoint(event: { clientX: number; clientY: number }) {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return { x: 0, y: 0 };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  }

  function onDesignPointerDown(event: ReactPointerEvent<SVGElement>, item: SeatMapElement, handle: DesignHandle) {
    event.stopPropagation();
    event.preventDefault();
    setSelectedId(item.id);
    svgRef.current?.setPointerCapture(event.pointerId);
    drag.current = { id: item.id, handle, start: svgPoint(event), original: item, moved: false };
  }

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const current = drag.current;
    if (!current) return;
    const point = svgPoint(event);
    const dx = point.x - current.start.x;
    const dy = point.y - current.start.y;
    if (!current.moved && Math.hypot(dx, dy) < 2) return;
    current.moved = true;
    const o = current.original;
    let patch: Partial<SeatMapElement> = {};
    if (current.handle === "move") {
      patch = { x: round(o.x + dx), y: round(o.y + dy) };
    } else if (current.handle === "resize") {
      const rad = (-o.rotation * Math.PI) / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      patch = { w: Math.max(4, round(o.w + lx)), h: Math.max(4, round(o.h + ly)) };
    } else {
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      let angle = (Math.atan2(point.y - cy, point.x - cx) * 180) / Math.PI + 90;
      if (!event.shiftKey) angle = Math.round(angle / 15) * 15;
      patch = { rotation: ((Math.round(angle) % 360) + 360) % 360 };
    }
    // Live preview without touching history; history is written once on release.
    setLayout((layoutNow) => ({
      ...layoutNow,
      elements: layoutNow.elements.map((item) => (item.id === current.id ? { ...item, ...patch } : item)),
    }));
  }

  function onPointerUp(event: React.PointerEvent<SVGSVGElement>) {
    const current = drag.current;
    drag.current = null;
    if (svgRef.current?.hasPointerCapture(event.pointerId)) svgRef.current.releasePointerCapture(event.pointerId);
    if (!current?.moved) return;
    const before = layout.elements.map((item) => (item.id === current.id ? current.original : item));
    setHistory((past) => [...past.slice(-49), before]);
    setFuture([]);
  }

  function add(spec: (typeof ADD_KINDS)[number]) {
    const { canvas } = layout;
    const offset = (addCount.current % 6) * 14;
    addCount.current += 1;
    const id = `${spec.kind}-${Date.now().toString(36)}`;
    const item: SeatMapElement = {
      id,
      kind: spec.kind,
      // Middle of the plan, nudged so repeated adds don't stack.
      x: round(canvas.x + canvas.width / 2 - spec.w / 2 + offset),
      y: round(canvas.y + canvas.height / 2 - spec.h / 2 + offset),
      w: spec.w,
      h: spec.h,
      rotation: 0,
      ...(spec.variant ? { variant: spec.variant } : {}),
      ...(spec.kind === "seat" ? { tierId: "basic" as SeatMapTierKey, amenityIds: ["power"] } : {}),
      ...(spec.kind === "room" ? { tierId: "private" as SeatMapTierKey, label: "Room" } : {}),
      ...(spec.kind === "label" ? { label: "Label" } : {}),
    };
    commit([...layout.elements, item]);
    setSelectedId(id);
  }

  function remove(id: string) {
    commit(layout.elements.filter((item) => item.id !== id));
    setSelectedId(null);
  }

  function duplicate(item: SeatMapElement) {
    const copy = { ...item, id: `${item.kind}-${Date.now().toString(36)}`, x: item.x + 16, y: item.y + 16, resourceId: undefined, hint: undefined, label: item.kind === "seat" ? undefined : item.label };
    commit([...layout.elements, copy]);
    setSelectedId(copy.id);
  }

  // Keyboard: arrows nudge, Delete removes, R rotates, Cmd/Ctrl-Z undoes.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLInputElement | null;
      const typing = target && (["SELECT", "TEXTAREA"].includes(target.tagName)
        || (target.tagName === "INPUT" && !["radio", "checkbox"].includes(target.type)));
      if (typing) return;
      if (event.key === "Escape") {
        setSelectedId(null);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
        return;
      }
      if (!selected) return;
      const step = event.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[event.key]) {
        event.preventDefault();
        update(selected.id, { x: selected.x + moves[event.key][0], y: selected.y + moves[event.key][1] });
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        remove(selected.id);
      } else if (event.key.toLowerCase() === "r") {
        update(selected.id, { rotation: (selected.rotation + 90) % 360 });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function problems(): string[] {
    const out: string[] = [];
    const seen = new Map<string, number>();
    for (const item of layout.elements) {
      if (!item.resourceId) continue;
      seen.set(item.resourceId, (seen.get(item.resourceId) || 0) + 1);
    }
    for (const [id, count] of seen) if (count > 1) out.push(`${id} is placed ${count} times.`);
    return out;
  }

  async function save(asNew: boolean) {
    if (!user) return;
    const issues = problems();
    if (issues.length) {
      setStatus(`Fix before saving: ${issues.join(" ")}`);
      return;
    }
    let name = layout.name;
    let id = layout.id;
    if (asNew) {
      const entered = window.prompt("Name for the new layout", `${layout.name} copy`);
      if (!entered?.trim()) return;
      name = entered.trim();
      id = newSeatMapLayoutId(name);
    }
    setBusy(true);
    setStatus("");
    try {
      const saved = await saveSeatMapLayout({ ...layout, id, name, basedOn: asNew ? layout.id : layout.basedOn }, user.uid);
      const layoutIds = settings.layoutIds.includes(id) ? settings.layoutIds : [...settings.layoutIds, id];
      const nextSettings = await saveSeatMapSettings({ ...settings, layoutIds, layoutNames: { ...settings.layoutNames, [id]: name } });
      setSettings(nextSettings);
      setSettingsSaved(true);
      setLayout(saved);
      setSavedLayout(JSON.stringify(saved.elements));
      setStatus(isActive && !asNew ? "Saved. Visitors see this layout." : "Saved.");
    } catch (error) {
      console.error(error);
      setStatus("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function makeActive() {
    if (dirty || !settings.layoutIds.includes(layout.id)) {
      setStatus("Save this layout first.");
      return;
    }
    setBusy(true);
    try {
      const next = await saveSeatMapSettings({ ...settings, activeLayoutId: layout.id });
      setSettings(next);
      setSettingsSaved(true);
      setStatus("Active. Visitors now see this layout.");
    } catch {
      setStatus("Couldn't change the active layout.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettingsOnly() {
    setBusy(true);
    try {
      const next = await saveSeatMapSettings({
        ...settings,
        layoutIds: settings.layoutIds.includes(CURRENT_SEAT_MAP_LAYOUT_ID) || settings.layoutIds.length ? settings.layoutIds : [CURRENT_SEAT_MAP_LAYOUT_ID],
      });
      setSettings(next);
      setSettingsSaved(true);
      setStatus("Settings saved.");
    } catch {
      setStatus("Couldn't save settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-[#F5F6F8]" data-testid="seat-map-designer">
      <div className="mx-auto max-w-[1440px] px-4 pb-12 pt-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-semibold text-[#101D4B]">Seat map</h1>
          {isActive ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800"><Star className="h-3.5 w-3.5" aria-hidden="true" />Active</span>
          ) : null}
          {dirty ? <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Unsaved</span> : null}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="layout-pick">Layout</label>
            <select
              id="layout-pick"
              className="h-11 rounded-full border border-slate-300 bg-white px-4 text-[15px]"
              value={layout.id}
              onChange={(event) => {
                if (dirty && !window.confirm("Discard unsaved changes?")) return;
                void openLayout(event.target.value);
              }}
            >
              {layoutChoices.map((id) => (
                <option key={id} value={id}>
                  {(settings.layoutNames[id] || (id === layout.id ? layout.name : builtinSeatMapLayout(id)?.name || id)) + (settingsSaved && settings.activeLayoutId === id ? " (active)" : "")}
                </option>
              ))}
            </select>
            <button type="button" className={HIG_TINTED} onClick={undo} disabled={!history.length} aria-label="Undo"><Undo2 className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" className={HIG_TINTED} onClick={redo} disabled={!future.length} aria-label="Redo"><Redo2 className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" className={HIG_TINTED} onClick={() => void save(true)} disabled={busy || loading}><Copy className="h-4 w-4" aria-hidden="true" />Save as new</button>
            {!isActive ? (
              <button type="button" className={HIG_TINTED} onClick={() => void makeActive()} disabled={busy || loading}>Make active</button>
            ) : null}
            <button type="button" className={HIG_PRIMARY} onClick={() => void save(false)} disabled={busy || loading || (!dirty && settings.layoutIds.includes(layout.id) && settingsSaved)} data-testid="designer-save">
              <Save className="h-4 w-4" aria-hidden="true" />Save
            </button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="text-sm text-slate-600" htmlFor="layout-name">Name</label>
          <input id="layout-name" className="h-9 w-72 rounded-lg border border-slate-300 bg-white px-3 text-sm" value={layout.name} onChange={(event) => setLayout({ ...layout, name: event.target.value })} />
          {status ? <p role="status" className="text-sm text-slate-700">{status}</p> : null}
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white">
            <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3" role="toolbar" aria-label="Add to plan">
              {ADD_KINDS.map((spec) => (
                <button key={spec.label} type="button" onClick={() => add(spec)} className="min-h-11 rounded-full border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:border-[#101D4B] hover:text-[#101D4B]">
                  + {spec.label}
                </button>
              ))}
            </div>
            <div className="overflow-auto p-3">
              <div className="min-w-[900px]">
                <div>
                  <SeatMapCanvas
                    svgRef={svgRef}
                    layout={layout}
                    tiers={settings.tiers}
                    mode="design"
                    selectedId={selectedId}
                    onDesignPointerDown={onDesignPointerDown}
                    onBackgroundPointerDown={() => setSelectedId(null)}
                    onCanvasPointerMove={onPointerMove}
                    onCanvasPointerUp={onPointerUp}
                    title="Seat map designer"
                  />
                </div>
              </div>
            </div>
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Drag to move · corner to resize · top dot to rotate (Shift for free angle) · arrows nudge · R turns 90° · Delete removes</p>
          </div>

          <aside className="space-y-4">
            {selected ? (
              <Inspector
                item={selected}
                settings={settings}
                onChange={(patch) => update(selected.id, patch)}
                onDelete={() => remove(selected.id)}
                onDuplicate={() => duplicate(selected)}
                onDone={() => setSelectedId(null)}
              />
            ) : (
              <SettingsPanels panel={panel} onPanel={setPanel} settings={settings} onSettings={setSettings} onSave={() => void saveSettingsOnly()} busy={busy} />
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

const FIELD = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="block text-xs font-medium text-slate-600">
      {label}
      <input type="number" className={`${FIELD} mt-1`} value={Math.round(value * 10) / 10} onChange={(event) => onChange(Number(event.target.value) || 0)} />
    </label>
  );
}

function Inspector({
  item,
  settings,
  onChange,
  onDelete,
  onDuplicate,
  onDone,
}: {
  item: SeatMapElement;
  settings: SeatMapSettingsDoc;
  onChange: (patch: Partial<SeatMapElement>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onDone: () => void;
}) {
  const bookable = item.kind === "seat" || item.kind === "room";
  const tierOptions = item.kind === "seat" ? SEAT_MAP_DESK_TIER_KEYS : (["private", "conference"] as SeatMapTierKey[]);
  const prices = item.tierId ? SEAT_MAP_TIER_PRICES[item.tierId] : null;
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4" data-testid="designer-inspector">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold capitalize text-[#101D4B]">{item.kind}</h2>
        <div className="flex gap-1">
          <button type="button" onClick={() => onChange({ rotation: (item.rotation + 90) % 360 })} className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100" aria-label="Turn 90°"><RotateCw className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" onClick={onDuplicate} className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100" aria-label="Duplicate"><Copy className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" onClick={onDelete} className="inline-flex h-11 w-11 items-center justify-center rounded-full text-rose-700 hover:bg-rose-50" aria-label="Remove"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      </div>

      <label className="mt-3 block text-xs font-medium text-slate-600">
        {item.kind === "seat" ? "Admin name (visitors don't see it)" : "Label"}
        <input className={`${FIELD} mt-1`} value={item.label || ""} onChange={(event) => onChange({ label: event.target.value || undefined })} />
      </label>
      {item.kind === "seat" && !item.staffOnly ? (
        <label className="mt-3 block text-xs font-medium text-slate-600">
          Where it is (visitors see it)
          <input className={`${FIELD} mt-1`} value={item.hint || ""} placeholder="e.g. Window pod, left" maxLength={60} onChange={(event) => onChange({ hint: event.target.value || undefined })} />
        </label>
      ) : null}

      {bookable ? (
        <>
          <label className="mt-3 block text-xs font-medium text-slate-600">
            Books as
            <select
              className={`${FIELD} mt-1`}
              value={item.resourceId || ""}
              onChange={(event) => {
                const resourceId = event.target.value || undefined;
                const patch: Partial<SeatMapElement> = { resourceId, staffOnly: resourceId === "seat-7" ? true : undefined };
                if (resourceId === "private-office") patch.tierId = "private";
                if (resourceId === "mode-conference") patch.tierId = "conference";
                onChange(patch);
              }}
            >
              <option value="">Not bookable</option>
              {RESOURCES.filter((resource) => resource.kind === item.kind).map((resource) => (
                <option key={resource.id} value={resource.id}>{resource.label}</option>
              ))}
            </select>
          </label>

          {!item.staffOnly ? (
            <fieldset className="mt-3">
              <legend className="text-xs font-medium text-slate-600">Tier</legend>
              <div className="mt-1 grid gap-1">
                {tierOptions.map((tierId) => {
                  const tier = settings.tiers.find((entry) => entry.id === tierId)!;
                  const price = SEAT_MAP_TIER_PRICES[tierId];
                  const on = item.tierId === tierId;
                  return (
                    <label key={tierId} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 ${on ? "border-[#101D4B] bg-[#EEF0F6]" : "border-slate-200"}`}>
                      <input type="radio" name="tier" className="sr-only" checked={on} onChange={() => onChange({ tierId })} />
                      <TierSwatch tier={tier} />
                      <span className="flex-1 text-sm font-medium text-slate-800">{tier.name}</span>
                      <span className="text-xs tabular-nums text-slate-600">{usd(price.half_day)} / {usd(price.day)}</span>
                    </label>
                  );
                })}
              </div>
              {prices ? (
                <p className="mt-2 text-xs text-slate-500">Price follows the tier: half day {usd(prices.half_day)}, full day {usd(prices.day)}. High-demand days and add-ons are added on top.</p>
              ) : null}
            </fieldset>
          ) : null}

          <fieldset className="mt-3">
            <legend className="text-xs font-medium text-slate-600">Amenities</legend>
            <div className="mt-1 grid grid-cols-2 gap-1">
              {settings.amenities.map((amenity) => {
                const Icon = AMENITY_ICON_COMPONENTS[amenity.icon];
                const on = (item.amenityIds || []).includes(amenity.id);
                return (
                  <label key={amenity.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-2 text-[13px] ${on ? "border-[#101D4B] bg-[#EEF0F6] text-[#101D4B]" : "border-slate-200 text-slate-700"}`}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={() => onChange({ amenityIds: on ? (item.amenityIds || []).filter((id) => id !== amenity.id) : [...(item.amenityIds || []), amenity.id] })}
                    />
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {amenity.name}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </>
      ) : null}

      {item.kind === "fixture" || item.kind === "zone" ? (
        <label className="mt-3 block text-xs font-medium text-slate-600">
          Style
          <select className={`${FIELD} mt-1`} value={item.variant || ""} onChange={(event) => onChange({ variant: event.target.value || undefined })}>
            {(item.kind === "fixture" ? ["sofa", "kitchen", "restroom", "printer", "tv", "plant"] : ["floor", "service", "porch"]).map((variant) => (
              <option key={variant} value={variant}>{variant}</option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <NumberField label="X" value={item.x} onChange={(x) => onChange({ x })} />
        <NumberField label="Y" value={item.y} onChange={(y) => onChange({ y })} />
        <NumberField label="Width" value={item.w} onChange={(w) => onChange({ w: Math.max(2, w) })} />
        <NumberField label="Height" value={item.h} onChange={(h) => onChange({ h: Math.max(2, h) })} />
        <NumberField label="Rotation°" value={item.rotation} onChange={(rotation) => onChange({ rotation: ((rotation % 360) + 360) % 360 })} />
      </div>
      <button type="button" className={`${HIG_TINTED} mt-4 w-full`} onClick={onDone} data-testid="inspector-done">Done</button>
    </div>
  );
}

function SettingsPanels({
  panel,
  onPanel,
  settings,
  onSettings,
  onSave,
  busy,
}: {
  panel: "tiers" | "amenities" | "addons" | "premiums";
  onPanel: (panel: "tiers" | "amenities" | "addons" | "premiums") => void;
  settings: SeatMapSettingsDoc;
  onSettings: (settings: SeatMapSettingsDoc) => void;
  onSave: () => void;
  busy: boolean;
}) {
  const tabs: Array<[typeof panel, string]> = [["tiers", "Tiers"], ["amenities", "Amenities"], ["addons", "Add-ons"], ["premiums", "High demand"]];
  const cents = (value: string) => Math.max(0, Math.round(Number(value || 0) * 100));
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4" data-testid="designer-settings">
      <div role="tablist" className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={panel === id} type="button" onClick={() => onPanel(id)} className={`min-h-9 rounded-lg text-[13px] ${panel === id ? "bg-white font-semibold text-[#101D4B] shadow-sm" : "text-slate-600"}`}>{label}</button>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">Select something on the plan to edit it. These settings apply to every layout.</p>

      {panel === "tiers" ? (
        <ul className="mt-3 space-y-2">
          {settings.tiers.map((tier, index) => (
            <li key={tier.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center gap-2">
                <TierSwatch tier={tier} size={24} />
                <input className={FIELD} value={tier.name} aria-label={`${tier.id} name`} onChange={(event) => onSettings({ ...settings, tiers: settings.tiers.map((item, i) => (i === index ? { ...item, name: event.target.value } : item)) })} />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input type="color" className="h-10 w-12 rounded border border-slate-300" value={tier.color} aria-label={`${tier.name} color`} onChange={(event) => onSettings({ ...settings, tiers: settings.tiers.map((item, i) => (i === index ? { ...item, color: event.target.value } : item)) })} />
                <select className={FIELD} value={tier.symbol} aria-label={`${tier.name} symbol`} onChange={(event) => onSettings({ ...settings, tiers: settings.tiers.map((item, i) => (i === index ? { ...item, symbol: event.target.value as SeatMapSymbol } : item)) })}>
                  {SEAT_MAP_SYMBOLS.map((symbol) => <option key={symbol} value={symbol}>{symbol}</option>)}
                </select>
                <span className="whitespace-nowrap text-xs tabular-nums text-slate-500">{usd(SEAT_MAP_TIER_PRICES[tier.id].half_day)} / {usd(SEAT_MAP_TIER_PRICES[tier.id].day)}</span>
              </div>
            </li>
          ))}
          <li className="text-xs text-slate-500">Tier prices are fixed (Basic $29/$49, Window sit-stand $39/$65, Equipped $49/$79).</li>
        </ul>
      ) : null}

      {panel === "amenities" ? (
        <div className="mt-3 space-y-2">
          {settings.amenities.map((amenity, index) => {
            const Icon = AMENITY_ICON_COMPONENTS[amenity.icon];
            return (
              <div key={amenity.id} className="flex items-center gap-2">
                <Icon className="h-5 w-5 shrink-0 text-[#101D4B]" aria-hidden="true" />
                <input className={FIELD} value={amenity.name} aria-label="Amenity name" onChange={(event) => onSettings({ ...settings, amenities: settings.amenities.map((item, i) => (i === index ? { ...item, name: event.target.value } : item)) })} />
                <select className="h-10 rounded-lg border border-slate-300 px-2 text-sm" value={amenity.icon} aria-label="Icon" onChange={(event) => onSettings({ ...settings, amenities: settings.amenities.map((item, i) => (i === index ? { ...item, icon: event.target.value as SeatMapAmenityIcon } : item)) })}>
                  {SEAT_MAP_AMENITY_ICONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                </select>
                <button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-rose-700 hover:bg-rose-50" aria-label={`Remove ${amenity.name}`} onClick={() => onSettings({ ...settings, amenities: settings.amenities.filter((_, i) => i !== index) })}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
              </div>
            );
          })}
          <button type="button" className={HIG_TINTED} onClick={() => onSettings({ ...settings, amenities: [...settings.amenities, { id: `amenity-${Date.now().toString(36)}`, name: "New amenity", icon: "plug" }] })}>+ Amenity</button>
        </div>
      ) : null}

      {panel === "addons" ? (
        <div className="mt-3 space-y-3">
          {settings.addOns.length === 0 ? <p className="text-sm text-slate-600">No add-ons yet.</p> : null}
          {settings.addOns.map((addOn, index) => {
            const set = (patch: Partial<typeof addOn>) => onSettings({ ...settings, addOns: settings.addOns.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
            return (
              <div key={addOn.id} className="rounded-xl border border-slate-200 p-3">
                <input className={FIELD} value={addOn.name} aria-label="Add-on name" onChange={(event) => set({ name: event.target.value })} />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-600">Half day $<input type="number" min="0" step="1" className={`${FIELD} mt-1`} value={addOn.halfDayCents / 100} onChange={(event) => set({ halfDayCents: cents(event.target.value) })} /></label>
                  <label className="text-xs text-slate-600">Full day $<input type="number" min="0" step="1" className={`${FIELD} mt-1`} value={addOn.dayCents / 100} onChange={(event) => set({ dayCents: cents(event.target.value) })} /></label>
                </div>
                <label className="mt-2 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#101D4B]" checked={addOn.active} onChange={(event) => set({ active: event.target.checked })} />Offered</label>
              </div>
            );
          })}
          <button type="button" className={HIG_TINTED} onClick={() => onSettings({ ...settings, addOns: [...settings.addOns, { id: `addon-${Date.now().toString(36)}`, name: "New add-on", halfDayCents: 0, dayCents: 0, active: false }] })}>+ Add-on</button>
        </div>
      ) : null}

      {panel === "premiums" ? (
        <div className="mt-3 space-y-3">
          {settings.demandPremiums.length === 0 ? <p className="text-sm text-slate-600">No high-demand days.</p> : null}
          {settings.demandPremiums.map((premium, index) => {
            const set = (patch: Partial<SeatMapPremiumDoc>) => onSettings({ ...settings, demandPremiums: settings.demandPremiums.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
            return (
              <div key={premium.id} className="rounded-xl border border-slate-200 p-3" data-testid="premium-row">
                <input className={FIELD} value={premium.name} aria-label="Internal name" onChange={(event) => set({ name: event.target.value })} />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-600">From<input type="date" className={`${FIELD} mt-1`} value={premium.startDate} onChange={(event) => set({ startDate: event.target.value, endDate: premium.endDate < event.target.value ? event.target.value : premium.endDate })} /></label>
                  <label className="text-xs text-slate-600">To<input type="date" className={`${FIELD} mt-1`} value={premium.endDate} onChange={(event) => set({ endDate: event.target.value })} /></label>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <select className={FIELD} value={premium.kind} aria-label="Type" onChange={(event) => set({ kind: event.target.value as "flat" | "percent" })}>
                    <option value="flat">Flat $ per day</option>
                    <option value="percent">% of tier price</option>
                  </select>
                  {premium.kind === "flat" ? (
                    <input type="number" min="0" className={FIELD} aria-label="Dollars per day" value={(premium.amountCents || 0) / 100} onChange={(event) => set({ amountCents: cents(event.target.value) })} />
                  ) : (
                    <input type="number" min="0" max="200" className={FIELD} aria-label="Percent" value={premium.percent || 0} onChange={(event) => set({ percent: Math.max(0, Math.min(200, Number(event.target.value) || 0)) })} />
                  )}
                </div>
                <fieldset className="mt-2">
                  <legend className="text-xs text-slate-600">Tiers (none = all)</legend>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {SEAT_MAP_TIER_KEYS.map((tierId) => {
                      const tier = settings.tiers.find((item) => item.id === tierId)!;
                      const on = (premium.tierIds || []).includes(tierId);
                      return (
                        <label key={tierId} className={`inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border px-3 text-xs ${on ? "border-[#101D4B] bg-[#EEF0F6]" : "border-slate-200"}`}>
                          <input type="checkbox" className="sr-only" checked={on} onChange={() => set({ tierIds: on ? (premium.tierIds || []).filter((id) => id !== tierId) : [...(premium.tierIds || []), tierId] })} />
                          {tier.name}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <label className="mt-2 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#101D4B]" checked={premium.active} onChange={(event) => set({ active: event.target.checked })} />On</label>
              </div>
            );
          })}
          <button
            type="button"
            className={HIG_TINTED}
            onClick={() => {
              const today = new Date().toISOString().slice(0, 10);
              onSettings({ ...settings, demandPremiums: [...settings.demandPremiums, { id: `premium-${Date.now().toString(36)}`, name: "High-demand day", startDate: today, endDate: today, kind: "flat", amountCents: 0, active: false }] });
            }}
          >
            + High-demand day
          </button>
          <p className="text-xs text-slate-500">Visitors see &quot;High-demand day&quot; as its own line in the price and on the Stripe receipt.</p>
        </div>
      ) : null}

      <button type="button" className={`${HIG_PRIMARY} mt-4 w-full`} onClick={onSave} disabled={busy} data-testid="settings-save">Save settings</button>
    </div>
  );
}
