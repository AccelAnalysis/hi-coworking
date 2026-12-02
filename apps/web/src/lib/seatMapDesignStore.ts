import { doc, getDoc, setDoc } from "firebase/firestore";
import {
  SEAT_MAP_SETTINGS_DOC,
  builtinSeatMapLayout,
  currentSeatMapLayout,
  defaultSeatMapSettings,
  normalizeSeatMapLayout,
  normalizeSeatMapSettings,
  seatMapLayoutDocId,
  stripUndefined,
  type SeatMapLayoutDoc,
  type SeatMapSettingsDoc,
} from "@hi/shared";
import { db } from "@/lib/firebase";

/**
 * Seat-map settings and layouts live in siteSettings (public read, admin
 * write). Nothing here deletes: saving a layout writes one doc, and the list
 * of layouts only grows unless an admin removes one from the list.
 */
export type SeatMapDesignState = {
  settings: SeatMapSettingsDoc;
  layout: SeatMapLayoutDoc;
  /** "saved" when read from Firestore, "builtin" when nothing is saved yet or reads failed. */
  source: "saved" | "builtin";
  /**
   * The saved settings or the active layout couldn't be read (offline, slow
   * network gave up, missing doc). `layout` is then only the built-in
   * fallback; the booking page shows a retry instead of an old drawing.
   */
  readFailed?: boolean;
};

export async function loadSeatMapSettings(): Promise<{ settings: SeatMapSettingsDoc; saved: boolean; failed?: boolean }> {
  try {
    const snap = await getDoc(doc(db, "siteSettings", SEAT_MAP_SETTINGS_DOC));
    if (!snap.exists()) return { settings: defaultSeatMapSettings(), saved: false };
    return { settings: normalizeSeatMapSettings(snap.data()), saved: true };
  } catch {
    return { settings: defaultSeatMapSettings(), saved: false, failed: true };
  }
}

/** A saved layout, or a built-in one (current setup, Jonathan's rearranged plan) not saved yet. */
export async function loadSeatMapLayout(layoutId: string): Promise<SeatMapLayoutDoc | null> {
  try {
    const snap = await getDoc(doc(db, "siteSettings", seatMapLayoutDocId(layoutId)));
    if (snap.exists()) return normalizeSeatMapLayout({ ...snap.data(), id: layoutId }, layoutId);
  } catch {
    // fall through to the built-in plan
  }
  return builtinSeatMapLayout(layoutId);
}

/** The layout visitors see: the active one, or the built-in current setup. */
export async function loadActiveSeatMap(): Promise<SeatMapDesignState> {
  const { settings, saved, failed } = await loadSeatMapSettings();
  const layout = await loadSeatMapLayout(settings.activeLayoutId);
  if (layout) return { settings, layout, source: saved ? "saved" : "builtin", ...(failed ? { readFailed: true } : {}) };
  return { settings, layout: currentSeatMapLayout(), source: "builtin", readFailed: true };
}

export async function saveSeatMapLayout(layout: SeatMapLayoutDoc, uid: string): Promise<SeatMapLayoutDoc> {
  const clean = normalizeSeatMapLayout({ ...layout, updatedAt: Date.now(), updatedBy: uid }, layout.id);
  await setDoc(doc(db, "siteSettings", seatMapLayoutDocId(clean.id)), stripUndefined(clean));
  return clean;
}

export async function saveSeatMapSettings(settings: SeatMapSettingsDoc): Promise<SeatMapSettingsDoc> {
  const clean = normalizeSeatMapSettings({ ...settings, updatedAt: Date.now() });
  await setDoc(doc(db, "siteSettings", SEAT_MAP_SETTINGS_DOC), stripUndefined(clean), { merge: true });
  return clean;
}
