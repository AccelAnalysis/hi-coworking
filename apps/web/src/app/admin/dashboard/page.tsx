"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Clock3,
  ConciergeBell,
  CreditCard,
  DoorOpen,
  Armchair,
  Hammer,
  LayoutDashboard,
  Loader2,
  Mail,
  MessageSquareText,
  Megaphone,
  Package,
  RefreshCw,
  Share2,
  Rocket,
  Sparkles,
  ToggleLeft,
  UserCog,
  Users,
  WalletCards,
  ClipboardList,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/lib/authContext";
import { db, functions } from "@/lib/firebase";
import { getPublicSiteSettings, setPublicSiteSettings, type PublicSiteSettingsDoc } from "@/lib/firestore";
import {
  nextMondayEightAmEt,
  publicSiteModeView,
  zonedDateTimeToUtcMs,
} from "@/lib/publicLaunch";
import { ADMIN_CAPABILITIES, type AdminCapability } from "@/lib/adminCapabilities";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { adminKioskOverview } from "@/lib/frontDeskKiosk";

type Row = Record<string, unknown> & { id: string };
type NurtureOverview = { summary: { active: number; completed: number; failed: number; suppressed: number } };

const getNurtureOverview = httpsCallable<Record<string, never>, NurtureOverview>(functions, "nurture_adminOverview");

type Module = { href: string; label: string; description: string; icon: typeof Users; capability?: AdminCapability };

const MODULES: readonly Module[] = [
  { href: "/admin/members", label: "Members", description: "Profiles, plans, status, notes, credit, and booking actions", icon: Users },
  { href: "/admin/members/actions", label: "Booking operations", description: "Book, cancel, reschedule, and resolve member exceptions", icon: WalletCards },
  { href: "/admin/spaces", label: "Hours & closures", description: "Operating schedule, booking rules, and date exceptions", icon: Clock3 },
  { href: "/admin/spaces/catalog", label: "Published setups", description: "Customer arrangements, capacities, and upsell add-ons", icon: Sparkles },
  { href: "/admin/spaces/offerings", label: "Offered spaces", description: "Turn desks, the private office, and the conference room on or off", icon: ToggleLeft },
  { href: "/admin/seat-map", label: "Seat map", description: "Seat-map layouts, seat tiers, amenities, add-ons, and high-demand days", icon: Armchair },
  { href: "/admin/builder", label: "Visual designer", description: "Locations, floors, layouts, and publishing", icon: Hammer },
  { href: "/admin/front-desk", label: "Front desk", description: "Kiosk check-ins, open visits, review, and staff-only hours alerts", icon: ConciergeBell, capability: "frontDesk" },
  { href: "/admin/follow-ups", label: "Follow-ups", description: "No check-out, no check-in, and virtual address paperwork for Member & Event Operations", icon: ClipboardList, capability: "followUps" },
  { href: "/admin/access", label: "Door access", description: "Grant status, code delivery, unlock, resend, and revoke", icon: DoorOpen, capability: "doorAccess" },
  { href: "/admin/nurture", label: "Nurture", description: "Acquisition, customer development, renewal, and retention", icon: Mail },
  { href: "/admin/events", label: "Events", description: "Registrations, holds, waitlist, and lifecycle", icon: CalendarDays },
  { href: "/admin/events/campaigns", label: "Event campaigns", description: "Draft announcement and reminder campaigns for events", icon: Megaphone, capability: "eventCampaigns" },
  { href: "/admin/events/social", label: "Event share kits", description: "Social posts and share kits for events", icon: Share2 },
  { href: "/admin/bookstore", label: "Bookstore", description: "Catalog, inventory, orders, fulfillment, and refunds", icon: BookOpen },
  { href: "/admin/payments", label: "Payments", description: "Unified ledger, provider status, and reconciliation", icon: CreditCard },
  { href: "/admin/leads", label: "Leads", description: "New inquiries, follow-up context, and conversion", icon: UserCog },
  { href: "/admin/visit-feedback", label: "Visit feedback", description: "Post-attendance survey answers, NPS, and follow-up consent", icon: MessageSquareText },
  { href: "/admin/conference-requests", label: "Conference requests", description: "Evening and weekend 4-hour slots awaiting approval", icon: CalendarDays },
  { href: "/admin/products", label: "Pricing & memberships", description: "Canonical plans, prices, and purchase paths", icon: Package },
  { href: "/admin/roles", label: "Roles & permissions", description: "Staff authority and protected operations", icon: UserCog },
];

function createdAt(row: Row) {
  const value = row.createdAt;
  if (typeof value === "number") return value;
  if (value && typeof value === "object" && "toMillis" in value && typeof (value as { toMillis?: unknown }).toMillis === "function") {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function status(row: Row) {
  return String(row.status || row.membershipStatus || "").toLowerCase();
}

function amount(row: Row) {
  const value = Number(row.amount || row.amountCents || 0);
  return Number.isFinite(value) ? value : 0;
}

function money(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
}

async function rows(name: string) {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

export default function AdminDashboardPage() {
  return <RequireAuth requiredRole="admin"><AdminDashboardContent /></RequireAuth>;
}

function AdminDashboardContent() {
  const { user } = useAuth();
  const [data, setData] = useState<{ users: Row[]; bookings: Row[]; payments: Row[]; events: Row[]; leads: Row[]; accessCodes: Row[]; nurtureFailed: number; nurtureUnavailable: boolean; frontDeskReview: number; frontDeskAlerts: number; frontDeskUnavailable: boolean } | null>(null);
  const [siteSettings, setSiteSettings] = useState<PublicSiteSettingsDoc>({ id: "public", comingSoonEnabled: false, updatedAt: 0 });
  const [loading, setLoading] = useState(true);
  const [savingComingSoon, setSavingComingSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSiteMode, setConfirmSiteMode] = useState(false);
  const [launchDate, setLaunchDate] = useState("");
  const [launchTime, setLaunchTime] = useState("08:00");
  const [launchAtError, setLaunchAtError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [users, bookings, payments, events, leads, accessCodes, settings, nurture, frontDesk] = await Promise.all([
        rows("users"), rows("bookings"), rows("payments"), rows("events"), rows("leads"), rows("accessCodes"),
        getPublicSiteSettings(),
        getNurtureOverview({}).then((result) => result.data).catch(() => null),
        // Front-desk functions deploy separately from Hosting; a missing callable just hides its counts.
        adminKioskOverview({}).then((result) => result.data).catch(() => null),
      ]);
      setData({ users, bookings, payments, events, leads, accessCodes, nurtureFailed: nurture?.summary.failed || 0, nurtureUnavailable: nurture === null, frontDeskReview: frontDesk?.needsReview.length || 0, frontDeskAlerts: frontDesk?.alerts.length || 0, frontDeskUnavailable: frontDesk === null });
      setSiteSettings(settings);
    } catch (caught) {
      console.error(caught);
      setError("The operational dashboard could not load all current records. Refresh or check your Admin access.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const view = useMemo(() => {
    if (!data) return null;
    const now = Date.now();
    const periodStart = now - 30 * 24 * 60 * 60 * 1000;
    const confirmed = data.bookings.filter((row) => createdAt(row) >= periodStart && status(row) === "confirmed");
    const paid = data.payments.filter((row) => createdAt(row) >= periodStart && status(row) === "paid");
    const newLeads = data.leads.filter((row) => createdAt(row) >= periodStart);
    const failedPayments = data.payments.filter((row) => status(row) === "failed");
    const pendingPayments = data.payments.filter((row) => status(row) === "pending" && createdAt(row) > 0 && createdAt(row) < now - 30 * 60 * 1000);
    const activeMembers = data.users.filter((row) => String(row.membershipStatus || "") === "active").length;
    const trialMembers = data.users.filter((row) => String(row.membershipStatus || "") === "trial").length;
    const pastDue = data.users.filter((row) => String(row.membershipStatus || "") === "pastDue");
    const accessFailures = data.accessCodes.filter((row) => ["failed", "error"].includes(status(row)));
    const upcoming = data.bookings.filter((row) => status(row) === "confirmed" && Number(row.start || 0) >= now).sort((a, b) => Number(a.start || 0) - Number(b.start || 0)).slice(0, 5);
    return {
      metrics: [
        ["Confirmed bookings", confirmed.length.toLocaleString()],
        ["Paid revenue", money(paid.reduce((sum, row) => sum + amount(row), 0))],
        ["New leads", newLeads.length.toLocaleString()],
        ["Current members", (activeMembers + trialMembers).toLocaleString(), `Right now · ${activeMembers.toLocaleString()} active, ${trialMembers.toLocaleString()} on trial`],
      ] as Array<[string, string, string?]>,
      actions: [
        failedPayments.length ? { label: "Failed payments", count: failedPayments.length, href: "/admin/payments" } : null,
        pendingPayments.length ? { label: "Payments still pending", count: pendingPayments.length, href: "/admin/payments" } : null,
        pastDue.length ? { label: "Past-due memberships", count: pastDue.length, href: "/admin/members" } : null,
        accessFailures.length ? { label: "Access code failures", count: accessFailures.length, href: "/admin/access" } : null,
        data.nurtureFailed ? { label: "Nurture enrollments failed", count: data.nurtureFailed, href: "/admin/nurture" } : null,
        data.frontDeskAlerts ? { label: "Front-desk hours alerts", count: data.frontDeskAlerts, href: "/admin/front-desk" } : null,
        data.frontDeskReview ? { label: "Front-desk visits to review", count: data.frontDeskReview, href: "/admin/front-desk" } : null,
      ].filter((item): item is { label: string; count: number; href: string } => Boolean(item)),
      upcoming,
    };
  }, [data]);

  const siteMode = useMemo(() => publicSiteModeView(siteSettings, Date.now()), [siteSettings, confirmSiteMode, data]);

  const openSiteModeConfirm = useCallback(() => {
    const view = publicSiteModeView(siteSettings, Date.now());
    if (view.requiresNewLaunchAt) {
      const next = nextMondayEightAmEt(Date.now());
      setLaunchDate(next.date);
      setLaunchTime(next.time);
    }
    setLaunchAtError(null);
    setConfirmSiteMode(true);
  }, [siteSettings]);

  const chosenLaunchAt = siteMode.requiresNewLaunchAt ? zonedDateTimeToUtcMs(launchDate, launchTime) : null;
  const chosenLaunchIsValid = chosenLaunchAt != null && chosenLaunchAt > Date.now();

  const applySiteMode = useCallback(async () => {
    if (!user || savingComingSoon) return;
    const view = publicSiteModeView(siteSettings, Date.now());
    if (view.isGated) {
      setSavingComingSoon(true);
      try {
        await setPublicSiteSettings({ comingSoonEnabled: false, updatedBy: user.uid });
        setSiteSettings((current) => ({ ...current, comingSoonEnabled: false, updatedAt: Date.now(), updatedBy: user.uid }));
        setConfirmSiteMode(false);
      } catch (caught) {
        console.error(caught);
        setConfirmSiteMode(false);
        setError("The public site mode could not be changed. Nothing was switched.");
      } finally {
        setSavingComingSoon(false);
      }
      return;
    }

    let launchAt: number | undefined;
    if (view.requiresNewLaunchAt) {
      const at = zonedDateTimeToUtcMs(launchDate, launchTime);
      if (at == null || at <= Date.now()) {
        setLaunchAtError("Choose an opening date and time that is still in the future, in America/New_York.");
        return;
      }
      launchAt = at;
    }

    setSavingComingSoon(true);
    try {
      await setPublicSiteSettings({
        comingSoonEnabled: true,
        updatedBy: user.uid,
        ...(launchAt != null ? { launchAt } : {}),
      });
      setSiteSettings((current) => ({
        ...current,
        comingSoonEnabled: true,
        ...(launchAt != null ? { launchAt } : {}),
        updatedAt: Date.now(),
        updatedBy: user.uid,
      }));
      setConfirmSiteMode(false);
    } catch (caught) {
      console.error(caught);
      setConfirmSiteMode(false);
      setError("The public site mode could not be changed. Nothing was switched.");
    } finally {
      setSavingComingSoon(false);
    }
  }, [launchDate, launchTime, savingComingSoon, siteSettings, user]);

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-12">
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-sm font-medium text-slate-500">Admin</p><h1 className="mt-1 flex items-center gap-3 text-3xl font-semibold tracking-tight text-slate-950"><LayoutDashboard className="h-7 w-7 text-slate-400" /> Operations overview</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Current-period performance, exceptions requiring action, and direct access to each authoritative operating workspace.</p></div><button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-300 px-4 text-sm font-medium text-slate-800"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button></header>
        {error ? <div className="mt-6 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">{error}</div> : null}
        {loading && !view ? <div className="flex items-center justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-slate-400" /></div> : null}
        {view ? <>
          <section className="mt-8 grid gap-px overflow-hidden rounded-3xl bg-slate-200 sm:grid-cols-2 lg:grid-cols-4">{view.metrics.map(([label, value, note]) => <div key={label} className="bg-white p-5"><p className="text-[11px] font-semibold uppercase tracking-[.12em] text-slate-500">{label}</p><p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{value}</p><p className="mt-1 text-xs text-slate-500">{note || "Last 30 days"}</p></div>)}</section>
          <section className="mt-10 grid gap-8 lg:grid-cols-2"><div><div className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-slate-500" /><h2 className="text-xl font-semibold text-slate-950">Action required</h2></div>{view.actions.length ? <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">{view.actions.map((item) => <Link key={item.label} href={item.href} className="flex min-h-16 items-center gap-4 py-3"><span className="inline-flex h-9 min-w-9 items-center justify-center rounded-full bg-amber-100 text-sm font-semibold text-amber-900">{item.count}</span><span className="flex-1 text-sm font-semibold text-slate-900">{item.label}</span><ArrowRight className="h-4 w-4 text-slate-400" /></Link>)}</div> : <p className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">No tracked payment, membership, access, or nurture exceptions currently require action.</p>}{data?.nurtureUnavailable ? <p className="mt-3 text-sm text-slate-600" role="status">{"Nurture failures couldn't be checked just now, so they aren't counted here. Open Nurture to see its status."}</p> : null}{data?.frontDeskUnavailable && ADMIN_CAPABILITIES.frontDesk.live ? <p className="mt-3 text-sm text-slate-600" role="status">{"Front-desk alerts couldn't be checked just now, so they aren't counted here. Open Front desk to see them."}</p> : null}</div><div><div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-slate-500" /><h2 className="text-xl font-semibold text-slate-950">Next bookings</h2></div><div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">{view.upcoming.map((booking) => <div key={booking.id} className="flex items-center justify-between gap-4 py-3 text-sm"><span><span className="block font-medium text-slate-950">{String(booking.resourceName || booking.resourceId || "Space")}</span><span className="text-xs text-slate-500">{String(booking.userName || booking.guestEmail || "Member")}</span></span><span className="text-right text-xs text-slate-600">{new Date(Number(booking.start)).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })}</span></div>)}{view.upcoming.length === 0 ? <p className="py-5 text-sm text-slate-500">No confirmed future bookings.</p> : null}</div></div></section>
          <section className="mt-12 border-t border-slate-300 pt-8"><h2 className="text-xl font-semibold text-slate-950">Operating workspaces</h2><div className="mt-5 grid gap-px overflow-hidden rounded-3xl bg-slate-200 sm:grid-cols-2 lg:grid-cols-3">{MODULES.map((module) => { const Icon = module.icon; return <Link key={module.href} href={module.href} className="group min-h-32 bg-white p-5 transition hover:bg-slate-50"><div className="flex items-start justify-between"><Icon className="h-5 w-5 text-slate-500" /><ArrowRight className="h-4 w-4 text-slate-300" /></div><h3 className="mt-4 flex flex-wrap items-center gap-2 font-semibold text-slate-950">{module.label}{module.capability && !ADMIN_CAPABILITIES[module.capability].live ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Not live yet</span> : null}</h3><p className="mt-1 text-sm leading-5 text-slate-600">{module.description}</p></Link>; })}</div></section>
          <section className="mt-9 flex flex-col gap-4 border-t border-slate-200 pt-7 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="flex items-center gap-2 text-sm font-semibold text-slate-950"><Rocket className="h-4 w-4 text-slate-500" /> Public site mode</h2><p className="mt-1 text-sm text-slate-600" id="site-mode-status">{siteMode.statusText}</p></div><button type="button" onClick={openSiteModeConfirm} disabled={savingComingSoon} aria-describedby="site-mode-status" className={`inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold ${siteMode.isGated ? "bg-emerald-700 text-white" : "border border-slate-300 text-slate-900"}`}>{siteMode.buttonLabel}</button></section>
          <ConfirmSheet
            open={confirmSiteMode}
            title={siteMode.confirmTitle}
            confirmLabel={siteMode.confirmLabel}
            destructive={siteMode.destructive}
            busy={savingComingSoon}
            confirmDisabled={siteMode.requiresNewLaunchAt && !chosenLaunchIsValid}
            onConfirm={() => applySiteMode()}
            onClose={() => { if (!savingComingSoon) setConfirmSiteMode(false); }}
          >
            <p>{siteMode.confirmBody}</p>
            {siteMode.requiresNewLaunchAt ? (
              <div className="space-y-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-800">
                    Opening date
                    <input
                      type="date"
                      value={launchDate}
                      onChange={(event) => { setLaunchDate(event.target.value); setLaunchAtError(null); }}
                      className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950"
                    />
                  </label>
                  <label className="block text-sm font-medium text-slate-800">
                    Time in America/New_York
                    <input
                      type="time"
                      value={launchTime}
                      onChange={(event) => { setLaunchTime(event.target.value); setLaunchAtError(null); }}
                      className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950"
                    />
                  </label>
                </div>
                {launchAtError ? <p className="text-sm text-rose-800" role="alert">{launchAtError}</p> : null}
              </div>
            ) : null}
          </ConfirmSheet>
        </> : null}
      </main>
    </AppShell>
  );
}
