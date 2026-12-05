/**
 * SayHi profile photo. Stored in Firebase Storage at
 * profilePhotos/{uid}/sayhi-photo-a or -b (storage.rules: only the owner can
 * upload or delete, owner and staff can read, images only, 5 MB cap, no
 * overwrites). Replacing a photo uploads to the free slot first and then
 * removes the old one, so a failed upload never leaves the member without a
 * photo. The image is read back with the member's own sign-in (getBlob), so
 * no public download link is ever created.
 */
import { deleteObject, getBlob, getMetadata, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";

export const PHOTO_SLOTS = ["sayhi-photo-a", "sayhi-photo-b"] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number];

export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
export const PHOTO_INPUT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** Largest file the picker accepts before resizing (phone photos run large). */
export const PHOTO_MAX_INPUT_BYTES = 15 * 1024 * 1024;
/** Matches the 5 MB cap in storage.rules. */
export const PHOTO_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
/** Saved photos are square JPEGs this many pixels on a side. */
export const PHOTO_SIZE_PX = 512;

export function photoPath(uid: string, slot: PhotoSlot) {
  return `profilePhotos/${uid}/${slot}`;
}

/** Returns a customer-facing problem with the chosen file, or null when it is fine. */
export function photoFileProblem(file: { type: string; size: number }): string | null {
  if (!(PHOTO_INPUT_TYPES as readonly string[]).includes(file.type)) {
    return "Choose a JPEG, PNG, or WebP image.";
  }
  if (file.size <= 0) return "That file is empty. Choose another photo.";
  if (file.size > PHOTO_MAX_INPUT_BYTES) return "Choose a photo under 15 MB.";
  return null;
}

/** The slot holding the newest photo, from each slot's creation time (null when missing). */
export function newestSlot(created: Partial<Record<PhotoSlot, number | null>>): PhotoSlot | null {
  let best: PhotoSlot | null = null;
  for (const slot of PHOTO_SLOTS) {
    const at = created[slot];
    if (typeof at !== "number" || !Number.isFinite(at)) continue;
    if (best === null || at > (created[best] as number)) best = slot;
  }
  return best;
}

/** Where the next upload goes: the slot the current photo is not using. */
export function nextSlot(current: PhotoSlot | null): PhotoSlot {
  return current === "sayhi-photo-a" ? "sayhi-photo-b" : "sayhi-photo-a";
}

/** Square crop box (centered) for an image of the given size. */
export function centerSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { sx: Math.round((width - side) / 2), sy: Math.round((height - side) / 2), side };
}

function isNotFound(error: unknown) {
  return (error as { code?: string } | null)?.code === "storage/object-not-found";
}

async function createdAt(storage: FirebaseStorage, uid: string, slot: PhotoSlot): Promise<number | null> {
  try {
    const meta = await getMetadata(ref(storage, photoPath(uid, slot)));
    const at = Date.parse(meta.timeCreated);
    return Number.isFinite(at) ? at : 0;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export type LoadedPhoto = { slot: PhotoSlot; blob: Blob };

export async function loadProfilePhoto(storage: FirebaseStorage, uid: string): Promise<LoadedPhoto | null> {
  const [a, b] = await Promise.all(PHOTO_SLOTS.map((slot) => createdAt(storage, uid, slot)));
  const slot = newestSlot({ "sayhi-photo-a": a, "sayhi-photo-b": b });
  if (!slot) return null;
  const blob = await getBlob(ref(storage, photoPath(uid, slot)));
  return { slot, blob };
}

/** Resizes and center-crops the chosen image to a square JPEG. Browser only. */
export async function prepareProfilePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const { sx, sy, side } = centerSquare(bitmap.width, bitmap.height);
    const size = Math.min(PHOTO_SIZE_PX, side);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw new Error("The photo could not be prepared.");
    if (blob.size > PHOTO_MAX_UPLOAD_BYTES) throw new Error("The photo is too large.");
    return blob;
  } finally {
    bitmap.close();
  }
}

async function deleteIfPresent(storage: FirebaseStorage, uid: string, slot: PhotoSlot) {
  try {
    await deleteObject(ref(storage, photoPath(uid, slot)));
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** Uploads a prepared photo into the free slot, then removes the previous one. */
export async function saveProfilePhoto(
  storage: FirebaseStorage,
  uid: string,
  photo: Blob,
  current: PhotoSlot | null,
): Promise<PhotoSlot> {
  const target = nextSlot(current);
  // The rules never allow overwriting, so clear a leftover in the free slot first.
  await deleteIfPresent(storage, uid, target);
  await uploadBytes(ref(storage, photoPath(uid, target)), photo, { contentType: "image/jpeg" });
  const other = target === "sayhi-photo-a" ? "sayhi-photo-b" : "sayhi-photo-a";
  try {
    await deleteIfPresent(storage, uid, other);
  } catch (error) {
    // The new photo is saved and newer, so it is the one shown.
    console.error("Old profile photo cleanup failed", error);
  }
  return target;
}

export async function removeProfilePhoto(storage: FirebaseStorage, uid: string) {
  await Promise.all(PHOTO_SLOTS.map((slot) => deleteIfPresent(storage, uid, slot)));
}
