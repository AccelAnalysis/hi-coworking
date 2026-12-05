"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { updateProfile, type User } from "firebase/auth";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { Camera, CheckCircle2, Globe, Loader2, Pencil, Trash2 } from "lucide-react";
import { db, storage } from "@/lib/firebase";
import { HIG_FIELD, HIG_LABEL, HIG_PRIMARY, HIG_TINTED } from "@/components/forms/HigControls";
import {
  BusinessProfileFields,
  EMPTY_BUSINESS_PROFILE,
  businessDraftFromStored,
  type BusinessProfileDraft,
} from "@/components/account/BusinessProfileFields";
import { saveAccountDetails } from "@/lib/sayhiAccount";
import { callableErrorMessage } from "@/lib/callableError";
import { normalizeUsMobile } from "@/lib/smsConsent";
import {
  PHOTO_ACCEPT,
  loadProfilePhoto,
  photoFileProblem,
  prepareProfilePhoto,
  removeProfilePhoto,
  saveProfilePhoto,
  type PhotoSlot,
} from "@/lib/sayhiProfilePhoto";
import {
  BUSINESS_ROLE_LABELS,
  BUSINESS_TYPE_LABELS,
  INDEPENDENT_LABEL,
  isBusinessProfileComplete,
  validateBusinessProfile,
  type BusinessRole,
  type BusinessType,
} from "../../../../functions/src/providers/businessProfile";

export const SAYHI_PROFILE_ID = "profile";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101D4B]";
const NAME_MAX = 80;

function formatUsPhone(e164: string | null | undefined) {
  const digits = String(e164 || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : "";
}

function initials(name: string, email: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (email[0] || "H").toUpperCase();
}

function websiteLabel(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

type Stored = {
  draft: BusinessProfileDraft;
  phone: string;
  complete: boolean;
};

function DetailRow({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-[15px] text-slate-900">
        {value || <span className="text-slate-400">Not added yet</span>}
      </dd>
    </div>
  );
}

/**
 * The member profile on SayHi: photo, name, contact details and the business
 * profile collected at sign-up, all viewable and editable in place. Business
 * details save through members_saveAccountDetails (the same accountDetails
 * fields sign-up, guest checkout and the admin member record use). The name
 * updates the sign-in profile and the users doc (owner-allowed field).
 */
export function SayHiProfile({ user, onNameSaved }: { user: User; onNameSaved?: (name: string) => void }) {
  const [stored, setStored] = useState<Stored | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [name, setName] = useState(user.displayName || "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<BusinessProfileDraft>(EMPTY_BUSINESS_PROFILE);
  const [draftName, setDraftName] = useState("");
  const [draftPhone, setDraftPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [invalidField, setInvalidField] = useState<string | null>(null);

  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoSlot, setPhotoSlot] = useState<PhotoSlot | null>(null);
  const [photoBusy, setPhotoBusy] = useState<"loading" | "saving" | "removing" | null>("loading");
  const [photoError, setPhotoError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const editHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    getDoc(doc(db, "accountDetails", user.uid))
      .then((snap) => {
        if (!active) return;
        const data = (snap.data() || null) as Record<string, unknown> | null;
        setStored({
          draft: businessDraftFromStored(data),
          phone: formatUsPhone(typeof data?.phone === "string" ? data.phone : ""),
          complete: isBusinessProfileComplete(data),
        });
      })
      .catch((loadFailure) => {
        console.error(loadFailure);
        if (active) {
          setLoadError(true);
          setStored({ draft: EMPTY_BUSINESS_PROFILE, phone: "", complete: false });
        }
      });
    return () => {
      active = false;
    };
  }, [user.uid]);

  // Object URLs are released whenever the shown photo changes.
  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  useEffect(() => {
    let active = true;
    setPhotoBusy("loading");
    loadProfilePhoto(storage, user.uid)
      .then((photo) => {
        if (!active) return;
        setPhotoSlot(photo?.slot ?? null);
        setPhotoUrl(photo ? URL.createObjectURL(photo.blob) : null);
      })
      .catch((photoFailure) => {
        console.error(photoFailure);
      })
      .finally(() => {
        if (active) setPhotoBusy(null);
      });
    return () => {
      active = false;
    };
  }, [user.uid]);

  const startEditing = () => {
    if (!stored) return;
    setDraft(stored.draft);
    setDraftPhone(stored.phone);
    setDraftName(name);
    setError("");
    setStatus("");
    setInvalidField(null);
    setEditing(true);
    window.requestAnimationFrame(() => editHeading.current?.focus());
  };

  const save = async () => {
    setError("");
    setStatus("");
    const cleanName = draftName.replace(/\s+/g, " ").trim();
    if (!cleanName) {
      setInvalidField("name");
      setError("Enter your name.");
      return;
    }
    if (cleanName.length > NAME_MAX) {
      setInvalidField("name");
      setError("Use a shorter name.");
      return;
    }
    if (!normalizeUsMobile(draftPhone)) {
      setInvalidField("phone");
      setError("Enter a 10-digit phone number.");
      return;
    }
    const profile = validateBusinessProfile(draft);
    if (!profile.ok) {
      setInvalidField(profile.field);
      setError(profile.message);
      return;
    }
    setInvalidField(null);
    setBusy(true);
    try {
      await saveAccountDetails({ ...draft, phone: draftPhone });
      if (cleanName !== name) {
        await updateProfile(user, { displayName: cleanName });
        try {
          await updateDoc(doc(db, "users", user.uid), { displayName: cleanName, updatedAt: Date.now() });
        } catch (nameFailure) {
          console.error("Name sync to the member record failed", nameFailure);
        }
        setName(cleanName);
        onNameSaved?.(cleanName);
      }
      setStored({
        draft: { ...profile.value },
        phone: formatUsPhone(normalizeUsMobile(draftPhone) || draftPhone) || draftPhone,
        complete: true,
      });
      setEditing(false);
      setStatus("Profile saved.");
    } catch (saveError) {
      console.error(saveError);
      setError(callableErrorMessage(saveError, "We couldn't save your profile. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const onPhotoChosen = async (file: File | undefined) => {
    setPhotoError("");
    if (!file) return;
    const problem = photoFileProblem(file);
    if (problem) {
      setPhotoError(problem);
      return;
    }
    setPhotoBusy("saving");
    try {
      const prepared = await prepareProfilePhoto(file);
      const slot = await saveProfilePhoto(storage, user.uid, prepared, photoSlot);
      setPhotoSlot(slot);
      setPhotoUrl(URL.createObjectURL(prepared));
    } catch (photoFailure) {
      console.error(photoFailure);
      setPhotoError("We couldn't save that photo. Try a different image.");
    } finally {
      setPhotoBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const onRemovePhoto = async () => {
    setPhotoError("");
    setPhotoBusy("removing");
    try {
      await removeProfilePhoto(storage, user.uid);
      setPhotoSlot(null);
      setPhotoUrl(null);
    } catch (photoFailure) {
      console.error(photoFailure);
      setPhotoError("We couldn't remove your photo. Please try again.");
    } finally {
      setPhotoBusy(null);
    }
  };

  const email = user.email || "";
  const view = stored?.draft ?? EMPTY_BUSINESS_PROFILE;
  const businessName = view.isIndependent ? INDEPENDENT_LABEL : view.company;
  const roleLabel = BUSINESS_ROLE_LABELS[view.role as BusinessRole] || "";
  const typeLabel = BUSINESS_TYPE_LABELS[view.businessType as BusinessType] || "";
  const photoWorking = photoBusy === "saving" || photoBusy === "removing";

  return (
    <section
      id={SAYHI_PROFILE_ID}
      aria-labelledby="sayhi-profile-heading"
      className="mb-8 scroll-mt-24 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200"
      data-testid="sayhi-profile"
    >
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10 lg:p-8">
        <div className="flex flex-row items-center gap-5 lg:flex-col lg:items-center lg:text-center">
          <div className="relative h-24 w-24 shrink-0 sm:h-28 sm:w-28 lg:h-36 lg:w-36">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL from the member's own upload
              <img
                src={photoUrl}
                alt={name ? `${name}'s profile photo` : "Your profile photo"}
                className="h-full w-full rounded-full object-cover ring-4 ring-[#EEF0F6]"
                data-testid="sayhi-profile-photo"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-full w-full items-center justify-center rounded-full bg-[#101D4B] font-display text-3xl font-semibold text-white ring-4 ring-[#EEF0F6] lg:text-4xl"
                data-testid="sayhi-profile-initials"
              >
                {photoBusy === "loading" ? "" : initials(name, email)}
              </div>
            )}
            {photoBusy ? (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-white/60">
                <Loader2 aria-hidden="true" className="h-6 w-6 text-[#101D4B] motion-safe:animate-spin" />
              </div>
            ) : null}
          </div>
          <div className="flex flex-col items-start gap-1 lg:items-center">
            <input
              ref={fileInput}
              id="sayhi-photo-input"
              type="file"
              accept={PHOTO_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => void onPhotoChosen(event.target.files?.[0])}
              data-testid="sayhi-photo-input"
            />
            <button
              type="button"
              className={HIG_TINTED}
              disabled={photoBusy !== null}
              onClick={() => fileInput.current?.click()}
            >
              <Camera aria-hidden="true" className="h-4 w-4" />
              {photoSlot ? "Change photo" : "Add photo"}
            </button>
            {photoSlot ? (
              <button
                type="button"
                disabled={photoBusy !== null}
                onClick={() => void onRemovePhoto()}
                className={`inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-slate-600 hover:text-rose-700 ${FOCUS_RING}`}
              >
                <Trash2 aria-hidden="true" className="h-4 w-4" />
                Remove
              </button>
            ) : null}
            <p className="sr-only" role="status" aria-live="polite">
              {photoWorking ? "Saving your photo" : ""}
            </p>
            {photoError ? <p className="max-w-[16rem] text-sm text-rose-700" role="alert">{photoError}</p> : null}
          </div>
        </div>

        <div className="min-w-0">
          {!editing ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 id="sayhi-profile-heading" className="font-display text-2xl font-semibold text-[#101D4B]">
                    {name || "Your profile"}
                  </h2>
                  <p className="mt-1 text-[15px] text-slate-600">
                    {[roleLabel, businessName].filter(Boolean).join(" · ") || "Tell us about your business"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {stored?.complete ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                      <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" /> Complete
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={startEditing}
                    disabled={!stored}
                    className={HIG_PRIMARY}
                    data-testid="sayhi-profile-edit"
                  >
                    <Pencil aria-hidden="true" className="h-4 w-4" />
                    {stored && !stored.complete ? "Finish profile" : "Edit profile"}
                  </button>
                </div>
              </div>

              {stored && !stored.complete ? (
                <p className="mt-4 rounded-xl bg-[#EEF0F6] px-4 py-3 text-sm text-[#101D4B]" data-testid="business-profile-prompt">
                  {loadError
                    ? "We couldn't load your profile just now. Refresh the page to try again."
                    : "Add your business details before your next visit."}
                </p>
              ) : null}
              {status ? <p className="mt-4 text-sm font-medium text-emerald-700" role="status">{status}</p> : null}

              {!stored ? (
                <div className="mt-6 flex min-h-24 items-center">
                  <Loader2 aria-hidden="true" className="h-6 w-6 text-slate-400 motion-safe:animate-spin" />
                  <span className="sr-only">Loading your profile…</span>
                </div>
              ) : (
                <>
                  {view.businessDescription ? (
                    <p className="mt-5 text-[17px] leading-7 text-slate-800" data-testid="sayhi-profile-description">
                      {view.businessDescription}
                    </p>
                  ) : null}
                  <dl className="mt-6 grid gap-x-8 gap-y-5 border-t border-slate-100 pt-6 sm:grid-cols-2 xl:grid-cols-3">
                    <DetailRow label="Business name" value={businessName} testId="profile-business-name" />
                    <DetailRow label="Your role" value={roleLabel} />
                    <DetailRow label="Business type" value={typeLabel} />
                    <DetailRow
                      label="Website"
                      value={view.website ? (
                        <a
                          href={view.website}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className={`inline-flex items-center gap-1.5 font-medium text-[#101D4B] underline decoration-[#101D4B]/30 underline-offset-2 ${FOCUS_RING}`}
                        >
                          <Globe aria-hidden="true" className="h-4 w-4 shrink-0" />
                          {websiteLabel(view.website)}
                        </a>
                      ) : ""}
                    />
                    <DetailRow label="Virginia SCC ID" value={view.vaSccNumber} />
                    <DetailRow label="Email" value={email} />
                    <DetailRow label="Phone" value={stored.phone} />
                  </dl>
                </>
              )}
            </>
          ) : (
            <form
              noValidate
              className="grid gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
              data-testid="sayhi-profile-form"
            >
              <h2
                id="sayhi-profile-heading"
                ref={editHeading}
                tabIndex={-1}
                className="font-display text-2xl font-semibold text-[#101D4B] focus:outline-none"
              >
                Edit your profile
              </h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label className={`${HIG_LABEL} mb-1.5`} htmlFor="profile-name">Full name</label>
                  <input
                    id="profile-name"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={NAME_MAX}
                    disabled={busy}
                    aria-invalid={invalidField === "name" ? true : undefined}
                    value={draftName}
                    onChange={(event) => setDraftName(event.target.value)}
                    className={HIG_FIELD}
                  />
                </div>
                <div>
                  <label className={`${HIG_LABEL} mb-1.5`} htmlFor="profile-phone">Phone number</label>
                  <input
                    id="profile-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    disabled={busy}
                    aria-invalid={invalidField === "phone" ? true : undefined}
                    value={draftPhone}
                    onChange={(event) => setDraftPhone(event.target.value)}
                    placeholder="(555) 555-5555"
                    className={HIG_FIELD}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={`${HIG_LABEL} mb-1.5`} htmlFor="profile-email">Email</label>
                  <input id="profile-email" type="email" value={email} readOnly disabled className={HIG_FIELD} />
                </div>
              </div>
              <div className="border-t border-slate-100 pt-5">
                <h3 className="mb-4 font-display text-lg font-semibold text-[#101D4B]">Your business</h3>
                <BusinessProfileFields
                  idPrefix="sayhi-business"
                  value={draft}
                  onChange={setDraft}
                  disabled={busy}
                  invalidField={invalidField}
                />
              </div>
              {error ? <p className="text-sm text-rose-700" role="alert">{error}</p> : null}
              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false);
                    setError("");
                    setInvalidField(null);
                  }}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full px-6 text-[15px] font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 ${FOCUS_RING}`}
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className={HIG_PRIMARY} data-testid="sayhi-profile-save">
                  {busy ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-label="Saving" /> : "Save profile"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
