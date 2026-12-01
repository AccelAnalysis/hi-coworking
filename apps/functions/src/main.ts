import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as legacy from "./index";
// Imported after ./index so admin.initializeApp() has already run, as before.
// Kept out of ./index so firebase/core-functions never declares the Twilio,
// LinkedIn or X secrets.
import * as eventMarketing from "./eventMarketing";

export const allocateMonthlyCredits = legacy.allocateMonthlyCredits;
export const rfx_refreshSuggestions_scheduled = legacy.rfx_refreshSuggestions_scheduled;
export const team_expire_invites = legacy.team_expire_invites;
export const businessReferral_expireSent = legacy.businessReferral_expireSent;
export const rfx_cleanupResponseUploadGrants = legacy.rfx_cleanupResponseUploadGrants;
export const access_expireGrants = legacy.access_expireGrants;
export const access_noShowRevoke = legacy.access_noShowRevoke;
export const onReferralWritten = legacy.onReferralWritten;
export const access_getMyGrants = legacy.access_getMyGrants;
export const access_adminRevoke = legacy.access_adminRevoke;
export const access_adminUnlock = legacy.access_adminUnlock;
export const access_adminResendPin = legacy.access_adminResendPin;
export const access_adminGetDoorStatus = legacy.access_adminGetDoorStatus;
export const access_seamWebhook = legacy.access_seamWebhook;
export const rfx_publish = legacy.rfx_publish;
export const rfx_update = legacy.rfx_update;
export const rfx_moderate = legacy.rfx_moderate;
export const rfx_cancel = legacy.rfx_cancel;
export const rfx_submitResponse = legacy.rfx_submitResponse;
export const rfx_evaluateResponse = legacy.rfx_evaluateResponse;
export const rfx_prepareResponseUploads = legacy.rfx_prepareResponseUploads;
export const rfx_prepareResponseDownload = legacy.rfx_prepareResponseDownload;
export const rfx_backfillGeo = legacy.rfx_backfillGeo;
export const rfx_refreshSuggestions = legacy.rfx_refreshSuggestions;
export const rfx_listManaged = legacy.rfx_listManaged;
export const exchange_privateStorage = legacy.exchange_privateStorage;
export const exchange_normalizeSensitiveStorageMetadata = legacy.exchange_normalizeSensitiveStorageMetadata;
export const referral_create = legacy.referral_create;
export const referral_contact = legacy.referral_contact;
export const referral_convert = legacy.referral_convert;
export const referral_markPaid = legacy.referral_markPaid;
export const referral_accept = legacy.referral_accept;
export const referral_decline = legacy.referral_decline;
export const referral_createPayoutCheckout = legacy.referral_createPayoutCheckout;
export const platformInvite_listReceived = legacy.platformInvite_listReceived;
export const legacyBusinessReferral_listReceived = legacy.legacyBusinessReferral_listReceived;
export const businessReferral_create = legacy.businessReferral_create;
export const businessReferral_send = legacy.businessReferral_send;
export const businessReferral_respond = legacy.businessReferral_respond;
export const businessReferral_progress = legacy.businessReferral_progress;
export const businessReferral_updateConsent = legacy.businessReferral_updateConsent;
export const businessReferral_confirmConsent = legacy.businessReferral_confirmConsent;
export const businessReferral_withdrawConsent = legacy.businessReferral_withdrawConsent;
export const businessReferral_prepareEvidenceAccess = legacy.businessReferral_prepareEvidenceAccess;
export const businessReferral_createDispute = legacy.businessReferral_createDispute;
export const businessReferral_resolveDispute = legacy.businessReferral_resolveDispute;

function retiredEventEndpoint(message: string) {
  return onCall(async () => {
    throw new HttpsError("failed-precondition", message);
  });
}

export const events_createTicketCheckout = retiredEventEndpoint(
  "The legacy ticket checkout has been retired. Refresh the Events page and use the current registration flow.",
);
export const events_registerFree = retiredEventEndpoint(
  "The legacy free-registration endpoint has been retired. Refresh the Events page and register again.",
);
export const events_cancelRegistration = retiredEventEndpoint(
  "The legacy cancellation endpoint has been retired. Open your registration and use Manage registration.",
);
export const events_joinWaitlist = retiredEventEndpoint(
  "The legacy waitlist endpoint has been retired. Refresh the Events page and join through the current event flow.",
);

export const events_createSponsorshipCheckout = legacy.events_createSponsorshipCheckout;
export const events_upsertSeries = legacy.events_upsertSeries;
export const events_extendHorizon = legacy.events_extendHorizon;
export const events_setSeriesOccurrenceOverride = legacy.events_setSeriesOccurrenceOverride;
export const events_enqueueCampaignJobs = eventMarketing.events_enqueueCampaignJobs;
export const events_processCampaignJobs = eventMarketing.events_processCampaignJobs;
export const events_generateShareKits = eventMarketing.events_generateShareKits;
export const events_processSocialPosts = eventMarketing.events_processSocialPosts;
export const events_onMediaUploaded = legacy.events_onMediaUploaded;

export const territory_create = legacy.territory_create;
export const territory_update = legacy.territory_update;
export const territory_list_released = legacy.territory_list_released;
export const territory_release_scheduled = legacy.territory_release_scheduled;
export const enrichment_search = legacy.enrichment_search;
export const enrichment_link = legacy.enrichment_link;
export const verification_submit = legacy.verification_submit;
export const verification_review = legacy.verification_review;
export const verification_flag = legacy.verification_flag;
export const profile_update = legacy.profile_update;
export const team_listMine = legacy.team_listMine;
export const team_create = legacy.team_create;
export const team_invite = legacy.team_invite;
export const team_respond_invite = legacy.team_respond_invite;
export const team_revoke_invite = legacy.team_revoke_invite;
export const team_manage_member = legacy.team_manage_member;
export const health = legacy.health;
export const authProvisionOnCreate = legacy.authProvisionOnCreate;
export const setUserRole = legacy.setUserRole;
export const leads_submitLead = legacy.leads_submitLead;
export const leads_onNewLead = legacy.leads_onNewLead;
export const leads_submitContact = legacy.leads_submitContact;
export const visitFeedback_getInvitation = legacy.visitFeedback_getInvitation;
export const visitFeedback_submit = legacy.visitFeedback_submit;
export { expo_submitNasaLead } from "./expo/submitNasaLead";
export { leadsAdmin_listIntake, leadsAdmin_setIntakeNotes } from "./leadAdmin";
export { intake_onNewLead } from "./leadAlertTriggers";
export const stripe_createCheckoutSession = legacy.stripe_createCheckoutSession;
export const stripe_webhook = legacy.stripe_webhook;
export const members_createBillingPortalSession = legacy.members_createBillingPortalSession;
export const qb_createCheckout = legacy.qb_createCheckout;
export { admin_markPaymentStatus } from "./adminPaymentLegacyGuard";
export const intuit_getAuthUrl = legacy.intuit_getAuthUrl;
export const intuit_oauthCallback = legacy.intuit_oauthCallback;
export const intuit_checkConnection = legacy.intuit_checkConnection;
export const payments_createQuickBooksInvoice = legacy.payments_createQuickBooksInvoice;
export const payments_pollQBInvoices = legacy.payments_pollQBInvoices;
export const qb_chargeCard = legacy.qb_chargeCard;
export const qb_refundCharge = legacy.qb_refundCharge;
export const qb_paymentsWebhook = legacy.qb_paymentsWebhook;
export const admin_syncPaymentToQBO = legacy.admin_syncPaymentToQBO;
export const admin_backfillQBO = legacy.admin_backfillQBO;
export const referral_onStatusChange = legacy.referral_onStatusChange;
export const org_create = legacy.org_create;
export const org_purchaseSeats = legacy.org_purchaseSeats;
export const notify_rfxCreated = legacy.notify_rfxCreated;
export const notify_rfxResponse = legacy.notify_rfxResponse;
export const notify_referralUpdate = legacy.notify_referralUpdate;
export const notify_eventRegistration = legacy.notify_eventRegistration;
export const notify_paymentCreated = legacy.notify_paymentCreated;

export { createBookingQuote, createBooking } from "./retiredBookingEndpoints";

export {
  booking_getAvailability,
  booking_createQuote,
  booking_beginCheckout,
  booking_finalizeCheckout,
  booking_getCancellationPreview,
  booking_cancel,
  booking_reschedule,
  admin_bookingForMemberGetAvailability,
  admin_bookingForMemberQuote,
  admin_bookingForMemberBeginCheckout,
} from "./bookingScheduledAuthority";
export { booking_onDeskChangeBookingUpdated } from "./bookingJourney";
export {
  booking_seatMapAvailability,
  booking_seatMapQuote,
  booking_seatMapBeginCheckout,
} from "./bookingSeatMap";
export {
  booking_listAfterHoursConferenceSlots,
  booking_requestAfterHoursConference,
  admin_listConferenceSlotRequests,
  admin_reviewConferenceSlotRequest,
} from "./conferenceSlotRequests";
export {
  booking_previewUpgrade,
  booking_beginUpgrade,
  booking_finalizeUpgrade,
  booking_onUpgradePaymentUpdated,
} from "./bookingUpgrade";
// OFF unless BOOKING_HOLD_CLEANUP_MODE is set; deploying needs Jonathan's OK.
export { booking_cleanupAbandonedHolds } from "./bookingHoldCleanupSweep";
export {
  booking_getDaySchedule,
  booking_adminGetOperatingCalendar,
  booking_adminSetWeeklyHours,
  booking_adminAddException,
  booking_adminDeleteException,
} from "./bookingOperatingCalendar";
export {
  admin_membershipGetState,
  admin_membershipChangePlan,
  admin_membershipCancel,
  admin_membershipReactivate,
  admin_membershipGrantComp,
  admin_membershipEndComp,
} from "./adminMembershipAuthority";
export { admin_accountCreditAdjust } from "./adminMemberOperationsAuthority";
export {
  admin_bookingCancelPreview,
  admin_bookingCancel,
  admin_bookingReschedule,
} from "./adminBookingManagement";
export {
  admin_bookingForMemberFinalize,
  admin_onMemberBookingPaymentUpdated,
} from "./adminMemberBookingAuthority";
export * from "./eventV2";
export * from "./eventRefunds";
export * from "./eventsV2/registration";
export * from "./eventsV2/management";
export * from "./eventsV2/notifications";

export {
  bookstore_getPublicStock,
  bookstore_createCheckoutSession,
  bookstore_onPaymentUpdated,
  bookstore_releaseExpiredReservations,
  bookstore_getOrder,
  bookstore_getMyOrders,
  bookstore_listOrders,
  bookstore_listInventory,
  bookstore_adjustInventory,
  bookstore_setPickupStatus,
  bookstore_getDownloadLink,
} from "./bookstoreCommerce";
export { bookstore_cancelOrder } from "./bookstoreCancel";
export { bookstore_refundOrder } from "./bookstoreRefund";

export {
  nurture_process,
  nurture_scanLifecycle,
  nurture_onLeadCreated,
  nurture_onBookingCreated,
  nurture_onMemberUpdated,
  nurture_adminOverview,
  nurture_adminSetCampaignStatus,
  nurture_unsubscribe,
  nurture_updateMyPreferences,
} from "./nurture";

// Campaign email one-click unsubscribe (also in firebase/campaign-functions).
export { marketing_unsubscribe } from "./marketingUnsubscribe";

export {
  space_getPublishedCatalog,
  space_adminGetCatalog,
  space_adminUpsertSetup,
  space_adminUpsertAddOn,
  space_adminSetSetupPublished,
} from "./spaceCatalog";

// Front-desk iPad kiosk (deploys from firebase/front-desk-kiosk-functions,
// codebase "front-desk-kiosk"; exported here so the emulator serves it).
export {
  kiosk_session,
  kiosk_lookupMember,
  kiosk_checkIn,
  kiosk_checkOut,
  kiosk_onBookingWritten,
  kioskFrontDeskTask,
  admin_kioskOverview,
  admin_kioskCloseVisit,
  admin_kioskResolveAlert,
  admin_kioskSetSettings,
  admin_kioskDeviceSet,
  members_kioskSummary,
  admin_followUpSetStatus,
} from "./frontDeskKiosk";
export { members_saveAccountDetails, va_submitForm1583 } from "./sayhi/functions";
export { staff_setIdCheck } from "./memberIdCheck";
