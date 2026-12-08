"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject, type UIEvent } from "react";
import { CaretDown, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { Button, Card, CardBody, ConfirmDialog } from "@/components/ui";
import { ButtonLink } from "@/components/ui/Button";
import {
  EmergencySection,
  QuestionsFields,
  RanchFields,
  ReportModeField,
  ResourcesSection,
  TeamFields,
  WhatMattersSection,
  hasOwnSetupData,
  type WorkspaceUpdate,
} from "@/components/setup";
import { ReportCallFields } from "@/components/schedule/ReportCallSection";
import { CallingStateNote } from "@/components/setup/CallingState";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { PlanChoice } from "@/components/setup/onboarding/PlanChoice";
import { RanchWeek } from "@/components/setup/onboarding/RanchWeek";
import { nowFor } from "@/domain/clock";
import { isCallTime } from "@/domain/schedule";
import { SectionIntro, TryIt } from "@/components/guide/TryIt";
import { spotlight } from "@/components/guide/spotlight";
import { TourRestart } from "@/components/guide/Tour";
import { plannedQuestions, reportPlanHasContent } from "@/domain/rules";
import { allWorkers } from "@/domain/workers";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { accountSync } from "@/store/account";
import { useUnsentDrafts } from "@/store/accountSync";
import { useIsAccount, useNow, useSaveStatus, useWorkspaceStore } from "@/store/workspace";
import { SettingsDemoDraft } from "./SettingsDemoDraft";
import { restoreCallTimePreview, type CallTimePreview } from "./tryItPreview";
import { callSample, criteriaSample, emergenciesSample, questionsSample, ranchSample, resourcesSample, teamSample } from "./demo-samples";

/** Jump targets clear the app's sticky header and the section nav (measured below). */
const anchor = "scroll-mt-[var(--settings-offset,9rem)]";

function PlanComparisonLoading() {
  return (
    <div aria-hidden="true" className="mt-3 min-h-[26rem] divide-y divide-stone/60 border-y border-stone/70">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex min-h-16 items-center gap-4 px-3">
          <span className="h-3 w-1/3 rounded-sm bg-stone/45" />
          <span className="h-3 flex-1 rounded-sm bg-stone/30" />
          <span className="h-3 flex-1 rounded-sm bg-stone/30" />
        </div>
      ))}
    </div>
  );
}

function IntegrationsLoading() {
  return (
    <div aria-hidden="true" className="min-h-[36rem] space-y-3">
      <div className="h-7 w-40 rounded-sm bg-stone/45" />
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-stone/70 bg-cream">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="min-h-24 border-b border-stone/70 px-5 py-5 last:border-b-0">
            <div className="h-4 w-1/3 rounded-sm bg-stone/45" />
            <div className="mt-3 h-3 w-2/3 rounded-sm bg-stone/30" />
          </div>
        ))}
      </div>
    </div>
  );
}

const PlanComparison = dynamic(
  () => import("@/components/plans/PlanComparison").then((module) => module.PlanComparison),
  { loading: PlanComparisonLoading },
);

const IntegrationsSection = dynamic(
  () => import("./SettingsConnections").then((module) => module.SettingsConnections),
  { loading: IntegrationsLoading },
);

/**
 * One Settings section: its title (with the save state once the owner has changed something) above its
 * surface. Matches the Connections section, so every group reads the same way.
 */
function SettingsSection({ id, title, status, actions, className, children }: { id?: string; title: string; status?: ReactNode; actions?: ReactNode; className?: string; children: ReactNode }) {
  const titleId = `${id ?? title}-title`;
  return (
    <section id={id} aria-labelledby={titleId} className={cn(anchor, "space-y-3", className)}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3">
        <h2 id={titleId} className="text-lg font-semibold text-espresso">{title}</h2>
        {actions ? <div className="flex flex-wrap items-center gap-3">{actions}{status}</div> : status}
      </div>
      {children}
    </section>
  );
}

/**
 * A Settings group that folds on a phone: its title and a one-line summary stay, the controls open in place
 * (one tap, or the group's tab in the section nav). Desktop always shows the whole group. A group with
 * unsent edits is kept open by the caller.
 */
function MobileGroup({ id, title, summary, open, onToggle, status, actions, level = 2, children }: {
  id: string;
  title: string;
  summary?: ReactNode;
  open: boolean;
  onToggle: () => void;
  status?: ReactNode;
  actions?: ReactNode;
  level?: 2 | 3;
  children: ReactNode;
}) {
  const { m } = useI18n();
  const titleId = `${id}-title`;
  const panelId = `${id}-panel`;
  const Heading = level === 2 ? "h2" : "h3";
  const side = actions || status ? <div className={cn("flex flex-wrap items-center gap-3", !open && "max-sm:hidden")}>{actions}{status}</div> : null;
  return (
    <section id={id} aria-labelledby={titleId} className={cn(anchor, "space-y-3")}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Heading id={titleId} className={cn("min-w-0 text-espresso", level === 2 ? "text-lg font-semibold" : "text-[1.0625rem] font-bold", "max-sm:flex-1")}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className="-mx-1 flex min-h-11 w-full items-center gap-3 rounded-md px-1 text-start transition-colors hover:bg-cream/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown sm:hidden"
          >
            <span className="min-w-0 flex-1">
              <span className="block">{title}</span>
              {summary && !open ? <span className="mt-0.5 block truncate text-sm font-normal text-muted">{summary}</span> : null}
            </span>
            <span className="sr-only">{open ? m.setup.settings.collapse : m.setup.settings.expand}</span>
            <CaretDown size={18} className={cn("shrink-0 text-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
          </button>
          <span className="hidden sm:inline">{title}</span>
        </Heading>
        {side}
      </div>
      <div id={panelId} className={cn(!open && "max-sm:hidden")}>{children}</div>
    </section>
  );
}

/** Load the large connections panel shortly before it enters view; retain its jump target meanwhile. */
function DeferredIntegrations() {
  const target = useRef<HTMLDivElement>(null);
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    if (requested || !target.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setRequested(true);
          observer.disconnect();
        }
      },
      { rootMargin: "480px 0px" },
    );
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [requested]);

  return (
    <div
      ref={target}
      id={requested ? undefined : "connections"}
      className={anchor}
    >
      {requested ? <IntegrationsSection /> : <IntegrationsLoading />}
    </div>
  );
}

/** True from the `lg` breakpoint, where the section index sits beside the page instead of above it. */
function useDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const apply = () => setDesktop(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return desktop;
}

/**
 * The page's save state, pinned above the bottom bar once the owner has changed something this visit:
 * saved, still unsent (account edits that can't go yet), or failed. One line, one plain reason.
 */
function SaveBar({ visible }: { visible: boolean }) {
  const { m } = useI18n();
  const b = m.setup.settings.bar;
  const status = useSaveStatus((state) => state.status);
  const account = useIsAccount();
  const unsent = useUnsentDrafts((state) => state.fields.length > 0) && account;
  if (!visible && !unsent) return null;
  const tone = unsent ? "unsent" : status === "failed" ? "failed" : "saved";
  const danger = tone !== "saved";
  return (
    <div className="pointer-events-none sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:bottom-4 lg:mx-0 lg:px-0">
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "naqah-saved-in pointer-events-auto flex items-center gap-3 rounded-[var(--radius-card)] border bg-cream px-4 py-3 shadow-lift",
          danger ? "border-danger/50" : "border-stone",
        )}
      >
        {danger
          ? <WarningCircle size={22} weight="fill" className="shrink-0 text-danger" aria-hidden />
          : <CheckCircle key={status} size={22} weight="fill" className="naqah-done shrink-0 text-ok" aria-hidden />}
        <span className="min-w-0 flex-1 leading-snug">
          <span className={cn("block text-[0.9375rem] font-semibold", danger ? "text-danger" : "text-espresso")}>{b[tone]}</span>
          <span className="block text-sm text-muted">{b[`${tone}Hint`]}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * Height of the app's sticky top bar, so the section nav can sit right under it, and the page's own
 * scroll padding, which a jump target's margin adds to (the margin below makes up the difference).
 */
function useStickyOffsets() {
  const [offsets, setOffsets] = useState({ header: 0, padding: 0 });
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("header.sticky");
    const measure = () => {
      const padding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const next = { header: header ? Math.round(header.getBoundingClientRect().height) : 0, padding: Math.round(padding) };
      setOffsets((current) => (current.header === next.header && current.padding === next.padding ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.documentElement);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return offsets;
}

/**
 * The phone's one-row section strip: which edges still hide tabs (for the fades), and the current tab
 * brought into view by scrolling the strip itself, never the page. `scrollLeft` is negative in RTL,
 * so positions are measured from the strip's start edge whichever side that is.
 */
function useTabStrip(ref: RefObject<HTMLDivElement | null>, currentId: string, active: boolean) {
  const [edges, setEdges] = useState({ atStart: true, atEnd: true });
  const measure = (strip: HTMLDivElement) => {
    const max = strip.scrollWidth - strip.clientWidth;
    const position = Math.abs(strip.scrollLeft);
    const next = { atStart: position <= 1, atEnd: position >= max - 1 };
    setEdges((current) => (current.atStart === next.atStart && current.atEnd === next.atEnd ? current : next));
  };
  useEffect(() => {
    const strip = ref.current;
    if (!strip || !active) return;
    measure(strip);
    const observer = new ResizeObserver(() => measure(strip));
    observer.observe(strip);
    return () => observer.disconnect();
  }, [ref, active]);
  useEffect(() => {
    const strip = ref.current;
    if (!strip || !active) return;
    const tab = strip.querySelector<HTMLElement>(`a[href="#${currentId}"]`);
    if (!tab) return;
    const rtl = getComputedStyle(strip).direction === "rtl";
    const max = strip.scrollWidth - strip.clientWidth;
    // Centre the tab; the browser clamps to the strip's ends.
    const centred = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
    const left = rtl ? centred - max : centred;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left, behavior: reduce ? "auto" : "smooth" });
  }, [ref, currentId, active]);
  return { onScroll: (event: UIEvent<HTMLDivElement>) => measure(event.currentTarget), ...edges };
}

/** The group currently under the section nav. */
function useCurrentGroup(ids: string[], offset: number) {
  const [current, setCurrent] = useState(ids[0]);
  const key = ids.join(",");
  useEffect(() => {
    const list = key.split(",");
    let frame = 0;
    const update = () => {
      frame = 0;
      const atBottom = Math.ceil(window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 8;
      let next = list[0];
      for (const id of list) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= offset + 24) next = id;
      }
      setCurrent(atBottom ? list[list.length - 1] : next);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const layoutObserver = new ResizeObserver(onScroll);
    layoutObserver.observe(document.documentElement);
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("hashchange", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("hashchange", onScroll);
      layoutObserver.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key, offset]);
  return current;
}

export default function SettingsPage() {
  const router = useRouter();
  const { locale, m, href, fmt } = useI18n();
  const s = m.setup.settings;
  // «جرّبها» moves the worker's call an hour later (and back), so the week above can be seen redrawing.
  const [movedFrom, setMovedFrom] = useState<string | null>(null);
  const tryItPreview = useRef<CallTimePreview | null>(null);
  const weekRef = useRef<HTMLDivElement>(null);
  const ws = useWorkspaceStore((state) => state.workspace);
  const startDemo = useWorkspaceStore((state) => state.startDemo);
  const reset = useWorkspaceStore((state) => state.reset);
  const account = useIsAccount();
  const now = useNow();
  const saveFailed = useSaveStatus((state) => state.status === "failed") && !account; // The account banner covers it.
  const [edited, setEdited] = useState<string | null>(null);
  const [confirmingSample, setConfirmingSample] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  // The link the owner clicked while edits were still unsent; the dialog decides whether to follow it.
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const [showPlanComparison, setShowPlanComparison] = useState(false);
  // Groups the owner opened on a phone (desktop ignores this). A link to a group's #id opens it.
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(() => new Set());
  const openGroup = (id: string) => setOpenGroups((current) => (current.has(id) ? current : new Set(current).add(id)));
  const toggleGroup = (id: string) => setOpenGroups((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (id) openGroup(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  useEffect(() => () => {
    const preview = tryItPreview.current;
    if (preview && !account) {
      useWorkspaceStore.getState().update((current) => restoreCallTimePreview(current, preview));
    }
  }, [account]);
  const { header: headerHeight, padding: scrollPadding } = useStickyOffsets();
  const desktop = useDesktop();
  // `short` is the phone strip's name for a group where the full one is a sentence.
  const groups = [
    { id: "settings-report-call", label: s.groups.call },
    { id: "settings-questions", label: s.groups.questions },
    { id: "settings-ranch", label: s.groups.ranch, short: s.tabs.ranch },
    { id: "settings-more", label: s.more, short: s.tabs.more },
    { id: "connections", label: s.groups.connections },
    { id: "settings-account", label: account ? s.groups.account : s.groups.demo },
  ];
  // A call with nothing to ask can't be left behind. Other edits that can't be sent yet ask first
  // (a reload is covered by the account boundary).
  useEffect(() => {
    const guard = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const url = new URL((link as HTMLAnchorElement).href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      const latest = useWorkspaceStore.getState().workspace;
      if (latest && !reportPlanHasContent(latest, nowFor(latest))) {
        event.preventDefault();
        event.stopPropagation();
        document.querySelector<HTMLElement>("#settings-questions [aria-invalid='true']")?.focus();
        return;
      }
      if (account && accountSync.unsentDrafts().length) {
        event.preventDefault();
        event.stopPropagation();
        setLeavingTo(url.pathname + url.search + url.hash);
      }
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [account]);
  const navRef = useRef<HTMLDivElement>(null);
  // On a phone the tabs sit in one row that scrolls sideways; measure the strip's real height for the offsets.
  const [navHeight, setNavHeight] = useState(0);
  const mounted = Boolean(ws); // The strip only exists once the workspace has loaded.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => setNavHeight(desktop ? 0 : Math.round(nav.getBoundingClientRect().height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [desktop, mounted]);
  const currentGroup = useCurrentGroup(groups.map((group) => group.id), headerHeight + navHeight);
  const stripRef = useRef<HTMLDivElement>(null);
  const strip = useTabStrip(stripRef, currentGroup, mounted && !desktop);

  if (!ws) return null;

  /** Each section reports its own save state, and only after the owner has changed it. */
  const section = (name: string) => ({
    ws,
    showSaved: edited === name,
    onChange: (update: WorkspaceUpdate) => {
      useWorkspaceStore.getState().update(update);
      setEdited(name);
    },
  });
  const fields = (name: string) => ({ ws, onChange: section(name).onChange });
  /** A group with unsent edits stays open, so its save state and warnings are never folded away. */
  const groupOpen = (id: string, name: string) => openGroups.has(id) || edited === name;
  const workers = allWorkers(ws.settings);
  const planLabel = m.common.plans[ws.settings.plan];
  const questionCount = String(plannedQuestions(ws).length);
  const callTime = ws.settings.callSchedule?.time ?? "";
  const clock = (time: string) => fmt.time(new Date(`2026-01-01T${time}:00+03:00`));
  const laterTime = isCallTime(callTime) ? `${String((Number(callTime.slice(0, 2)) + 1) % 24).padStart(2, "0")}${callTime.slice(2)}` : null;
  const tryTime = movedFrom && isCallTime(movedFrom) ? movedFrom : laterTime;
  const g = m.app.guide.settings;
  function moveCall() {
    if (!tryTime) return;
    if (movedFrom) {
      tryItPreview.current = null;
      setMovedFrom(null);
    } else {
      tryItPreview.current = { original: callTime, preview: tryTime };
      setMovedFrom(callTime);
    }
    section("call").onChange((current) => ({
      ...current,
      settings: { ...current.settings, callSchedule: { day: current.settings.callSchedule?.day ?? null, time: tryTime } },
    }));
    const week = weekRef.current?.firstElementChild;
    if (week instanceof HTMLElement) spotlight(week, { focus: false });
  }

  return (
    <div
      className="naqah-page lg:grid lg:grid-cols-[11rem_minmax(0,48rem)] lg:gap-x-12"
      // A jump lands its title just under the section nav: the margin is what the scroll padding doesn't cover.
      style={{ "--settings-offset": `${headerHeight + navHeight + 16 - scrollPadding}px` } as CSSProperties}
    >
      {/* Desktop: a quiet index beside the page that follows the scroll. */}
      <nav aria-label={s.title} className="hidden lg:block lg:sticky lg:self-start lg:pt-1" style={{ top: headerHeight + 24 }}>
        <ul className="space-y-0.5">
          {groups.map((group) => {
            const current = group.id === currentGroup;
            return (
              <li key={group.id}>
                <a
                  href={`#${group.id}`}
                  aria-current={current ? "location" : undefined}
                  className={cn(
                    "flex min-h-10 items-center text-[0.9375rem] transition-[padding,color] duration-200 motion-reduce:transition-none focus-visible:rounded-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brown",
                    current ? "ps-3 font-semibold text-espresso" : "ps-0 text-muted hover:text-espresso",
                  )}
                >
                  {group.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0 space-y-10 pb-8">
      <div className="mb-3!">
        <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-espresso sm:text-[2.5rem] rtl:tracking-normal">{s.title}</h1>
        {account ? <p className="mt-1.5 text-[1.0625rem] text-muted">{s.lead}</p> : (
          <SectionIntro action={tryTime ? <TryIt label={movedFrom ? g.undo(clock(tryTime)) : g.try(ws.settings.worker.name.trim() || m.app.overview.unnamedWorker, clock(tryTime))} onTry={moveCall} /> : null}>
            {g.intro}
          </SectionIntro>
        )}
        {movedFrom ? <p role="status" className="sr-only">{g.moved(clock(callTime))}</p> : null}
      </div>
      <div ref={navRef} className="sticky z-20 !mt-4 -mx-4 border-b border-stone/60 bg-ivory sm:-mx-6 lg:hidden" style={{ top: headerHeight }}>
        {/* One row: it scrolls sideways, snaps to a tab, fades at the edge that still has tabs, and keeps the current tab in view. */}
        <nav aria-label={s.title} className="relative">
          <div
            ref={stripRef}
            onScroll={strip.onScroll}
            className="snap-x scroll-px-4 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] sm:scroll-px-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
          >
            <ul className="flex w-max gap-x-5 sm:gap-x-6">
              {groups.map((group) => {
                const current = group.id === currentGroup;
                return (
                  <li key={group.id} className="snap-start">
                    <a
                      href={`#${group.id}`}
                      aria-current={current ? "location" : undefined}
                      onClick={() => openGroup(group.id)}
                      className={cn(
                        "-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 text-sm font-semibold transition-colors focus-visible:rounded-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brown",
                        current ? "border-brown text-espresso" : "border-transparent text-muted hover:text-espresso",
                      )}
                    >
                      {group.short ?? group.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
          <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 start-0 w-8 bg-linear-to-r from-ivory to-transparent transition-opacity rtl:bg-linear-to-l", strip.atStart && "opacity-0")} />
          <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 end-0 w-8 bg-linear-to-l from-ivory to-transparent transition-opacity rtl:bg-linear-to-r", strip.atEnd && "opacity-0")} />
        </nav>
      </div>

      {saveFailed ? (
        <p role="alert" className="rounded-xl border border-danger bg-cream px-4 py-3 text-sm leading-relaxed text-danger">
          {m.setup.flow.notSaved}
        </p>
      ) : null}

      {/* The answer first: the week NAQAH keeps for this ranch, redrawn live as the call changes. */}
      <div id="settings-report-call" className={cn(anchor, "space-y-6")}>
        <SettingsDemoDraft {...fields("call")} sample={() => callSample}>
        {(draft, controls, preview) => <>
        <div ref={weekRef}><RanchWeek ws={draft.ws} /></div>
        <SettingsSection title={m.setup.call.title} actions={controls}>
          <Card>
            <CardBody className="space-y-10 pt-5">
              <MobileGroup id="settings-plan" level={3} title={s.plan} summary={s.summaries.planCurrent(planLabel)} open={groupOpen("settings-plan", "call")} onToggle={() => toggleGroup("settings-plan")}>
                <PlanChoice {...draft} showRhythm={false} showLegend={false} />
                <details className="group mt-3" onToggle={(event) => setShowPlanComparison(event.currentTarget.open)}>
                  <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[0.9375rem] font-semibold text-brown underline decoration-sand underline-offset-4 hover:decoration-brown focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown [&::-webkit-details-marker]:hidden">
                    {m.setup.plans.compare}
                    <CaretDown size={14} className="transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
                  </summary>
                  {showPlanComparison ? <PlanComparison current={ws.settings.plan} className="mt-3" /> : null}
                </details>
              </MobileGroup>
              <div className="border-t border-stone/80 pt-8">
                <ReportCallFields {...draft} showSummary={false} />
                {!preview ? account ? <CallingStateNote ws={ws} className="mt-5" /> : <p className="mt-5 text-sm leading-relaxed text-muted">{m.setup.ready.demoCalls}</p> : null}
              </div>
            </CardBody>
          </Card>
        </SettingsSection>
        </>}
        </SettingsDemoDraft>
      </div>

      <SettingsDemoDraft {...fields("questions")} sample={questionsSample}>
      {(draft, controls) =>
      <MobileGroup
        id="settings-questions"
        title={m.setup.questions.title}
        summary={s.summaries.questions(questionCount)}
        open={groupOpen("settings-questions", "questions") || !reportPlanHasContent(ws, now)}
        onToggle={() => toggleGroup("settings-questions")}
        actions={controls}
      >
        <Card>
          <CardBody className="space-y-8 pt-5">
            <ReportModeField {...draft} />
            <QuestionsFields {...draft} collapsible />
          </CardBody>
        </Card>
      </MobileGroup>
      }
      </SettingsDemoDraft>

      <div className="space-y-10 max-sm:space-y-6">
        <SettingsDemoDraft {...fields("ranch")} sample={() => ranchSample}>
        {(draft, controls) =>
        <MobileGroup
          id="settings-ranch"
          title={m.setup.ranch.title}
          summary={ws.settings.farm.name.trim() || s.summaries.ranchUnnamed}
          open={groupOpen("settings-ranch", "ranch")}
          onToggle={() => toggleGroup("settings-ranch")}
          actions={controls}
        >
          <Card>
            <CardBody className="pt-5">
              <RanchFields {...draft} confirmPhone />
            </CardBody>
          </Card>
        </MobileGroup>
        }
        </SettingsDemoDraft>
        <SettingsDemoDraft {...fields("team")} sample={() => teamSample}>
        {(draft, controls) =>
        <MobileGroup
          id="settings-team"
          title={m.setup.team.title}
          summary={[s.summaries.workers(String(workers.length)), ws.settings.herdCount != null ? m.setup.dashboard.camels(String(ws.settings.herdCount)) : null].filter(Boolean).join(" · ")}
          open={groupOpen("settings-team", "team")}
          onToggle={() => toggleGroup("settings-team")}
          actions={controls}
        >
          <Card>
            <CardBody className="pt-2">
              <TeamFields {...draft} confirmPhone />
            </CardBody>
          </Card>
        </MobileGroup>
        }
        </SettingsDemoDraft>
      </div>

      <SettingsSection id="settings-more" title={s.more}>
        <Card className="divide-y divide-stone/70 overflow-hidden">
          <SettingsDemoDraft {...fields("resources")} sample={() => resourcesSample}>
            {(draft, controls) => <div className="space-y-2">{controls ? <div className="px-5 pt-4">{controls}</div> : null}<ResourcesSection {...draft} showSaved={false} /></div>}
          </SettingsDemoDraft>
          <SettingsDemoDraft {...fields("criteria")} sample={criteriaSample}>
            {(draft, controls) => <div className="space-y-2">{controls ? <div className="px-5 pt-4">{controls}</div> : null}<WhatMattersSection {...draft} showSaved={false} /></div>}
          </SettingsDemoDraft>
          <SettingsDemoDraft {...fields("emergencies")} sample={emergenciesSample}>
            {(draft, controls) => <div className="space-y-2">{controls ? <div className="px-5 pt-4">{controls}</div> : null}<EmergencySection {...draft} showSaved={false} /></div>}
          </SettingsDemoDraft>
        </Card>
      </SettingsSection>

      <DeferredIntegrations />

      {account ? (
        <SettingsSection id="settings-account" title={s.groups.account}>
          <Card>
            <CardBody className="pt-5">
              <div className="sm:w-56"><LogoutButton /></div>
            </CardBody>
          </Card>
        </SettingsSection>
      ) : (
        <SettingsSection id="settings-account" title={s.demoTitle}>
          <Card>
            <CardBody className="space-y-4 pt-5">
              <p className="text-sm text-muted">{s.demoNote}</p>
              <TourRestart />
              <div className="flex flex-wrap gap-3">
                <ButtonLink href={href("/start")} prefetch={false}>{s.setUpOwn}</ButtonLink>
                <Button variant="secondary" onClick={() => (hasOwnSetupData(ws) ? setConfirmingSample(true) : startDemo(locale, ws.settings.plan))}>
                  {s.loadSample}
                </Button>
                <Button
                  variant="ghost"
                  className="text-danger"
                  onClick={() => setConfirmingReset(true)}
                >
                  {m.common.actions.reset}
                </Button>
              </div>
            </CardBody>
          </Card>
        </SettingsSection>
      )}
      <SaveBar visible={edited !== null} />
      </div>
      {confirmingReset ? (
        <ConfirmDialog
          title={s.resetTitle}
          body={m.common.demo.resetConfirm}
          confirmLabel={s.resetAction}
          cancelLabel={s.resetCancel}
          onConfirm={() => {
            setConfirmingReset(false);
            reset();
            router.push(href("/"));
          }}
          onCancel={() => setConfirmingReset(false)}
        />
      ) : null}
      {leavingTo ? (
        <ConfirmDialog
          tone="primary"
          title={s.leaveTitle}
          body={m.account.leaveUnsaved}
          confirmLabel={s.leaveAnyway}
          cancelLabel={s.leaveStay}
          onConfirm={() => {
            const target = leavingTo;
            setLeavingTo(null);
            router.push(target);
          }}
          onCancel={() => setLeavingTo(null)}
        />
      ) : null}
      {confirmingSample ? (
        <ConfirmDialog
          title={m.common.demo.sampleConfirmTitle}
          body={m.common.demo.sampleConfirmFarm}
          confirmLabel={m.common.demo.sampleConfirmAction}
          cancelLabel={m.common.demo.sampleConfirmCancel}
          onConfirm={() => {
            startDemo(locale, ws.settings.plan);
            setConfirmingSample(false);
          }}
          onCancel={() => setConfirmingSample(false)}
        />
      ) : null}
    </div>
  );
}
