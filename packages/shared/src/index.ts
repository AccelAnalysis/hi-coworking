import { z } from "zod";
import {
  applyMeetingSpaceDiscount,
  meetingPriceLabel,
  PRIVATE_OFFICE_RATES,
} from "./seatCatalog";

/** Browser-navigable URL. Explicitly excludes executable and local protocols. */
export const httpUrlSchema = z
  .string()
  .url()
  .refine((value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "http:" || protocol === "https:";
    } catch {
      return false;
    }
  }, "URL must use the http or https protocol");

// Canonical profile assets are authorized by exact Storage object path. The
// legacy URL fields remain in the profile contract for existing records, but
// new uploads should persist one of these paths instead of a bearer download
// URL.
const storageLeaf = String.raw`[^/\u0000-\u001f\u007f]+`;

export const capabilityStatementStoragePathSchema = z
  .string()
  .min(1)
  .max(1_024)
  .regex(new RegExp(`^capabilityStatements/${storageLeaf}/${storageLeaf}$`));

export const profilePhotoStoragePathSchema = z
  .string()
  .min(1)
  .max(1_024)
  .regex(new RegExp(`^profilePhotos/${storageLeaf}/${storageLeaf}$`));

export const profileVideoStoragePathSchema = z
  .string()
  .min(1)
  .max(1_024)
  .regex(new RegExp(`^profileVideos/${storageLeaf}/(?:raw|processed)/${storageLeaf}$`));

export const profileVideoPosterStoragePathSchema = z.union([
  profilePhotoStoragePathSchema,
  z
    .string()
    .min(1)
    .max(1_024)
    .regex(new RegExp(`^profileVideos/${storageLeaf}/posters/${storageLeaf}$`)),
]);

export const profileAssetStoragePathFields = [
  "capabilityStatementStoragePath",
  "photoStoragePath",
  "videoIntroStoragePath",
  "videoIntroPosterStoragePath",
] as const;

export type ProfileAssetStoragePathField =
  (typeof profileAssetStoragePathFields)[number];

/** Ensures a syntactically canonical asset path is owned by the profile UID. */
export function profileAssetStoragePathBelongsToUid(
  field: ProfileAssetStoragePathField,
  storagePath: string,
  uid: string,
): boolean {
  const parts = storagePath.split("/");
  if (parts[1] !== uid) return false;

  switch (field) {
    case "capabilityStatementStoragePath":
      return capabilityStatementStoragePathSchema.safeParse(storagePath).success;
    case "photoStoragePath":
      return profilePhotoStoragePathSchema.safeParse(storagePath).success;
    case "videoIntroStoragePath":
      return profileVideoStoragePathSchema.safeParse(storagePath).success;
    case "videoIntroPosterStoragePath":
      return profileVideoPosterStoragePathSchema.safeParse(storagePath).success;
  }
}

export const doorTypeSchema = z.enum([
  "OPENING",
  "STANDARD",
  "KEY_ENTRY",
  "SCAN_TO_ENTER",
  "PIN_CODE",
  "PUSH_BAR",
  "EMERGENCY_EXIT",
]);

export type DoorType = z.infer<typeof doorTypeSchema>;

export const elementShapeSchema = z.enum(["RECT", "LINE", "POLY", "ICON", "TEXT"]);
export type ElementShape = z.infer<typeof elementShapeSchema>;

export const floorplanElementTypeSchema = z.enum([
  // Shell / Architecture
  "WALL",
  "ROOM",
  "DOOR",
  "WINDOW",
  "STAIRS",
  "ELEVATOR",
  "BATHROOM",
  "COLUMN",
  "RECEPTION",
  "ENTRANCE",
  "EXIT",
  "FIRE_EXIT",
  "UTILITY",
  // Layout / Ops / Bookable
  "DESK",
  "SEAT",
  "MODE_ZONE",
  "AMENITY",
  "FURNITURE",
  "SIGNAGE",
  "POWER",
  "ACCESS_READER",
  "CAMERA",
  "FIRE_EXTINGUISHER",
  "TRASH",
  "PLANT",
]);

export type FloorplanElementType = z.infer<typeof floorplanElementTypeSchema>;

export const floorplanElementSchema = z.object({
  id: z.string(),
  type: floorplanElementTypeSchema,
  shape: elementShapeSchema.optional(),
  label: z.string().optional(),
  notes: z.string().optional(),
  resourceId: z.string().optional(),
  x: z.number(),
  y: z.number(),
  width: z.number().default(120),
  height: z.number().default(100),
  rotation: z.number().default(0),
  points: z.array(z.number()).optional(),
  closed: z.boolean().optional(),
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  opacity: z.number().min(0).max(1).optional(),
  locked: z.boolean().optional(),
  visible: z.boolean().optional(),
  zIndex: z.number().optional(),
  groupId: z.string().optional(),
  meta: z.record(z.string(), z.any()).optional(),
});

export type FloorplanElement = z.infer<typeof floorplanElementSchema>;

export const shellElementTypeValues = [
  "WALL",
  "ROOM",
  "DOOR",
  "WINDOW",
  "STAIRS",
  "ELEVATOR",
  "BATHROOM",
  "COLUMN",
  "RECEPTION",
  "ENTRANCE",
  "EXIT",
  "FIRE_EXIT",
  "UTILITY",
] as const;

export const layoutElementTypeValues = [
  "DESK",
  "SEAT",
  "MODE_ZONE",
  "AMENITY",
  "FURNITURE",
  "SIGNAGE",
  "POWER",
  "ACCESS_READER",
  "CAMERA",
  "FIRE_EXTINGUISHER",
  "TRASH",
  "PLANT",
] as const;

export type ShellElementType = (typeof shellElementTypeValues)[number];
export type LayoutElementType = (typeof layoutElementTypeValues)[number];

export const SHELL_ELEMENT_TYPES: ReadonlyArray<ShellElementType> = shellElementTypeValues;
export const LAYOUT_ELEMENT_TYPES: ReadonlyArray<LayoutElementType> = layoutElementTypeValues;

export function isShellType(type: FloorplanElementType): type is ShellElementType {
  return (shellElementTypeValues as readonly string[]).includes(type);
}

export function isLayoutType(type: FloorplanElementType): type is LayoutElementType {
  return (layoutElementTypeValues as readonly string[]).includes(type);
}

export const floorBackgroundSchema = z.object({
  storagePath: z.string().optional(),
  downloadUrl: z.string().optional(),
  opacity: z.number().min(0).max(1).default(1),
  scale: z.number().default(1),
  offsetX: z.number().default(0),
  offsetY: z.number().default(0),
  locked: z.boolean().default(true),
});

export const locationDocSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  address: z.string().optional(),
  timezone: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type LocationDoc = z.infer<typeof locationDocSchema>;

export const floorDocSchema = z.object({
  id: z.string(),
  locationId: z.string(),
  name: z.string(),
  levelIndex: z.number(),
  canvasWidth: z.number(),
  canvasHeight: z.number(),
  background: floorBackgroundSchema.optional(),
});

export type FloorDoc = z.infer<typeof floorDocSchema>;

export const shellDocSchema = z.object({
  id: z.string(),
  floorId: z.string(),
  updatedAt: z.number(),
  updatedBy: z.string().optional(),
  elements: z.array(floorplanElementSchema),
});

export type ShellDoc = z.infer<typeof shellDocSchema>;

export const layoutVariantSchema = z.object({
  id: z.string(),
  floorId: z.string(),
  name: z.string(),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
  updatedAt: z.number(),
  updatedBy: z.string().optional(),
  effectiveRules: z
    .object({
      daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
      startTime: z.string().optional(),
      endTime: z.string().optional(),
      precedence: z.enum(["OVERRIDE", "SCHEDULED", "DEFAULT"]).default("SCHEDULED"),
      priority: z.number().int().default(0),
      oneOffOverrideWindows: z
        .array(
          z.object({
            id: z.string().optional(),
            start: z.number(),
            end: z.number(),
            priority: z.number().int().optional(),
          })
        )
        .default([]),
    })
    .optional(),
  elements: z.array(floorplanElementSchema),
});

export type LayoutVariant = z.infer<typeof layoutVariantSchema>;

/** @deprecated Use floorDocSchema + shellDocSchema + layoutVariantSchema instead. */
export const floorplanSchema = z.object({
  id: z.string(),
  name: z.string(),
  levelIndex: z.number(),
  canvasWidth: z.number(),
  canvasHeight: z.number(),
  backgroundImageDataUrl: z.string().optional(),
  elements: z.array(floorplanElementSchema)
});

export type Floorplan = z.infer<typeof floorplanSchema>;

export const resourceTypeSchema = z.enum(["MODE", "SEAT", "ROOM"]);
export type ResourceType = z.infer<typeof resourceTypeSchema>;

export const resourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: resourceTypeSchema,
  exclusiveGroupId: z.string(),
  capacity: z.number().int().nonnegative(),
  /** Guest (non-member) hourly rate in dollars */
  guestRateHourly: z.number().nonnegative(),
  /** Other resources that cannot overlap this one (in addition to exclusive-group MODE rules). */
  blocksResourceIds: z.array(z.string()).optional(),
});

export type Resource = z.infer<typeof resourceSchema>;

export const bookingStatusSchema = z.enum(["CONFIRMED", "PENDING", "CANCELLED", "COMPLETED"]);
export type BookingStatus = z.infer<typeof bookingStatusSchema>;

export const bookingSchema = z.object({
  id: z.string(),
  locationId: z.string().optional(),
  resourceId: z.string(),
  resourceName: z.string(),
  userId: z.string(),
  userName: z.string(),
  start: z.number(), // Timestamp
  end: z.number(),   // Timestamp
  status: bookingStatusSchema,
  totalPrice: z.number(),
  paymentMethod: z.enum(["STRIPE", "CREDITS"]),
  createdAt: z.number()
});

export type Booking = z.infer<typeof bookingSchema>;

// --- User Roles & Entitlements (PR-02) ---

export const userRoleSchema = z.enum([
  "master",
  "admin",
  "staff",
  "member",
  "externalVendor",
  "econPartner",
]);

export type UserRole = z.infer<typeof userRoleSchema>;

export const membershipStatusSchema = z.enum([
  "none",
  "trial",
  "active",
  "pastDue",
  "cancelled",
  "expired",
]);

export type MembershipStatus = z.infer<typeof membershipStatusSchema>;

export const membershipTrackSchema = z.enum([
  "remote_worker",
  "capital_ready_founder",
  "consultant",
  "service_provider",
]);

export type MembershipTrack = z.infer<typeof membershipTrackSchema>;

export const userDocSchema = z.object({
  uid: z.string(),
  email: z.string().email(),
  displayName: z.string().optional(),

  // Role (mirrored from custom claims for convenience; claims are authoritative)
  role: userRoleSchema,

  // Entitlements (Firestore-only — never stored in claims)
  membershipStatus: membershipStatusSchema,
  plan: z.string().optional(),           // e.g. "dayPass", "dedicated", "team"
  expiresAt: z.number().optional(),      // Timestamp
  features: z.record(z.string(), z.boolean()).optional(), // Feature flags
  // "comp" = admin-granted complimentary membership with no Stripe
  // subscription; "stripe" = paid via Stripe Checkout. Absent on older docs.
  membershipSource: z.enum(["stripe", "comp"]).nullable().optional(),
  compEndsAt: z.number().nullable().optional(), // Comp end (ms); null = no end date
  compReason: z.string().nullable().optional(),

  // Membership track (PR-08: personalization)
  membershipTrack: membershipTrackSchema.optional(),

  // Credits & Monetization
  credits: z.number().default(0),
  lifetimeCreditsPurchased: z.number().default(0),

  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type UserDoc = z.infer<typeof userDocSchema>;

// --- Organizations (PR-03) ---

export const orgDocSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  ownerUid: z.string(),
  logoUrl: z.string().optional(),
  website: z.string().url().optional(),
  address: z.string().optional(),
  seatsPurchased: z.number().int().nonnegative().default(0),
  seatsUsed: z.number().int().nonnegative().default(0),
  billingEmail: z.string().email().optional(),
  status: z.enum(["active", "suspended", "cancelled"]).default("active"),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type OrgDoc = z.infer<typeof orgDocSchema>;

export const orgMemberDocSchema = z.object({
  id: z.string(),                      // composite: `${orgId}_${uid}`
  orgId: z.string(),
  uid: z.string(),
  role: z.enum(["owner", "admin", "member"]),
  joinedAt: z.number(),
});

export type OrgMemberDoc = z.infer<typeof orgMemberDocSchema>;

// --- Profiles (PR-03) ---

export const profileDocSchema = z.object({
  uid: z.string(),
  businessName: z.string().optional(),
  bio: z.string().optional(),
  naicsCodes: z.array(z.string()).optional(),
  certifications: z.array(z.string()).optional(),   // e.g. ["8(a)", "WOSB", "HUBZone"]
  verifiedCertifications: z.array(z.string()).optional(), // Server-reviewed; owners edit certifications only
  uei: z.string().optional(),                       // Unique Entity Identifier
  duns: z.string().optional(),
  cageCode: z.string().optional(),
  capabilityStatementUrl: httpUrlSchema.optional(),
  capabilityStatementStoragePath: capabilityStatementStoragePathSchema.optional(),
  photoUrl: httpUrlSchema.optional(),
  photoStoragePath: profilePhotoStoragePathSchema.optional(),
  website: httpUrlSchema.optional(),
  linkedin: httpUrlSchema.optional(),
  profileCompletenessScore: z.number().min(0).max(100).optional(),
  
  // Trust & Badges
  badges: z.array(z.string()).default([]), // e.g. "procurement_ready", "reliable_payee", "verified_business"
  trustStats: z.object({
    referralsConverted: z.number().default(0),
    payoutsPlatformManaged: z.number().default(0),
    payoutsOnTimeRate: z.number().optional(), // 0-100
    medianResponseTimeHours: z.number().optional(),
    disputesOpened: z.number().default(0),
    disputesLost: z.number().default(0),
  }).optional(),

  // Verification & Enrichment
  verificationStatus: z.enum(["none", "pending", "verified", "rejected"]).default("none"),
  verificationSubmittedAt: z.number().optional(),
  verificationReviewedAt: z.number().optional(),
  verificationReviewedBy: z.string().optional(),
  verificationRejectionReason: z.string().optional(),
  enrichmentSource: z.enum(["sam_gov", "usaspending", "manual"]).optional(),
  enrichmentMatchId: z.string().optional(),
  enrichmentData: z.record(z.string(), z.any()).optional(),
  enrichmentLinkedAt: z.number().optional(),
  attestationText: z.string().optional(),
  attestationTimestamp: z.number().optional(),
  attestationAcknowledgedConsequences: z.boolean().optional(),

  // Profile readiness + video
  readinessTier: z.enum(["seat_ready", "bid_ready", "procurement_ready"]).optional(),
  videoIntroUrl: httpUrlSchema.optional(),
  videoIntroStoragePath: profileVideoStoragePathSchema.optional(),
  videoIntroPosterUrl: httpUrlSchema.optional(),
  videoIntroPosterStoragePath: profileVideoPosterStoragePathSchema.optional(),
  videoIntroDurationSec: z.number().optional(),
  videoIntroStatus: z.enum(["processing", "ready", "failed"]).optional(),

  published: z.boolean().default(false),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
}).superRefine((profile, context) => {
  for (const field of profileAssetStoragePathFields) {
    const storagePath = profile[field];
    if (
      typeof storagePath === "string"
      && !profileAssetStoragePathBelongsToUid(field, storagePath, profile.uid)
    ) {
      context.addIssue({
        code: "custom",
        path: [field],
        message: "Profile asset path must be canonical and owned by the profile UID",
      });
    }
  }
});

export type ProfileDoc = z.infer<typeof profileDocSchema>;

export const profileReadinessTierSchema = z.enum(["seat_ready", "bid_ready", "procurement_ready"]);
export type ProfileReadinessTier = z.infer<typeof profileReadinessTierSchema>;

/**
 * Readiness progression:
 * - seat_ready: baseline profile stage
 * - bid_ready: verification complete + capability statement present
 * - procurement_ready: bid_ready + enrichment linked + completeness >= 70 + trust stats present
 */
export function computeReadinessTier(
  profile: Partial<ProfileDoc> | null
): ProfileReadinessTier {
  if (!profile) return "seat_ready";

  const isVerified = profile.verificationStatus === "verified";
  const hasCapabilityStatement = Boolean(
    profile.capabilityStatementStoragePath || profile.capabilityStatementUrl
  );
  const isBidReady = isVerified && hasCapabilityStatement;
  if (!isBidReady) return "seat_ready";

  const hasEnrichment = Boolean(profile.enrichmentMatchId);
  const completeness = profile.profileCompletenessScore ?? 0;
  const hasTrustStats = Boolean(profile.trustStats);
  return hasEnrichment && completeness >= 70 && hasTrustStats
    ? "procurement_ready"
    : "bid_ready";
}

// --- Territories & Verification ---

export const territoryStatusSchema = z.enum(["scheduled", "released", "paused", "archived"]);
export type TerritoryStatus = z.infer<typeof territoryStatusSchema>;

export const territoryDocSchema = z.object({
  fips: z.string(),
  name: z.string(),
  state: z.string(),
  status: territoryStatusSchema,
  releaseDate: z.number().optional(),
  pausedAt: z.number().optional(),
  notes: z.string().optional(),
  boundaryGeoJSON: z.any().optional(),
  centroid: z
    .object({
      lat: z.number(),
      lng: z.number(),
    })
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type TerritoryDoc = z.infer<typeof territoryDocSchema>;

export const verificationDocTypeSchema = z.enum([
  "business_license",
  "ein_letter",
  "utility_bill",
  "government_id",
  "other",
]);
export type VerificationDocType = z.infer<typeof verificationDocTypeSchema>;

export const verificationDocumentStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type VerificationDocumentStatus = z.infer<typeof verificationDocumentStatusSchema>;

export const verificationDocumentSchema = z.object({
  id: z.string(),
  uid: z.string(),
  type: verificationDocTypeSchema,
  label: z.string(),
  storagePath: z.string(),
  downloadUrl: z.string().optional(),
  status: verificationDocumentStatusSchema.default("pending"),
  reviewNote: z.string().optional(),
  uploadedAt: z.number(),
  reviewedAt: z.number().optional(),
  reviewedBy: z.string().optional(),
});
export type VerificationDocument = z.infer<typeof verificationDocumentSchema>;

export const verificationAuditActionSchema = z.enum([
  "enrichment_linked",
  "attestation_signed",
  "doc_uploaded",
  "doc_approved",
  "doc_rejected",
  "status_changed",
  "flag_suspicious",
]);
export type VerificationAuditAction = z.infer<typeof verificationAuditActionSchema>;

export const verificationAuditEntrySchema = z.object({
  id: z.string(),
  uid: z.string(),
  action: verificationAuditActionSchema,
  performedBy: z.string(),
  details: z.string().optional(),
  previousValue: z.string().optional(),
  newValue: z.string().optional(),
  createdAt: z.number(),
});
export type VerificationAuditEntry = z.infer<typeof verificationAuditEntrySchema>;

export interface TransactCheckInput {
  userRole?: UserRole;
  verificationStatus?: ProfileDoc["verificationStatus"];
  territoryStatus?: TerritoryStatus;
  allowAdminBypass?: boolean;
  permittedRoles?: UserRole[];
}

export interface TransactCheckResult {
  allowed: boolean;
  reasons: string[];
}

/**
 * Centralized transact gate:
 * - territory must be released
 * - company/profile must be verified
 * - role must be permitted
 * Admin/master can bypass by default.
 */
export function canTransact(input: TransactCheckInput): TransactCheckResult {
  const reasons: string[] = [];
  const allowAdminBypass = input.allowAdminBypass ?? true;
  const role = input.userRole;

  if (allowAdminBypass && (role === "admin" || role === "master")) {
    return { allowed: true, reasons: [] };
  }

  if (input.territoryStatus !== "released") {
    reasons.push("territory_not_released");
  }

  if (input.verificationStatus !== "verified") {
    reasons.push("company_not_verified");
  }

  const permittedRoles = input.permittedRoles ?? ["member", "externalVendor", "econPartner"];
  if (!role || !permittedRoles.includes(role)) {
    reasons.push("role_not_permitted");
  }

  return { allowed: reasons.length === 0, reasons };
}

// --- RFx (PR-06) ---

export const rfxStatusSchema = z.enum([
  "draft",
  "under_review",
  "open",
  "closed",
  "awarded",
  "rejected",
  "cancelled",
]);
export type RfxStatus = z.infer<typeof rfxStatusSchema>;

export const rfxAdminApprovalSchema = z.enum(["pending", "approved", "rejected"]);
export type RfxAdminApproval = z.infer<typeof rfxAdminApprovalSchema>;

/** Direction for scoring: lower-is-better (price/timeline) vs higher-is-better (experience) */
export const scoringDirectionSchema = z.enum(["lower_is_better", "higher_is_better"]);
export type ScoringDirection = z.infer<typeof scoringDirectionSchema>;

export const evaluationCriterionSchema = z.object({
  id: z.string(),
  label: z.string(),                             // e.g. "Price", "Experience", "Skills"
  weight: z.number().min(0).max(100),            // Percentage weight
  direction: scoringDirectionSchema,             // How to score this criterion
  description: z.string().optional(),            // Guidance for vendors
});

export type EvaluationCriterion = z.infer<typeof evaluationCriterionSchema>;

/** Document that the issuer requests vendors to upload */
export const requestedDocumentSchema = z.object({
  id: z.string(),
  label: z.string(),                             // e.g. "Proof of Insurance", "Past Performance Report"
  required: z.boolean().default(false),
  description: z.string().optional(),            // Instructions for the vendor
});

export type RequestedDocument = z.infer<typeof requestedDocumentSchema>;

export const rfxDocSchema = z.object({
  id: z.string(),
  schemaVersion: z.number().int().optional(),
  title: z.string(),
  description: z.string(),
  naicsCodes: z.array(z.string()).optional(),
  location: z.string().optional(),
  geo: z
    .object({
      lat: z.number(),
      lng: z.number(),
      geohash: z.string(),
    })
    .optional(),
  territoryFips: z.string().optional(),
  dueDate: z.number().optional(),               // Timestamp
  budget: z.string().optional(),                 // Display string (e.g. "$10k–$50k")
  memberOnly: z.boolean().default(false),
  status: rfxStatusSchema,
  createdBy: z.string(),                         // uid
  ownerUid: z.string().optional(),               // v2 authoritative owner; createdBy retained for legacy
  orgId: z.string().optional(),
  createdByName: z.string().optional(),          // Denormalized display name
  visibility: z.enum(["public", "members"]).optional(),
  template: z.string().optional(),               // Template ID used
  evaluationCriteria: z.array(evaluationCriterionSchema).default([]),
  requestedDocuments: z.array(requestedDocumentSchema).default([]),
  adminApprovalStatus: rfxAdminApprovalSchema.default("pending"),
  adminReviewNote: z.string().optional(),
  approvedAt: z.number().optional(),
  approvedBy: z.string().optional(),
  rejectedAt: z.number().optional(),
  rejectedBy: z.string().optional(),
  cancelledAt: z.number().optional(),
  cancelledBy: z.string().optional(),
  cancellationReason: z.string().optional(),
  awardedResponseId: z.string().optional(),
  responseCount: z.number().default(0),
  version: z.number().int().nonnegative().optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type RfxDoc = z.infer<typeof rfxDocSchema>;

export const rfxResponseStatusSchema = z.enum([
  "pending", // legacy submitted state
  "submitted",
  "under_review",
  "accepted",
  "declined",
]);
export type RfxResponseStatus = z.infer<typeof rfxResponseStatusSchema>;

/** A single uploaded document matching a requestedDocument */
export const uploadedDocumentSchema = z.object({
  requestedDocId: z.string().optional(),         // Links to requestedDocument.id when RFx requested it
  label: z.string(),
  storagePath: z.string().optional(),             // v2 canonical authorization source
  url: z.string().optional(),                     // legacy bearer URL; never authoritative
  fileName: z.string(),
  contentType: z.string().optional(),
  size: z.number().int().positive().optional(),
});

export type UploadedDocument = z.infer<typeof uploadedDocumentSchema>;

export const rfxResponseDocSchema = z.object({
  id: z.string(),
  schemaVersion: z.number().int().optional(),
  rfxId: z.string(),
  rfxOwnerUid: z.string(),
  respondentUid: z.string(),
  respondentOrgId: z.string().optional(),
  respondentName: z.string().optional(),
  respondentBusinessName: z.string().optional(), // From ProfileDoc
  // Structured bid fields
  bidAmount: z.number().nonnegative().optional(),
  experience: z.number().nonnegative().optional(),    // Years of relevant experience
  timeline: z.number().nonnegative().optional(),      // Delivery timeline in weeks
  skills: z.string().optional(),                      // Relevant skills description
  pastPerformance: z.string().optional(),             // Past performance summary
  credentials: z.array(z.string()).optional(),        // Certifications/credentials
  references: z.string().optional(),                  // References description
  proposalText: z.string().optional(),                // Free-form approach description
  proposalUrl: z.string().optional(),                 // Main proposal file (Storage URL)
  proposalStoragePath: z.string().optional(),         // v2 canonical private path
  uploadedDocuments: z.array(uploadedDocumentSchema).default([]),
  // Scoring (computed by evaluation)
  criteriaScores: z.record(z.string(), z.number()).optional(),
  totalScore: z.number().optional(),
  evaluationNotes: z.string().optional(),
  evaluatedBy: z.string().optional(),
  evaluatedAt: z.number().optional(),
  status: rfxResponseStatusSchema.default("pending"),
  submittedAt: z.number(),
  updatedAt: z.number().optional(),
  version: z.number().int().nonnegative().optional(),
});

export type RfxResponseDoc = z.infer<typeof rfxResponseDocSchema>;

// --- RFx Templates ---

export interface RfxTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  defaultTitle: string;
  defaultDescription: string;
  defaultCriteria: EvaluationCriterion[];
  defaultDocuments: RequestedDocument[];
  suggestedNaics: string[];
}

export const RFX_TEMPLATES: RfxTemplate[] = [
  {
    id: "standard-goods",
    name: "Standard Goods & Services",
    description: "General procurement of goods or professional services",
    category: "General",
    defaultTitle: "Request for Proposal — Goods & Services",
    defaultDescription: "We are seeking qualified vendors to provide goods and/or professional services. Please review the requirements below and submit your proposal.",
    defaultCriteria: [
      { id: "price", label: "Price", weight: 30, direction: "lower_is_better", description: "Proposed cost for the scope of work" },
      { id: "experience", label: "Experience / Past Performance", weight: 25, direction: "higher_is_better", description: "Years and depth of relevant experience" },
      { id: "skills", label: "Skills & Technical Approach", weight: 20, direction: "higher_is_better", description: "Relevant skills and proposed methodology" },
      { id: "credentials", label: "Credentials / Certifications", weight: 15, direction: "higher_is_better", description: "Relevant certifications and qualifications" },
      { id: "references", label: "References", weight: 10, direction: "higher_is_better", description: "Quality and relevance of references" },
    ],
    defaultDocuments: [
      { id: "capability-stmt", label: "Capability Statement", required: true, description: "Company capability statement (PDF)" },
    ],
    suggestedNaics: [],
  },
  {
    id: "software-it",
    name: "Software & IT Services",
    description: "Software development, IT consulting, or technology solutions",
    category: "Technology",
    defaultTitle: "Request for Proposal — Software & IT Services",
    defaultDescription: "We are seeking qualified technology vendors or consultants. Please describe your technical approach, relevant experience, and team qualifications.",
    defaultCriteria: [
      { id: "skills", label: "Technical Skills & Approach", weight: 30, direction: "higher_is_better", description: "Technical expertise and proposed solution architecture" },
      { id: "experience", label: "Experience / Past Performance", weight: 25, direction: "higher_is_better", description: "Track record with similar projects" },
      { id: "price", label: "Price", weight: 20, direction: "lower_is_better", description: "Proposed cost and pricing structure" },
      { id: "timeline", label: "Timeline", weight: 15, direction: "lower_is_better", description: "Estimated delivery timeline in weeks" },
      { id: "references", label: "References", weight: 10, direction: "higher_is_better", description: "Client references for similar work" },
    ],
    defaultDocuments: [
      { id: "capability-stmt", label: "Capability Statement", required: true, description: "Company capability statement (PDF)" },
      { id: "portfolio", label: "Portfolio / Case Studies", required: false, description: "Examples of similar completed projects" },
    ],
    suggestedNaics: ["541511", "541512", "541519"],
  },
  {
    id: "construction",
    name: "Construction & Facilities",
    description: "Construction, renovation, or facilities management",
    category: "Construction",
    defaultTitle: "Request for Proposal — Construction Services",
    defaultDescription: "We are seeking licensed contractors for construction or renovation work. Bidders must provide proof of insurance and relevant licenses.",
    defaultCriteria: [
      { id: "price", label: "Price", weight: 30, direction: "lower_is_better", description: "Total bid amount" },
      { id: "experience", label: "Experience / Past Performance", weight: 25, direction: "higher_is_better", description: "Years of experience and similar project history" },
      { id: "timeline", label: "Timeline", weight: 20, direction: "lower_is_better", description: "Project completion timeline in weeks" },
      { id: "credentials", label: "Licenses & Certifications", weight: 15, direction: "higher_is_better", description: "Relevant contractor licenses and safety certifications" },
      { id: "references", label: "References", weight: 10, direction: "higher_is_better", description: "Client references from similar projects" },
    ],
    defaultDocuments: [
      { id: "insurance", label: "Proof of Insurance", required: true, description: "Certificate of insurance (COI)" },
      { id: "license", label: "Contractor License", required: true, description: "Valid contractor license" },
      { id: "capability-stmt", label: "Capability Statement", required: false, description: "Company capability statement" },
    ],
    suggestedNaics: ["236220", "236210", "238990"],
  },
  {
    id: "consulting",
    name: "Consulting & Professional Services",
    description: "Strategy, management, financial, or specialized consulting",
    category: "Consulting",
    defaultTitle: "Request for Proposal — Consulting Services",
    defaultDescription: "We are seeking experienced consultants to provide advisory or professional services. Emphasis is on expertise, methodology, and proven results.",
    defaultCriteria: [
      { id: "experience", label: "Experience / Past Performance", weight: 30, direction: "higher_is_better", description: "Depth and relevance of consulting experience" },
      { id: "skills", label: "Methodology & Approach", weight: 25, direction: "higher_is_better", description: "Proposed methodology and analytical approach" },
      { id: "credentials", label: "Credentials / Certifications", weight: 20, direction: "higher_is_better", description: "Professional certifications and qualifications" },
      { id: "price", label: "Price", weight: 15, direction: "lower_is_better", description: "Proposed fee structure" },
      { id: "references", label: "References", weight: 10, direction: "higher_is_better", description: "Client references and testimonials" },
    ],
    defaultDocuments: [
      { id: "capability-stmt", label: "Capability Statement", required: true, description: "Company capability statement (PDF)" },
      { id: "methodology", label: "Methodology Document", required: false, description: "Detailed description of your approach" },
    ],
    suggestedNaics: ["541611", "541612", "541618"],
  },
];

// --- RFx Scoring Utility ---

/**
 * Compute the score for a single criterion given a set of response values.
 * For "lower_is_better": score = (max - value) / (max - min) * 100
 * For "higher_is_better": score = (value - min) / (max - min) * 100
 * If all values are equal, score = 100 for everyone.
 */
export function computeCriterionScore(
  value: number,
  allValues: number[],
  direction: ScoringDirection
): number {
  const min = Math.min(...allValues);
  const max = Math.max(...allValues);
  if (max === min) return 100;
  if (direction === "lower_is_better") {
    return ((max - value) / (max - min)) * 100;
  }
  return ((value - min) / (max - min)) * 100;
}

/**
 * Compute weighted total score for a response given criteria and all responses' numeric values.
 * Returns { criteriaScores, totalScore }.
 */
export function computeRfxScores(
  responseValues: Record<string, number>,
  allResponsesValues: Record<string, number>[],
  criteria: EvaluationCriterion[]
): { criteriaScores: Record<string, number>; totalScore: number } {
  const criteriaScores: Record<string, number> = {};
  let totalScore = 0;
  const weightSum = criteria.reduce((s, c) => s + c.weight, 0) || 1;

  for (const criterion of criteria) {
    const val = responseValues[criterion.id];
    if (val == null) continue;
    const allVals = allResponsesValues
      .map((r) => r[criterion.id])
      .filter((v): v is number => v != null);
    if (allVals.length === 0) continue;
    const score = computeCriterionScore(val, allVals, criterion.direction);
    criteriaScores[criterion.id] = Math.round(score * 10) / 10;
    totalScore += (score * criterion.weight) / weightSum;
  }

  return { criteriaScores, totalScore: Math.round(totalScore * 10) / 10 };
}

// --- Referral Policies & Disputes (Moved up for dependency) ---

export const referralPolicyTemplateSchema = z.enum(["flat_fee", "percentage_first_invoice", "recurring", "tiered"]);
export type ReferralPolicyTemplate = z.infer<typeof referralPolicyTemplateSchema>;

export const referralPolicyDocSchema = z.object({
  id: z.string(),
  uid: z.string(), // Provider uid
  acceptingReferrals: z.boolean().default(false),
  template: referralPolicyTemplateSchema,
  terms: z.string(), // Detailed text description or JSON string of tiers
  attributionWindowDays: z.number().default(90),
  payoutTrigger: z.string(), // e.g. "Net 10 after payment"
  customTerms: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type ReferralPolicyDoc = z.infer<typeof referralPolicyDocSchema>;

/** Legacy mixed-referral dispute document retained for compatibility. */
export const legacyReferralDisputeDocSchema = z.object({
  id: z.string(),
  referralId: z.string(),
  openerUid: z.string(),
  reason: z.string(),
  evidenceUrls: z.array(z.string()).default([]),
  status: z.enum(["open", "under_review", "resolved_upheld", "resolved_dismissed"]),
  adminNotes: z.string().optional(),
  resolutionAt: z.number().optional(),
  createdAt: z.number(),
});
export type LegacyReferralDisputeDoc = z.infer<typeof legacyReferralDisputeDocSchema>;

/** @deprecated Use a domain-specific dispute schema. */
export const referralDisputeDocSchema = legacyReferralDisputeDocSchema;
/** @deprecated Use LegacyReferralDisputeDoc or BusinessReferralDisputeDoc. */
export type ReferralDisputeDoc = LegacyReferralDisputeDoc;

// --- Referrals (PR-03) ---

export const referralStatusSchema = z.enum([
  "pending", 
  "contacted", // legacy/invite
  "accepted",  // business_intro: provider accepted
  "declined",  // business_intro: provider declined
  "converted", 
  "expired",
  "disputed",
  "paid"       // business_intro: payout complete
]);
export type ReferralStatus = z.infer<typeof referralStatusSchema>;

export const referralTypeSchema = z.enum(["platform_invite", "business_intro"]);
export type ReferralType = z.infer<typeof referralTypeSchema>;

export const referralDocSchema = z.object({
  id: z.string(),
  type: referralTypeSchema.default("platform_invite"),
  
  referrerUid: z.string(),
  
  // Platform Invite (Refer User)
  referredEmail: z.string().email().optional(), // Required for platform_invite
  referredName: z.string().optional(),
  
  // Business Intro (Refer Client to Provider)
  providerUid: z.string().optional(), // The member receiving the referral
  clientName: z.string().optional(),
  clientEmail: z.string().email().optional(),
  clientPhone: z.string().optional(),
  clientCompany: z.string().optional(),
  
  // Policy snapshot at time of referral (to lock in terms)
  policySnapshot: z.object({
    template: referralPolicyTemplateSchema,
    terms: z.string(),
    amountCents: z.number().optional(), // Fixed fee or calculated placeholder
    percentage: z.number().optional(), // For percentage based
    currency: z.string().default("USD"),
    attributionWindowDays: z.number().default(90),
    payoutTrigger: z.string().optional(),
  }).optional(),

  status: referralStatusSchema,
  note: z.string().optional(), // Note from referrer to provider/invitee
  
  // Lifecycle
  viewedByProvider: z.boolean().default(false),
  acceptedAt: z.number().optional(),
  convertedAt: z.number().optional(),
  paidAt: z.number().optional(),
  
  // Payout Details
  payoutMethod: z.enum(["manual", "platform"]).optional(),
  payoutProofUrl: z.string().optional(), // For manual payouts
  payoutPaymentId: z.string().optional(), // For platform payouts (linked PaymentDoc)
  
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type ReferralDoc = z.infer<typeof referralDocSchema>;

// --- Corrected Exchange referral domains (Run 1) ---

/**
 * Platform membership invitations are distinct from private business referrals.
 * Legacy records may remain in `referrals` while callers use this contract.
 */
export const platformInviteStatusSchema = z.enum(["pending", "claimed", "expired", "cancelled"]);
export type PlatformInviteStatus = z.infer<typeof platformInviteStatusSchema>;

export const platformInviteDocSchema = z.object({
  id: z.string(),
  schemaVersion: z.literal(1).default(1),
  inviterUid: z.string(),
  invitedEmail: z.string().email(),
  invitedName: z.string().optional(),
  status: platformInviteStatusSchema,
  attributionCode: z.string().optional(),
  claimedByUid: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
  claimedAt: z.number().optional(),
  expiresAt: z.number().optional(),
  legacyReferralId: z.string().optional(),
});
export type PlatformInviteDoc = z.infer<typeof platformInviteDocSchema>;

export const businessReferralTypeSchema = z.enum([
  "customer_introduction",
  "business_lead",
  "project_opportunity",
  "service_need",
  "partner_introduction",
  "other",
]);
export type BusinessReferralType = z.infer<typeof businessReferralTypeSchema>;

export const businessReferralConsentStatusSchema = z.enum([
  "not_required",
  "pending",
  "confirmed",
  "withdrawn",
  "unknown_legacy",
]);
export type BusinessReferralConsentStatus = z.infer<typeof businessReferralConsentStatusSchema>;

export const businessReferralStatusSchema = z.enum([
  "draft",
  "sent",
  "accepted",
  "declined",
  "in_progress",
  "converted",
  "closed",
  "withdrawn",
  "expired",
]);
export type BusinessReferralStatus = z.infer<typeof businessReferralStatusSchema>;

export const businessReferralCompensationStatusSchema = z.enum([
  "none",
  "proposed",
  "agreed",
  "due",
  "processing",
  "settled",
  "disputed",
  "cancelled",
]);
export type BusinessReferralCompensationStatus = z.infer<
  typeof businessReferralCompensationStatusSchema
>;

export const businessReferralCompensationPolicySchema = z.object({
  type: z.enum(["none", "fixed", "percentage", "custom"]).default("none"),
  amountCents: z.number().int().positive().optional(),
  percentageBasisPoints: z.number().int().min(1).max(10_000).optional(),
  terms: z.string().optional(),
  status: businessReferralCompensationStatusSchema.default("none"),
  lockedAt: z.number().optional(),
});
export type BusinessReferralCompensationPolicy = z.infer<
  typeof businessReferralCompensationPolicySchema
>;

export const businessReferralOutcomeSchema = z.object({
  type: z.enum([
    "converted",
    "not_a_fit",
    "unable_to_contact",
    "declined_by_customer",
    "duplicate",
    "other",
  ]),
  summary: z.string().optional(),
  recordedAt: z.number(),
  recordedByUid: z.string(),
});
export type BusinessReferralOutcome = z.infer<typeof businessReferralOutcomeSchema>;

/**
 * Third-party contact data is stored separately in businessReferralContacts.
 * The primary document deliberately contains only a minimized party summary.
 */
export const businessReferralDocSchema = z.object({
  id: z.string(),
  schemaVersion: z.literal(1).default(1),
  referrerUid: z.string(),
  referrerOrgId: z.string().optional(),
  recipientUid: z.string().optional(),
  recipientOrgId: z.string().optional(),
  assignedStaffUids: z.array(z.string()).default([]),
  referralType: businessReferralTypeSchema,
  title: z.string(),
  needSummary: z.string(),
  category: z.string().optional(),
  naicsCodes: z.array(z.string()).optional(),
  territoryFips: z.string().optional(),
  referredPartySummary: z
    .object({
      type: z.enum(["person", "business"]),
      companyName: z.string().optional(),
    })
    .optional(),
  consentStatus: businessReferralConsentStatusSchema,
  consentConfirmedAt: z.number().optional(),
  consentConfirmedByUid: z.string().optional(),
  consentWithdrawnAt: z.number().optional(),
  consentWithdrawnByUid: z.string().optional(),
  status: businessReferralStatusSchema,
  outcome: businessReferralOutcomeSchema.optional(),
  compensationPolicy: businessReferralCompensationPolicySchema.default({ type: "none", status: "none" }),
  relatedRfxId: z.string().optional(),
  relatedTeamId: z.string().optional(),
  relatedOpportunityId: z.string().optional(),
  version: z.number().int().nonnegative().default(0),
  createdAt: z.number(),
  updatedAt: z.number(),
  sentAt: z.number().optional(),
  expiresAt: z.number().optional(),
  expiredAt: z.number().optional(),
  acceptedAt: z.number().optional(),
  respondedAt: z.number().optional(),
  respondedByUid: z.string().optional(),
  recipientResponseNote: z.string().optional(),
  inProgressAt: z.number().optional(),
  closedAt: z.number().optional(),
  withdrawnAt: z.number().optional(),
  withdrawnByUid: z.string().optional(),
  activeDisputeId: z.string().optional(),
  compensationStatusBeforeDispute: businessReferralCompensationStatusSchema.optional(),
  legacyCompensationReviewRequired: z.boolean().optional(),
  legacyReferralId: z.string().optional(),
});
export type BusinessReferralDoc = z.infer<typeof businessReferralDocSchema>;

export const businessReferralContactDocSchema = z.object({
  id: z.string(), // Same as referral id
  referralId: z.string(),
  type: z.enum(["person", "business"]),
  name: z.string().optional(),
  companyName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  createdByUid: z.string(),
  referrerUid: z.string(),
  referrerOrgId: z.string().optional(),
  recipientUid: z.string().optional(),
  recipientOrgId: z.string().optional(),
  consentStatus: businessReferralConsentStatusSchema,
  recipientDisclosureAllowed: z.boolean(),
  legacyReferralId: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type BusinessReferralContactDoc = z.infer<typeof businessReferralContactDocSchema>;

export const businessReferralDisputeStatusSchema = z.enum([
  "open",
  "under_review",
  "resolved_upheld",
  "resolved_dismissed",
  "resolved_agreement",
]);
export type BusinessReferralDisputeStatus = z.infer<typeof businessReferralDisputeStatusSchema>;

/** Consent-aware business-referral dispute stored in businessReferralDisputes. */
export const businessReferralDisputeDocSchema = z.object({
  id: z.string(),
  referralId: z.string(),
  openerUid: z.string(),
  referrerUid: z.string(),
  recipientUid: z.string().nullable(),
  referrerOrgId: z.string().nullable(),
  recipientOrgId: z.string().nullable(),
  assignedStaffUids: z.array(z.string()).default([]),
  reason: z.string(),
  evidenceStoragePaths: z.array(z.string()).default([]),
  status: businessReferralDisputeStatusSchema,
  resolutionNote: z.string().optional(),
  resolvedAt: z.number().optional(),
  resolvedByUid: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type BusinessReferralDisputeDoc = z.infer<typeof businessReferralDisputeDocSchema>;

// --- Events (PR-03) ---

export const eventStatusSchema = z.enum(["draft", "published", "cancelled", "completed"]);
export type EventStatus = z.infer<typeof eventStatusSchema>;

export const eventFormatSchema = z.enum(["in-person", "virtual", "hybrid"]);
export type EventFormat = z.infer<typeof eventFormatSchema>;

export const eventTicketTypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  priceCents: z.number().nonnegative(),
  quantity: z.number().optional(), // Total available
  soldCount: z.number().default(0),
  description: z.string().optional(),
  targetAudience: z.enum(["public", "member", "vip"]).default("public"),
});
export type EventTicketType = z.infer<typeof eventTicketTypeSchema>;

export const eventSponsorshipTierSchema = z.object({
  id: z.string(),
  name: z.string(), // e.g. "Bronze", "Silver", "Gold"
  priceCents: z.number().nonnegative(),
  slots: z.number(), // max sponsors
  soldCount: z.number().default(0),
  benefits: z.array(z.string()),
});
export type EventSponsorshipTier = z.infer<typeof eventSponsorshipTierSchema>;

export const eventMediaImageSchema = z.object({
  storagePath: z.string(),
  downloadUrl: z.string().optional(),
  alt: z.string(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type EventMediaImage = z.infer<typeof eventMediaImageSchema>;

export const eventPromoVideoSchema = z.object({
  type: z.enum(["upload", "youtube", "vimeo"]),
  url: z.string().optional(),
  storagePath: z.string().optional(),
  thumbnail: eventMediaImageSchema.optional(),
});
export type EventPromoVideo = z.infer<typeof eventPromoVideoSchema>;

export const eventSpeakerCardSchema = z.object({
  name: z.string(),
  title: z.string().optional(),
  headshotImage: eventMediaImageSchema.optional(),
  socials: z.record(z.string(), z.string()).optional(),
});
export type EventSpeakerCard = z.infer<typeof eventSpeakerCardSchema>;

export const eventAudienceRulesSchema = z.object({
  membershipTiers: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  interests: z.array(z.string()).default([]),
  proximityRadiusMiles: z.number().nonnegative().optional(),
});
export type EventAudienceRules = z.infer<typeof eventAudienceRulesSchema>;

export const eventCampaignSummarySchema = z.object({
  status: z.enum(["draft", "scheduled", "active", "paused", "completed"]).default("draft"),
  schedule: z.object({
    announceAt: z.number().optional(),
    reminderAt7d: z.number().optional(),
    reminderAt1d: z.number().optional(),
    reminderAt1h: z.number().optional(),
    followUpAt: z.number().optional(),
  }).optional(),
  channels: z.array(z.enum(["email", "sms", "push", "in_app", "social"])).default([]),
  copyVariants: z.record(z.string(), z.string()).default({}),
  utmBase: z.object({
    source: z.string().optional(),
    medium: z.string().optional(),
    campaign: z.string().optional(),
    content: z.string().optional(),
  }).optional(),
});
export type EventCampaignSummary = z.infer<typeof eventCampaignSummarySchema>;

export const eventSeriesDocSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  format: eventFormatSchema,
  status: eventStatusSchema,
  timezone: z.string().default("America/New_York"),
  rrule: z.string().optional(),
  startTimeOfDay: z.string().optional(), // HH:mm (24h)
  durationMins: z.number().int().positive().optional(),
  seriesStartDate: z.number().optional(),
  seriesEndDate: z.number().optional(),
  exceptions: z.array(z.number()).default([]),
  overrides: z.record(z.string(), z.record(z.string(), z.any())).default({}),
  location: z.string().optional(),
  virtualUrl: z.string().url().optional(),
  seatCap: z.number().int().nonnegative().optional(),
  price: z.number().nonnegative().default(0),
  currency: z.string().default("USD"),
  linkedRfxId: z.string().optional(),
  recordingUrl: z.string().url().optional(),
  ticketTypes: z.array(eventTicketTypeSchema).default([]),
  sponsorships: z.array(eventSponsorshipTierSchema).default([]),
  allowVendorTables: z.boolean().default(false),
  vendorTablePriceCents: z.number().optional(),
  upsellProducts: z.array(z.string()).default([]),
  heroImage: eventMediaImageSchema.optional(),
  gallery: z.array(eventMediaImageSchema).default([]),
  promoVideo: eventPromoVideoSchema.optional(),
  speakerCards: z.array(eventSpeakerCardSchema).default([]),
  sponsorLogos: z.array(eventMediaImageSchema).default([]),
  topics: z.array(z.string()).default([]),
  audienceRules: eventAudienceRulesSchema.optional(),
  campaign: eventCampaignSummarySchema.optional(),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type EventSeriesDoc = z.infer<typeof eventSeriesDocSchema>;

export const eventDocSchema = z.object({
  id: z.string(),
  seriesId: z.string().optional(),
  occurrenceDate: z.number().optional(),
  isOverride: z.boolean().default(false),
  occurrenceStartTime: z.number().optional(),
  occurrenceEndTime: z.number().optional(),
  title: z.string(),
  description: z.string(),
  format: eventFormatSchema,
  location: z.string().optional(),
  virtualUrl: z.string().url().optional(),
  startTime: z.number(),                         // Timestamp
  endTime: z.number(),                           // Timestamp
  seatCap: z.number().int().nonnegative().optional(),
  registrationCount: z.number().default(0),
  price: z.number().nonnegative().default(0),    // 0 = free
  currency: z.string().default("USD"),
  imageUrl: z.string().optional(),
  heroImage: eventMediaImageSchema.optional(),
  gallery: z.array(eventMediaImageSchema).default([]),
  promoVideo: eventPromoVideoSchema.optional(),
  speakerCards: z.array(eventSpeakerCardSchema).default([]),
  sponsorLogos: z.array(eventMediaImageSchema).default([]),
  linkedRfxId: z.string().optional(),            // Link to RFx
  recordingUrl: z.string().url().optional(),     // Post-event recording archive (PR-15)
  topics: z.array(z.string()).default([]),
  audienceRules: eventAudienceRulesSchema.optional(),
  campaign: eventCampaignSummarySchema.optional(),
  status: eventStatusSchema,
  
  // Monetization
  ticketTypes: z.array(eventTicketTypeSchema).default([]),
  sponsorships: z.array(eventSponsorshipTierSchema).default([]),
  allowVendorTables: z.boolean().default(false),
  vendorTablePriceCents: z.number().optional(),
  upsellProducts: z.array(z.string()).default([]), // IDs of ProductDocs (kits)

  createdBy: z.string(),                         // uid (admin)
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type EventDoc = z.infer<typeof eventDocSchema>;

export const eventRegistrationDocSchema = z.object({
  uid: z.string(),
  eventId: z.string(),
  displayName: z.string().optional(),
  email: z.string().email().optional(),
  registeredAt: z.number(),
  paymentId: z.string().optional(),              // Linked payment if paid event
  ticketTypeId: z.string().optional(),
  quantity: z.number().int().positive().default(1),
  amountPaidCents: z.number().int().nonnegative().optional(),
  status: z.enum(["active", "cancelled", "refunded"]).default("active"),
  registrationSource: z.object({
    utmSource: z.string().optional(),
    utmMedium: z.string().optional(),
    utmCampaign: z.string().optional(),
    utmContent: z.string().optional(),
  }).optional(),
  checkedInAt: z.number().optional(),
  checkInToken: z.string().optional(),
  waitlistPromotedAt: z.number().optional(),
});

export type EventRegistrationDoc = z.infer<typeof eventRegistrationDocSchema>;

export const eventWaitlistEntryDocSchema = z.object({
  uid: z.string(),
  eventId: z.string(),
  displayName: z.string().optional(),
  email: z.string().email().optional(),
  joinedAt: z.number(),
  status: z.enum(["waiting", "notified", "claimed", "expired", "removed"]).default("waiting"),
  notifiedAt: z.number().optional(),
  claimExpiresAt: z.number().optional(),
  notificationToken: z.string().optional(),
});

export type EventWaitlistEntryDoc = z.infer<typeof eventWaitlistEntryDocSchema>;

export const eventCampaignDocSchema = z.object({
  id: z.string(),
  eventId: z.string().optional(),
  seriesId: z.string().optional(),
  status: z.enum(["draft", "scheduled", "active", "paused", "completed"]).default("draft"),
  channels: z.array(z.enum(["email", "sms", "push", "in_app", "social"])).default([]),
  audienceRules: eventAudienceRulesSchema.optional(),
  schedule: z.object({
    announceAt: z.number().optional(),
    reminderOffsetsHours: z.array(z.number()).default([]),
    followUpAt: z.number().optional(),
  }).optional(),
  copyVariants: z.record(z.string(), z.string()).default({}),
  utmBase: z.object({
    source: z.string().optional(),
    medium: z.string().optional(),
    campaign: z.string().optional(),
    content: z.string().optional(),
  }).optional(),
  stats: z.object({
    impressions: z.number().int().nonnegative().default(0),
    clicks: z.number().int().nonnegative().default(0),
    registrations: z.number().int().nonnegative().default(0),
    conversionRate: z.number().nonnegative().default(0),
  }).default({ impressions: 0, clicks: 0, registrations: 0, conversionRate: 0 }),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type EventCampaignDoc = z.infer<typeof eventCampaignDocSchema>;

export const campaignJobDocSchema = z.object({
  id: z.string(),
  campaignId: z.string(),
  type: z.enum(["announce", "reminder", "starting_soon", "follow_up"]),
  scheduledFor: z.number(),
  status: z.enum(["pending", "processing", "sent", "failed"]).default("pending"),
  recipientCount: z.number().int().nonnegative().default(0),
  createdAt: z.number(),
  processedAt: z.number().optional(),
  error: z.string().optional(),
});
export type CampaignJobDoc = z.infer<typeof campaignJobDocSchema>;

export const eventShareKitDocSchema = z.object({
  id: z.string(),
  eventId: z.string().optional(),
  seriesId: z.string().optional(),
  assets: z.array(z.object({
    variant: z.enum(["square", "vertical", "horizontal"]),
    storagePath: z.string(),
    downloadUrl: z.string().optional(),
  })).default([]),
  captions: z.record(z.string(), z.string()).default({}),
  trackedLink: z.string().optional(),
  status: z.enum(["generating", "ready", "approved", "archived"]).default("generating"),
  generatedAt: z.number().optional(),
  approvedAt: z.number().optional(),
  approvedBy: z.string().optional(),
  createdAt: z.number(),
});
export type EventShareKitDoc = z.infer<typeof eventShareKitDocSchema>;

export const socialPostDocSchema = z.object({
  id: z.string(),
  eventId: z.string().optional(),
  seriesId: z.string().optional(),
  channel: z.enum(["linkedin", "facebook", "instagram", "x"]),
  scheduledFor: z.number(),
  status: z.enum(["draft", "approved", "scheduled", "posted", "failed"]).default("draft"),
  assetRef: z.string().optional(),
  caption: z.string(),
  link: z.string().optional(),
  retries: z.number().int().nonnegative().default(0),
  postedAt: z.number().optional(),
  postUrl: z.string().optional(),
  error: z.string().optional(),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type SocialPostDoc = z.infer<typeof socialPostDocSchema>;

// --- Payments (PR-03) ---

export const paymentProviderSchema = z.enum([
  "stripe",
  "quickbooks_link",
  "quickbooks_invoice",
  "quickbooks_payments",
]);
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;

export const paymentStatusSchema = z.enum(["pending", "paid", "failed", "refunded", "partially_refunded"]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const paymentPurposeSchema = z.enum(["membership", "event", "rfx", "booking", "referral", "bookstore", "other"]);
export type PaymentPurpose = z.infer<typeof paymentPurposeSchema>;

export const paymentDocSchema = z.object({
  id: z.string(),
  uid: z.string(),
  orgId: z.string().optional(),
  provider: paymentProviderSchema,
  amount: z.number().nonnegative(),
  currency: z.string().default("USD"),
  purpose: paymentPurposeSchema,
  purposeRefId: z.string().optional(),           // e.g. eventId, bookingId
  status: paymentStatusSchema,
  providerRefs: z.record(z.string(), z.string()).optional(), // sessionId, invoiceId, etc.
  accountingRefs: z.record(z.string(), z.string()).optional(), // QBO IDs
  // Set by the Stripe refund webhook (charge.refunded / refund.updated / refund.failed)
  amountRefunded: z.number().nonnegative().optional(), // cents
  refundedAt: z.number().optional(),
  stripeRefundIds: z.array(z.string()).optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type PaymentDoc = z.infer<typeof paymentDocSchema>;

// --- Webhook Idempotency (PR-03) ---

export const webhookEventDocSchema = z.object({
  eventId: z.string(),                           // Provider event ID (Stripe event ID, etc.)
  provider: z.string(),
  processedAt: z.number(),
  result: z.string().optional(),                 // "success" | "skipped" | error message
});

export type WebhookEventDoc = z.infer<typeof webhookEventDocSchema>;

// --- Leads (PR-03) ---

export const leadDocSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  interests: z.array(z.string()).optional(),
  message: z.string().optional(),
  intent: z.string().optional(),                 // e.g. "coworking", "event-space", "membership"
  source: z.string().optional(),                 // e.g. "coming-soon-page", "contact-form"
  version: z.string().optional(),                // Form version identifier
  interestScore: z.number().optional(),          // Computed engagement score
  createdAt: z.number(),
});

export type LeadDoc = z.infer<typeof leadDocSchema>;

// --- Notifications (PR-03) ---

export const notificationTypeSchema = z.enum([
  "rfx_new",
  "rfx_response",
  "referral",
  "event_registration",
  "payment",
  "system",
  "access_pin_issued",
  "access_pin_revoked",
  "membership_refund",
  "membership_refund_failed",
  "membership_cancellation",
  "membership_ended",
]);
export type NotificationType = z.infer<typeof notificationTypeSchema>;

export const notificationDocSchema = z.object({
  id: z.string(),
  uid: z.string(),                               // Recipient
  type: notificationTypeSchema,
  title: z.string(),
  body: z.string(),
  linkTo: z.string().optional(),                 // In-app route
  read: z.boolean().default(false),
  createdAt: z.number(),
});

export type NotificationDoc = z.infer<typeof notificationDocSchema>;

// --- Products / Payment Links (PR-11) ---

export const productVariantSchema = z.object({
  id: z.string(),
  name: z.string(), // e.g. "Paperback", "PDF Download", "Merch Bundle"
  priceCents: z.number().nonnegative(),
  type: z.enum(["physical", "digital", "service"]),
  digitalAssetUrl: z.string().optional(),
  inventory: z.number().optional(),
});
export type ProductVariant = z.infer<typeof productVariantSchema>;

export const productDocSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  amount: z.number().nonnegative(),              // cents
  currency: z.string().default("USD"),
  purpose: paymentPurposeSchema,
  stripePriceId: z.string().optional(),
  quickbooksPaymentLinkUrl: z.string().url().optional(),
  
  // Monetization
  variants: z.array(productVariantSchema).default([]),
  inventory: z.number().optional(),

  active: z.boolean().default(true),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type ProductDoc = z.infer<typeof productDocSchema>;

// --- Payment Audit Log (PR-11) ---

export const paymentAuditActionSchema = z.enum([
  "mark_paid",
  "mark_failed",
  "refund",
  "note",
]);
export type PaymentAuditAction = z.infer<typeof paymentAuditActionSchema>;

export const paymentAuditEntrySchema = z.object({
  id: z.string(),
  paymentId: z.string(),
  action: paymentAuditActionSchema,
  performedBy: z.string(),                       // admin uid
  note: z.string().optional(),
  previousStatus: paymentStatusSchema.optional(),
  newStatus: paymentStatusSchema.optional(),
  createdAt: z.number(),
});

export type PaymentAuditEntry = z.infer<typeof paymentAuditEntrySchema>;

// --- RFx Team Invites (PR-16) ---

export const rfxTeamInviteStatusSchema = z.enum([
  "pending",
  "accepted",
  "declined",
  "revoked",
  "expired",
]);
export type RfxTeamInviteStatus = z.infer<typeof rfxTeamInviteStatusSchema>;

export const rfxTeamInviteDocSchema = z.object({
  id: z.string(),
  schemaVersion: z.number().int().optional(),
  teamId: z.string(),
  rfxId: z.string(),
  inviterUid: z.string(),
  inviteeUid: z.string(),
  inviteeName: z.string().optional(),
  role: z.enum(["sub", "estimator", "compliance", "proposal_writer"]),
  status: rfxTeamInviteStatusSchema,
  note: z.string().optional(),
  createdAt: z.number(),
  expiresAt: z.number(),
  respondedAt: z.number().optional(),
  respondedByUid: z.string().optional(),
  revokedAt: z.number().optional(),
  revokedByUid: z.string().optional(),
  revokeReason: z.string().optional(),
  updatedAt: z.number().optional(),
});

export type RfxTeamInviteDoc = z.infer<typeof rfxTeamInviteDocSchema>;

export const rfxTeamRoleSchema = z.enum(["prime", "sub", "estimator", "compliance", "proposal_writer"]);
export type RfxTeamRole = z.infer<typeof rfxTeamRoleSchema>;

export const rfxTeamMemberSchema = z.object({
  uid: z.string(),
  displayName: z.string().optional(),
  businessName: z.string().optional(),
  role: rfxTeamRoleSchema,
  joinedAt: z.number(),
  scopeDescription: z.string().optional(),
});
export type RfxTeamMember = z.infer<typeof rfxTeamMemberSchema>;

export const rfxTeamDocSchema = z.object({
  id: z.string(),
  schemaVersion: z.number().int().optional(),
  rfxId: z.string(),
  name: z.string(),
  primeUid: z.string(),
  orgId: z.string().optional(),
  members: z.array(rfxTeamMemberSchema),
  memberUids: z.array(z.string()).default([]),
  status: z.enum(["forming", "active", "submitted", "dissolved"]),
  internalNotes: z.string().optional(),
  version: z.number().int().nonnegative().optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type RfxTeamDoc = z.infer<typeof rfxTeamDocSchema>;

export const teamDocumentSchema = z.object({
  id: z.string(),
  teamId: z.string(),
  uploadedBy: z.string(),
  fileName: z.string(),
  storagePath: z.string(),
  downloadUrl: z.string().optional(),
  description: z.string().optional(),
  uploadedAt: z.number(),
});
export type TeamDocument = z.infer<typeof teamDocumentSchema>;

// --- Exchange audit, idempotency, and saved records ---

export const exchangeAuditEventSchema = z.object({
  id: z.string(),
  actorUid: z.string(),
  actorRole: z.string().optional(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  orgId: z.string().optional(),
  previousStatus: z.string().optional(),
  newStatus: z.string().optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  createdAt: z.number(),
});
export type ExchangeAuditEvent = z.infer<typeof exchangeAuditEventSchema>;

export const transactionEligibilityReasonSchema = z.enum([
  "ELIGIBLE",
  "AUTH_REQUIRED",
  "PROFILE_REQUIRED",
  "VERIFICATION_REQUIRED",
  "TERRITORY_UNKNOWN",
  "TERRITORY_UNRELEASED",
  "PLAN_REQUIRED",
  "INSUFFICIENT_CREDITS",
  "ORG_PERMISSION_REQUIRED",
  "STATUS_NOT_ALLOWED",
]);
export type TransactionEligibilityReason = z.infer<typeof transactionEligibilityReasonSchema>;

export const transactionEligibilitySchema = z.object({
  allowed: z.boolean(),
  reasonCode: transactionEligibilityReasonSchema,
  message: z.string(),
});
export type TransactionEligibility = z.infer<typeof transactionEligibilitySchema>;

export const savedExchangeItemDocSchema = z.object({
  id: z.string(),
  uid: z.string(),
  entityType: z.literal("rfx"),
  entityId: z.string(),
  createdAt: z.number(),
});
export type SavedExchangeItemDoc = z.infer<typeof savedExchangeItemDocSchema>;

// --- Credits & Monetization ---

export const creditTransactionTypeSchema = z.enum([
  "purchase",
  "monthly_allocation",
  "usage",
  "refund",
  "admin_adjustment",
  "expired"
]);
export type CreditTransactionType = z.infer<typeof creditTransactionTypeSchema>;

export const creditTransactionDocSchema = z.object({
  id: z.string(),
  userId: z.string(),
  amount: z.number(), // Positive for add, negative for deduct
  type: creditTransactionTypeSchema,
  referenceId: z.string().optional(), // e.g. rfxId, referralId, paymentId
  description: z.string(),
  createdAt: z.number(),
});
export type CreditTransactionDoc = z.infer<typeof creditTransactionDocSchema>;

export const CREDIT_PACKS = [
  { id: "pack_10", credits: 10, priceCents: 2500 },
  { id: "pack_25", credits: 25, priceCents: 5500 },
  { id: "pack_60", credits: 60, priceCents: 12000 },
] as const;

export const CREDIT_COSTS = {
  // RFx
  RFX_PUBLISH: 3,
  RFX_PUSH_INVITES_10: 1, // Per 10 invites
  RFX_PRIORITY_INTRO: 2,
  RFX_BID_BOOK_EXPORT: 4, 
  RFX_PREMIUM_CONTACT: 2,
  RFX_BOOST_BID: 3,
  RFX_PORTFOLIO_SPOTLIGHT: 5,
  
  // Referrals
  REFERRAL_SEND_EXTRA: 2,
  REFERRAL_ACCEPT_EXTRA: 1,
  REFERRAL_UNLOCK_POLICY: 1,
  REFERRAL_PRIORITY_INTRO: 2,
  REFERRAL_VERIFICATION_PACKET: 2,
  REFERRAL_OPEN_DISPUTE: 4,
  REFERRAL_BOOST_PROFILE: 5,
  REFERRAL_FEATURED_SLOT: 10,
  
  // Events & Other
  VERIFIED_BUSINESS_MONTHLY: 5,
} as const;

// --- Platform Fees ---

export const platformFeeDocSchema = z.object({
  id: z.string(),
  transactionId: z.string(), // Link to the main transaction
  relatedEntityId: z.string(), // rfxId, referralId
  payerUid: z.string(),
  payeeUid: z.string().optional(),
  amountCents: z.number().nonnegative(),
  type: z.enum(["application_fee", "service_fee", "success_fee", "escrow_fee"]),
  status: z.enum(["pending", "captured", "refunded"]),
  createdAt: z.number(),
});
export type PlatformFeeDoc = z.infer<typeof platformFeeDocSchema>;

// --- Pricing & Membership Tiers ---

export const membershipTierIdSchema = z.enum(["virtual", "coworking", "coworking_plus"]);
export type MembershipTierId = z.infer<typeof membershipTierIdSchema>;

export type DeskSeatTierId = "basic" | "window" | "equipped";

export interface MembershipTierDef {
  id: MembershipTierId;
  name: string;
  /** Monthly price in cents */
  amountCents: number;
  interval: "month";
  currency: string;
  features: string[];
  /** Live Stripe price ID for the current plan price. */
  stripePriceId: string;
  /** Earlier live Stripe prices that still map to this plan (webhooks, history). */
  legacyStripePriceIds: string[];
  /** Stripe lookup key for the current price. */
  stripeLookupKey: string;
  /** Included desk hours per month */
  includedHoursPerMonth: number;
  /** Seat tiers included hours cover. */
  includedSeatTiers: DeskSeatTierId[];
  /** Discount off the seat's guest hourly rate on overage hours. */
  overageDiscountPercent: number;
  /**
   * Lowest overage rate in cents per hour (Basic seats). Per-seat rates are in
   * SEAT_TIERS (seatCatalog.ts).
   */
  extraHourlyRateCents: number;
  /** Booking window: max days ahead */
  bookingWindowDays: number;
  /** Kept for older records. Membership plans do not include it. */
  includesApGrowth?: boolean;
  
  /** Included credits per month */
  includedCreditsPerMonth: number;
  
  /** Feature limits */
  limits: {
    rfxActivePosts: number;
    rfxInvitePushes: number;
    referralsSentPerMonth: number;
    referralsReceivedPerMonth: number;
    referralPolicyUnlocksPerMonth: number;
    referralActiveOpen: number;
  };
}

/**
 * Hi Coworking memberships (decided 21 Nov 2026; live Stripe prices created
 * 24 Nov 2026). `virtual` stays the internal id for Coworking Connect so stored
 * user plans, webhooks and history keep working. The Stripe lookup key stays
 * hic_sayhi_connect_monthly.
 */
/** A booking window at or above this has no horizon. Plus uses it. */
export const UNLIMITED_BOOKING_WINDOW_DAYS = 10000;

export function bookingAheadLabel(days: number): string {
  return days >= UNLIMITED_BOOKING_WINDOW_DAYS ? "No limit on booking ahead" : `Book up to ${days} days ahead`;
}

export const MEMBERSHIP_TIERS: MembershipTierDef[] = [
  {
    id: "virtual",
    name: "Coworking Connect",
    amountCents: 6900,
    interval: "month",
    currency: "usd",
    stripePriceId: "price_1UfCfpAHu8lEXCs8Xw0ruygi",
    legacyStripePriceIds: ["price_1U9J0xAHu8lEXCs8UHv7AAiz"],
    stripeLookupKey: "hic_sayhi_connect_monthly",
    includedHoursPerMonth: 10,
    includedSeatTiers: ["basic", "window", "equipped"],
    overageDiscountPercent: 10,
    extraHourlyRateCents: 1575,
    bookingWindowDays: 14,
    includesApGrowth: false,
    includedCreditsPerMonth: 3,
    limits: {
      rfxActivePosts: 0,
      rfxInvitePushes: 0, 
      referralsSentPerMonth: 1,
      referralsReceivedPerMonth: 2,
      referralPolicyUnlocksPerMonth: 3,
      referralActiveOpen: 3
    },
    features: [
      "10% off regular rates",
      "Book up to 14 days ahead",
      "10 included hours",
      "Access to SayHi Free Events",
    ],
  },
  {
    id: "coworking",
    name: "Coworking Member",
    amountCents: 15900,
    interval: "month",
    currency: "usd",
    stripePriceId: "price_1UfCfvAHu8lEXCs85BgcHiJy",
    legacyStripePriceIds: ["price_1U9J1CAHu8lEXCs8X1o0O5hG"],
    stripeLookupKey: "hic_coworking_member_monthly",
    includedHoursPerMonth: 20,
    includedSeatTiers: ["basic", "window"],
    overageDiscountPercent: 20,
    extraHourlyRateCents: 1400,
    bookingWindowDays: 30,
    includesApGrowth: false,
    includedCreditsPerMonth: 10,
    limits: {
      rfxActivePosts: 2,
      rfxInvitePushes: 25,
      referralsSentPerMonth: 5,
      referralsReceivedPerMonth: 5,
      referralPolicyUnlocksPerMonth: 15,
      referralActiveOpen: 15
    },
    features: [
      "20% off regular rates",
      "Book up to 30 days ahead",
      "20 included hours",
      "Access to SayHi Free Events",
      "Access to SayHi Business Content",
      "10% off meeting space",
    ],
  },
  {
    id: "coworking_plus",
    name: "Coworking Plus",
    amountCents: 28900,
    interval: "month",
    currency: "usd",
    stripePriceId: "price_1UfCfxAHu8lEXCs8ueNs9jAk",
    legacyStripePriceIds: ["price_1U9J1KAHu8lEXCs8xZETzk7F"],
    stripeLookupKey: "hic_coworking_plus_monthly",
    includedHoursPerMonth: 30,
    includedSeatTiers: ["basic", "window", "equipped"],
    overageDiscountPercent: 30,
    extraHourlyRateCents: 1225,
    bookingWindowDays: UNLIMITED_BOOKING_WINDOW_DAYS,
    includesApGrowth: false,
    includedCreditsPerMonth: 25,
    limits: {
      rfxActivePosts: 5,
      rfxInvitePushes: 100,
      referralsSentPerMonth: 15,
      referralsReceivedPerMonth: 15,
      referralPolicyUnlocksPerMonth: 50,
      referralActiveOpen: 50
    },
    features: [
      "30% off regular rates",
      "No limit on booking ahead",
      "30 included hours",
      "Access to SayHi Free Events",
      "Access to SayHi Business Content",
      "Exclusive Event Access",
      "15% off meeting space",
    ],
  },
];

/** Current or legacy live Stripe price → plan. */
export function getMembershipTierByPriceId(priceId: string): MembershipTierDef | undefined {
  if (!priceId) return undefined;
  return MEMBERSHIP_TIERS.find(
    (tier) => tier.stripePriceId === priceId || tier.legacyStripePriceIds.includes(priceId),
  );
}

// --- Resource Catalog (Canonical) ---
// All bookable resources in the space. The backend mirrors this config.
// Keep in sync with: apps/functions/src/bookingFlexShared.ts → RESOURCE_CONFIG
// Seat guest rates follow SEAT_TIERS in seatCatalog.ts (D1–D2 Basic,
// D3–D4 Window, D5–D6 Equipped). The conference room is a flat weekday slot;
// its hourly figure is the $249 slot spread over 4 hours. The private office
// is a room: $49/hr, capacity 1. Booking it leaves D1 unsold and blocks the
// conference room, which uses the same six-person occupancy.

export const RESOURCE_CATALOG: Record<string, Resource> = {
  "seat-1": { id: "seat-1", name: "Seat 1", type: "SEAT", exclusiveGroupId: "main_space", capacity: 1, guestRateHourly: 17.5, blocksResourceIds: ["private-office"] },
  "seat-2": { id: "seat-2", name: "Seat 2", type: "SEAT", exclusiveGroupId: "main_space", capacity: 1, guestRateHourly: 17.5 },
  "seat-3": { id: "seat-3", name: "Seat 3", type: "SEAT", exclusiveGroupId: "main_space", capacity: 1, guestRateHourly: 19 },
  "seat-4": { id: "seat-4", name: "Seat 4", type: "SEAT", exclusiveGroupId: "main_space", capacity: 1, guestRateHourly: 19 },
  "seat-5": { id: "seat-5", name: "Seat 5", type: "SEAT", exclusiveGroupId: "main_space", capacity: 1, guestRateHourly: 22 },
  "seat-6": { id: "seat-6", name: "Seat 6", type: "SEAT", exclusiveGroupId: "main_space", capacity: 1, guestRateHourly: 22 },
  "private-office": { id: "private-office", name: "Private Office", type: "ROOM", exclusiveGroupId: "private_office", capacity: 1, guestRateHourly: 49, blocksResourceIds: ["seat-1", "mode-conference"] },
  "mode-conference": { id: "mode-conference", name: "Conference Room", type: "MODE", exclusiveGroupId: "main_space", capacity: 6, guestRateHourly: 62.25, blocksResourceIds: ["private-office"] },
};

export function getResourceById(id: string): Resource | undefined {
  return RESOURCE_CATALOG[id];
}

export function getResourcesByType(type: ResourceType): Resource[] {
  return Object.values(RESOURCE_CATALOG).filter((r) => r.type === type);
}

// --- Guest (Public / Walk-In) Rates ---

export const GUEST_PRICING = {
  /** Lowest guest hourly rate (Basic D1–D2), in cents. Per-tier rates: SEAT_TIERS. */
  hourlyRateCents: 1750,
  /** Half-day block length (and cap threshold), in hours. */
  halfDayHours: 4,
  /** Full-day block length, in hours. */
  fullDayHours: 9,
  /** Booking window: max days ahead */
  bookingWindowDays: 14,
} as const;

/** @deprecated Use GUEST_PRICING instead */
export const NON_MEMBER_PRICING = GUEST_PRICING;

/** Desk quick-select presets (facility-local 24h times). */
export const DESK_DURATION_PRESETS = [
  { id: "morning", label: "Morning", detail: "8–12", start: "08:00", end: "12:00", hours: 4 },
  { id: "afternoon", label: "Afternoon", detail: "1–5", start: "13:00", end: "17:00", hours: 4 },
  { id: "full_day", label: "Full day", detail: "8–5", start: "08:00", end: "17:00", hours: 9 },
] as const;

// --- Conference Room ---

export const CONFERENCE_ROOM_SLOTS = [
  { id: "morning", label: "Morning", timeLabel: "8:00 AM–12:00 PM", start: "08:00", end: "12:00" },
  { id: "afternoon", label: "Afternoon", timeLabel: "1:00 PM–5:00 PM", start: "13:00", end: "17:00" },
] as const;
export type ConferenceRoomSlotId = (typeof CONFERENCE_ROOM_SLOTS)[number]["id"];

export const CONFERENCE_ROOM_CONFIG = {
  /** Marketed as 6 seats (permit cap). */
  maxCapacity: 6,
  /** Weekday 4-hour slot (Morning 8–12 or Afternoon 1–5), flat, in cents. */
  slotPriceCents: 24900,
  slotHours: 4,
  /** Evening / weekend 4-hour slot by appointment. */
  afterHoursSlotPriceCents: 29900,
} as const;

/** Same value as CONFERENCE_ROOM_CONFIG.maxCapacity, mirrored in apps/functions. */
export const CONFERENCE_ROOM_MAX_CAPACITY = CONFERENCE_ROOM_CONFIG.maxCapacity;

function pricedMeetingLabels(cents: number): string {
  return [
    meetingPriceLabel(cents),
    `Member ${meetingPriceLabel(applyMeetingSpaceDiscount(cents, "coworking"))}`,
    `Plus ${meetingPriceLabel(applyMeetingSpaceDiscount(cents, "coworking_plus"))}`,
  ].join(". ") + ".";
}

/** Customer-facing Conference Room prices for the booking picker and Spaces. */
export function conferenceMeetingPriceNote(): string {
  return `Weekday 4-hour block ${pricedMeetingLabels(CONFERENCE_ROOM_CONFIG.slotPriceCents)} Evenings and weekends ${pricedMeetingLabels(CONFERENCE_ROOM_CONFIG.afterHoursSlotPriceCents)}`;
}

/** Customer-facing Private Meeting Office prices. Discount is already in the member and Plus figures. */
export function privateOfficeMeetingPriceNote(): string {
  const hour = PRIVATE_OFFICE_RATES.guestHourlyCents;
  const two = hour * 2;
  const half = PRIVATE_OFFICE_RATES.guestHalfDayCents;
  const day = PRIVATE_OFFICE_RATES.guestDayCents;
  const row = (planId: string) => [hour, two, half, day]
    .map((cents) => meetingPriceLabel(applyMeetingSpaceDiscount(cents, planId)))
    .join(" / ");
  return [
    `${meetingPriceLabel(hour)} for 1 hour.`,
    `${meetingPriceLabel(two)} for 2 hours.`,
    `${meetingPriceLabel(half)} for 3–4 hours.`,
    `${meetingPriceLabel(day)} for 5–9 hours.`,
    `Member ${row("coworking")}.`,
    `Plus ${row("coworking_plus")}.`,
  ].join(" ");
}

// --- Space Inventory ---

export const SPACE_INVENTORY = {
  totalSeats: 6,
} as const;

// --- Bookstore (Virtual Bookstore) ---

export const bookAvailabilityModeSchema = z.enum(["browse_only", "digital", "physical"]);
export type BookAvailabilityMode = z.infer<typeof bookAvailabilityModeSchema>;

export const bookSalesChannelSchema = z.enum(["owned", "affiliate"]);
export type BookSalesChannel = z.infer<typeof bookSalesChannelSchema>;

export const bookDocSchema = z.object({
  id: z.string(),
  title: z.string(),
  author: z.string(),
  description: z.string().optional(),
  coverImageUrl: z.string().optional(),

  // Commerce / fulfillment
  availabilityMode: bookAvailabilityModeSchema,
  salesChannel: bookSalesChannelSchema,

  // Pricing (owned only, in cents)
  priceCents: z.number().nonnegative().optional(),
  stripePriceId: z.string().optional(),

  // Variants (Monetization)
  variants: z.array(productVariantSchema).default([]),
  bundleIds: z.array(z.string()).default([]), // Linked bundles

  // Affiliate (affiliate only)
  affiliateUrl: z.string().optional(),
  affiliateNetwork: z.string().optional(),       // e.g. "amazon", "bookshop"

  // Digital fulfillment (owned + digital only)
  digitalAssetUrl: z.string().optional(),        // Firebase Storage path or URL

  // Access policies (all default to false)
  requireLoginToView: z.boolean().default(false),
  requireLoginToPurchase: z.boolean().default(false),
  requireLoginToAccessContent: z.boolean().default(false),

  // Series
  seriesTitle: z.string().optional(),            // e.g. "Procurement Mastery Series"
  seriesOrder: z.number().optional(),            // position in series (1, 2, 3…)

  // Categorization
  tags: z.array(z.string()).default([]),
  featuredRank: z.number().optional(),           // lower = more featured

  // In-person ordering (no online payment). Visitors can ask at the named desk.
  inPersonOrder: z.enum(["front_desk"]).optional(),

  // Status
  published: z.boolean().default(false),

  createdBy: z.string(),                         // admin uid
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});

export type BookDoc = z.infer<typeof bookDocSchema>;

export const bookPurchaseDocSchema = z.object({
  id: z.string(),
  bookId: z.string(),
  userId: z.string().optional(),                 // optional for guest purchases
  email: z.string().email().optional(),
  stripeSessionId: z.string().optional(),
  accessGrantedAt: z.number().optional(),
  createdAt: z.number(),
});

export type BookPurchaseDoc = z.infer<typeof bookPurchaseDocSchema>;

export const bookAffiliateClickDocSchema = z.object({
  id: z.string(),
  bookId: z.string(),
  userId: z.string().optional(),
  destination: z.string(),                       // affiliate URL domain
  createdAt: z.number(),
});

export type BookAffiliateClickDoc = z.infer<typeof bookAffiliateClickDocSchema>;

// --- Smart Access Integration (Seam / Yale) ---

// Door access settings: siteSettings/doorAccess (staff edit in Admin > Access).
export const DOOR_ACCESS_SETTINGS_ID = "doorAccess";
export const DEFAULT_DOOR_BUFFER_MINUTES = 15;
export const MAX_DOOR_BUFFER_MINUTES = 60;

export const doorStatusSchema = z.enum(["online", "offline", "unknown"]);
export type DoorStatus = z.infer<typeof doorStatusSchema>;

export const doorDocSchema = z.object({
  id: z.string(),
  locationId: z.string(),
  name: z.string(),                                   // e.g. "Front Door"
  seamDeviceId: z.string(),                           // Seam device ID
  /** Which resource IDs this door gates (front door = all seats; conference = its own door later) */
  resourceIds: z.array(z.string()).default([]),
  status: doorStatusSchema.default("unknown"),
  batteryLevel: z.number().min(0).max(1).optional(),  // 0–1 float
  lastSeenAt: z.number().optional(),
  notes: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type DoorDoc = z.infer<typeof doorDocSchema>;

export const accessGrantStatusSchema = z.enum(["pending", "active", "expired", "revoked"]);
export type AccessGrantStatus = z.infer<typeof accessGrantStatusSchema>;

export const accessRevokeReasonSchema = z.enum(["cancellation", "no_show", "admin", "expired", "refund"]);
export type AccessRevokeReason = z.infer<typeof accessRevokeReasonSchema>;

export const accessGrantDocSchema = z.object({
  id: z.string(),
  bookingId: z.string(),
  doorId: z.string(),
  userId: z.string(),
  startsAt: z.number(),                               // booking.start − gracePeriodMinutes
  endsAt: z.number(),                                 // booking.end + gracePeriodMinutes
  gracePeriodMinutes: z.number().int().nonnegative().default(15), // buffer before start and after end (siteSettings/doorAccess)
  status: accessGrantStatusSchema.default("pending"),
  revokedAt: z.number().optional(),
  revokedBy: z.string().optional(),                   // uid of revoker (admin or system)
  revokeReason: accessRevokeReasonSchema.optional(),
  /** Set by flows without the lock key (e.g. a refund); access_onRevokeRequested removes the code. */
  revokeRequestedAt: z.number().nullable().optional(),
  revokeRequestReason: accessRevokeReasonSchema.optional(),
  firstUsedAt: z.number().optional(),                 // first door unlock with this grant's code (Seam webhook)
  lastUsedAt: z.number().optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type AccessGrantDoc = z.infer<typeof accessGrantDocSchema>;

export const accessCodeStatusSchema = z.enum(["programming", "active", "failed", "expired", "revoked"]);
export type AccessCodeStatus = z.infer<typeof accessCodeStatusSchema>;

export const accessCodeDocSchema = z.object({
  id: z.string(),
  grantId: z.string(),
  doorId: z.string(),
  provider: z.literal("seam"),
  seamCodeId: z.string().optional(),                  // Seam access_code.id (set after Seam responds)
  /** SHA-256 hash of the full PIN — never store plain text */
  codeHash: z.string().optional(),
  /** Last 2 digits of PIN for support/verification only */
  codeLast2: z.string().optional(),
  status: accessCodeStatusSchema.default("programming"),
  deliveredAt: z.number().optional(),                 // Timestamp of notification send
  failureReason: z.string().optional(),
  firstUsedAt: z.number().optional(),                 // first door unlock with this code (Seam webhook)
  lastUsedAt: z.number().optional(),
  createdAt: z.number(),
  updatedAt: z.number().optional(),
});
export type AccessCodeDoc = z.infer<typeof accessCodeDocSchema>;

export const accessEventTypeSchema = z.enum([
  "code_issued",
  "code_programming",
  "code_active",
  "code_failed",
  "code_used",
  "code_expired",
  "code_revoked",
  "door_unlocked",
  "door_unlock_requested",
  "grant_created",
  "grant_revoked",
  "admin_override",
  "no_show_revoke",
  "device_online",
  "device_offline",
  "code_retry",
  "code_reminder",
  "code_delayed",
  "code_remove_failed",
  "code_external_change",
  "low_battery",
  "battery_changed",
  "staff_alert",
]);
export type AccessEventType = z.infer<typeof accessEventTypeSchema>;

export const accessEventDocSchema = z.object({
  id: z.string(),
  bookingId: z.string().optional(),
  grantId: z.string().optional(),
  doorId: z.string(),
  userId: z.string().optional(),
  eventType: accessEventTypeSchema,
  provider: z.literal("seam"),
  providerPayload: z.record(z.string(), z.any()).optional(),  // Allow-listed Seam IDs/type/time only; never the PIN or raw payload
  performedBy: z.string().optional(),                         // uid for admin actions
  notes: z.string().optional(),
  /** staff_alert only: what happened, and whether staff have dealt with it. */
  alertKind: z.enum(["code_failed", "code_delayed", "code_remove_failed", "code_changed_outside", "lock_offline", "low_battery"]).optional(),
  alertStatus: z.enum(["open", "resolved"]).optional(),
  batteryLevel: z.number().min(0).max(1).optional(),
  resolvedAt: z.number().optional(),
  resolvedBy: z.string().optional(),
  createdAt: z.number(),
});
export type AccessEventDoc = z.infer<typeof accessEventDocSchema>;

export * from "./seatCatalog";
export * from "./resourceOffering";

export * from "./deskPricing";
export * from "./seatMapDesign";
