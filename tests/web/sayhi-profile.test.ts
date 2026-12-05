import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PHOTO_MAX_UPLOAD_BYTES,
  PHOTO_SLOTS,
  centerSquare,
  newestSlot,
  nextSlot,
  photoFileProblem,
  photoPath,
} from "../../apps/web/src/lib/sayhiProfilePhoto";

const read = (path: string) => readFileSync(path, "utf8");

describe("SayHi profile photo helpers", () => {
  it("stores photos under the owner's profilePhotos folder in two slots", () => {
    expect(PHOTO_SLOTS).toEqual(["sayhi-photo-a", "sayhi-photo-b"]);
    expect(photoPath("abc", "sayhi-photo-a")).toBe("profilePhotos/abc/sayhi-photo-a");
  });

  it("matches the 5 MB storage rule cap", () => {
    expect(PHOTO_MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
    expect(read("storage.rules")).toMatch(/match \/profilePhotos\/\{uid\}\/\{fileName\} \{[\s\S]*?isValidSize\(5 \* 1024 \* 1024\)[\s\S]*?isImage\(\)/);
  });

  it("accepts JPEG, PNG and WebP under 15 MB and rejects everything else", () => {
    expect(photoFileProblem({ type: "image/jpeg", size: 2_000_000 })).toBeNull();
    expect(photoFileProblem({ type: "image/png", size: 10 })).toBeNull();
    expect(photoFileProblem({ type: "image/webp", size: 10 })).toBeNull();
    expect(photoFileProblem({ type: "image/gif", size: 10 })).toMatch(/JPEG, PNG, or WebP/);
    expect(photoFileProblem({ type: "application/pdf", size: 10 })).not.toBeNull();
    expect(photoFileProblem({ type: "image/jpeg", size: 0 })).not.toBeNull();
    expect(photoFileProblem({ type: "image/jpeg", size: 16 * 1024 * 1024 })).toMatch(/15 MB/);
  });

  it("shows the newest slot and uploads into the other one", () => {
    expect(newestSlot({})).toBeNull();
    expect(newestSlot({ "sayhi-photo-a": null, "sayhi-photo-b": null })).toBeNull();
    expect(newestSlot({ "sayhi-photo-a": 5 })).toBe("sayhi-photo-a");
    expect(newestSlot({ "sayhi-photo-a": 5, "sayhi-photo-b": 9 })).toBe("sayhi-photo-b");
    expect(newestSlot({ "sayhi-photo-a": 9, "sayhi-photo-b": 5 })).toBe("sayhi-photo-a");
    expect(nextSlot(null)).toBe("sayhi-photo-a");
    expect(nextSlot("sayhi-photo-a")).toBe("sayhi-photo-b");
    expect(nextSlot("sayhi-photo-b")).toBe("sayhi-photo-a");
  });

  it("center-crops to a square", () => {
    expect(centerSquare(400, 300)).toEqual({ sx: 50, sy: 0, side: 300 });
    expect(centerSquare(300, 500)).toEqual({ sx: 0, sy: 100, side: 300 });
  });

  it("reads photos back with the member's sign-in, never a public download link", () => {
    const lib = read("apps/web/src/lib/sayhiProfilePhoto.ts");
    expect(lib).toContain("getBlob(");
    expect(lib).not.toContain("getDownloadURL");
    expect(lib).not.toContain("customMetadata");
  });
});

describe("SayHi profile page", () => {
  const profile = read("apps/web/src/components/sayhi/SayHiProfile.tsx");
  const page = read("apps/web/src/app/account/bookings/page.tsx");

  it("renders on SayHi for signed-in members", () => {
    expect(page).toContain("<SayHiProfile user={user} onNameSaved={setSavedName} />");
  });

  it("shows every collected business field plus email and phone", () => {
    for (const label of ["Business name", "Your role", "Business type", "Website", "Virginia SCC ID", "Email", "Phone"]) {
      expect(profile).toContain(`label="${label}"`);
    }
    expect(profile).toContain("view.businessDescription");
  });

  it("edits through the same fields and callable the rest of the app uses", () => {
    expect(profile).toContain("<BusinessProfileFields");
    expect(profile).toContain("validateBusinessProfile(draft)");
    expect(profile).toContain("await saveAccountDetails({ ...draft, phone: draftPhone });");
    expect(profile).toContain('getDoc(doc(db, "accountDetails", user.uid))');
    expect(profile).toContain('updateDoc(doc(db, "users", user.uid), { displayName: cleanName, updatedAt: Date.now() })');
    // users rules only let the owner change displayName, membershipTrack and updatedAt.
    expect(read("firestore.rules")).toContain('.hasOnly(["displayName", "membershipTrack", "updatedAt"])');
  });

  it("offers photo upload, replace and remove", () => {
    expect(profile).toContain('type="file"');
    expect(profile).toContain("accept={PHOTO_ACCEPT}");
    expect(profile).toContain('"Change photo" : "Add photo"');
    expect(profile).toContain("removeProfilePhoto(");
  });

  it("keeps brand type and writes SayHi as one word", () => {
    expect(profile).toContain("font-display");
    expect(profile).toContain("#101D4B");
    expect(profile).not.toMatch(/Say Hi\b/);
  });
});
