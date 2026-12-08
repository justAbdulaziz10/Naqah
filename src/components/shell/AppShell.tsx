"use client";

/**
 * Owner dashboard shell: sidebar on desktop, bottom tab bar on mobile,
 * top bar with farm name, plan, demo clock and language switch.
 * Also gates every /app page: no workspace → friendly start screen.
 */
import {
  ClipboardText,
  Flask,
  GearSix,
  House,
  Microphone,
  PhoneList,
  PhoneOutgoing,
  Waveform,
  type Icon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CamelMark, CamelMarkSymbol } from "@/components/brand/CamelMark";
import { EventNotifier } from "@/components/pwa/EventNotifier";
import { Logo } from "@/components/brand/Logo";
import { hasOwnSetupData } from "@/components/setup/draft";
import { preserveLegacyOnboardingDraft, useOnboardingStore } from "@/store/onboarding";
import { Button, ButtonLink, ConfirmDialog, Toaster } from "@/components/ui";
import { openTaskTickets } from "@/domain/rules";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { shouldRefreshSample, useIsAccount, useNow, useWorkspaceStore } from "@/store/workspace";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { LoadingShell } from "./StateShells";
import { ACCOUNT_DATA, getStartedPath } from "@/components/entry/paths";

/** Only hides the link. The route itself checks the session and the owner allowlist. */
const VOICE_LAB = process.env.NEXT_PUBLIC_NAQAH_VOICE_LAB === "1";
/** Only hides the link. The API decides who may place a test call. */
const TEST_CALL = process.env.NEXT_PUBLIC_NAQAH_TEST_CALL === "1";

type NavKey = "overview" | "herd" | "tickets" | "calls" | "settings";

/** The owner's places. The Call Lab is a demo tool, so it lives with the demo controls, not here. */
const NAV: { key: NavKey; path: string; icon: Icon | "camel" }[] = [
  { key: "overview", path: "/app", icon: House },
  { key: "herd", path: "/app/herd", icon: "camel" },
  { key: "tickets", path: "/app/tickets", icon: ClipboardText },
  { key: "calls", path: "/app/calls", icon: PhoneList },
  { key: "settings", path: "/app/settings", icon: GearSix },
];

function NavIcon({ icon, active, size = 22 }: { icon: Icon | "camel"; active: boolean; size?: number }) {
  if (icon === "camel") return <CamelMark className={cn("h-[18px] w-auto text-current", active ? "" : "opacity-80")} />;
  const I = icon;
  return <I size={size} weight={active ? "fill" : "regular"} aria-hidden />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { m, href, locale } = useI18n();
  const pathname = usePathname() ?? "";
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const ws = useWorkspaceStore((s) => s.workspace);
  const startDemo = useWorkspaceStore((s) => s.startDemo);
  const setupDraft = useOnboardingStore((s) => s.draft);
  const account = useIsAccount();
  // The Voice Lab needs a signed-in owner, so demo visitors are not shown a door they can't open.
  const voiceLab = VOICE_LAB && account;
  const testCall = TEST_CALL && account;
  // Tasks are an Ultimate feature, so Basic has no such place.
  const nav = NAV.filter((item) => item.key !== "tickets" || ws?.settings.plan === "ultimate");
  const [confirmingDemo, setConfirmingDemo] = useState(false);
  const seedingDemo = useRef(false);

  useEffect(() => {
    if (!hydrated || account) return;
    if (ws && !ws.setupComplete) preserveLegacyOnboardingDraft(ws);
    if (ws && shouldRefreshSample(ws, locale)) {
      if (seedingDemo.current) return;
      seedingDemo.current = true;
      void startDemo(locale, ws.settings.plan).finally(() => { seedingDemo.current = false; });
    } else if (!ws || !ws.setupComplete) {
      if (seedingDemo.current) return;
      seedingDemo.current = true;
      void startDemo(locale, setupDraft?.settings.plan).finally(() => { seedingDemo.current = false; });
    } else {
      seedingDemo.current = false;
    }
  }, [account, hydrated, locale, setupDraft, startDemo, ws]);

  const isActive = (path: string) => {
    const full = href(path);
    return path === "/app" ? pathname === full : pathname.startsWith(full);
  };

  if (!hydrated) return <LoadingShell label={m.app.loading.ranch} className="naqah-dusk naqah-dusk-ui" />;

  if (!ws && !ACCOUNT_DATA) return <LoadingShell label={m.app.loading.ranch} className="naqah-dusk naqah-dusk-ui" />;

  if (!ws || !ws.setupComplete) {
    return (
      <div className="naqah-dusk naqah-dusk-ui flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
        <CamelMark className="h-16 w-auto" />
        <div className="max-w-md">
          <h1 className="naqah-title">{m.common.demo.noWorkspace}</h1>
          <p className="naqah-lede mt-2">{m.common.demo.noWorkspaceBody}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => (ws && hasOwnSetupData(ws) ? setConfirmingDemo(true) : startDemo(locale))} size="lg">
            {m.common.demo.openSampleRanch}
          </Button>
          <ButtonLink href={getStartedPath(locale)} variant="secondary" size="lg">
            {m.common.demo.continueSetup}
          </ButtonLink>
        </div>
        <LocaleSwitcher />
        {confirmingDemo ? (
          <ConfirmDialog
            title={m.common.demo.sampleConfirmTitle}
            body={m.common.demo.sampleConfirmSetup}
            confirmLabel={m.common.demo.sampleConfirmAction}
            cancelLabel={m.common.demo.sampleConfirmCancel}
            onConfirm={() => {
              setConfirmingDemo(false);
              startDemo(locale);
            }}
            onCancel={() => setConfirmingDemo(false)}
          />
        ) : null}
      </div>
    );
  }

  const openTasks = ws.settings.plan === "ultimate" ? openTaskTickets(ws).length : 0;

  return (
    <div className="naqah-app min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <a
        href="#main"
        className="fixed start-4 top-3 z-[60] -translate-y-24 rounded-full bg-espresso px-5 py-3 text-sm font-semibold text-cream shadow-lift transition-transform focus-visible:translate-y-0"
      >
        {m.common.nav.skip}
      </a>
      <CamelMarkSymbol />
      <EventNotifier />
      <Toaster />
      {/* Sidebar (desktop) */}
      <aside className="naqah-dusk naqah-dusk-ui sticky top-0 hidden h-dvh flex-col border-e border-stone px-4 py-6 lg:flex">
        <div className="px-2">
          <Logo locale={locale} href={href("/")} />
          <p className="mt-5 truncate font-semibold text-espresso">{ws.settings.farm.name.trim() || m.app.overview.estateFallback}</p>
          <Link href={`${href("/app/settings")}#settings-plan`} prefetch={false} className="-mx-1 inline-flex min-h-11 items-center rounded-lg px-1 text-sm text-muted underline-offset-4 hover:text-espresso hover:underline">
            {m.common.plans[ws.settings.plan]}
          </Link>
        </div>
        <nav aria-label={m.common.nav.main} className="mt-6 flex flex-col gap-1">
          {nav.map((item) => {
            const active = isActive(item.path);
            return (
              <Link
                key={item.key}
                href={href(item.path)}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "naqah-press relative flex h-11 items-center gap-3 rounded-xl px-3 text-[0.95rem] transition-colors duration-[var(--duration-micro)]",
                  active ? "bg-espresso/[0.06] font-semibold text-espresso" : "font-medium text-muted hover:bg-espresso/[0.04] hover:text-espresso",
                )}
              >
                <span aria-hidden className={cn("absolute inset-y-2.5 start-0 w-[3px] rounded-full bg-brown transition-[opacity,scale] duration-[var(--duration-confirm)] ease-[var(--ease-standard)]", active ? "opacity-100" : "scale-y-0 opacity-0")} />
                <span className="flex w-6 justify-center">
                  <NavIcon icon={item.icon} active={active} />
                </span>
                <span className="flex-1">{m.common.nav[item.key]}</span>
                {item.key === "tickets" && openTasks > 0 ? (
                  <span className="ltr-nums inline-flex min-w-6 justify-center rounded-full bg-brown/10 px-1.5 text-xs font-semibold leading-5 tabular-nums text-brown">
                    {openTasks}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
        {account ? null : (
          <div className="mt-6 border-t border-stone/70 pt-4">
            <Link
              href={href("/app/lab")}
              prefetch={false}
              aria-current={isActive("/app/lab") ? "page" : undefined}
              className={cn(
                "relative mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-200",
                isActive("/app/lab") ? "bg-espresso/[0.06] text-espresso" : "text-muted hover:bg-espresso/[0.04] hover:text-espresso",
              )}
            >
              <span className="flex w-6 justify-center"><Waveform size={22} weight={isActive("/app/lab") ? "fill" : "regular"} aria-hidden /></span>
              <span className="min-w-0">
                <span className="block text-[0.95rem] font-semibold">{m.common.nav.lab}</span>
                <span className="block text-xs text-muted">{m.common.demo.labHint}</span>
              </span>
            </Link>
          </div>
        )}
        {/* Call tools are not places on the ranch: they sit apart from the owner's main navigation. */}
        {voiceLab || testCall ? <div aria-hidden className="mx-3 mt-6 border-t border-stone/70" /> : null}
        {voiceLab ? (
          <Link
            href={href("/app/voice-lab")}
            prefetch={false}
            aria-current={isActive("/app/voice-lab") ? "page" : undefined}
            className={cn(
              "mt-2 flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-[0.95rem] font-semibold transition-colors duration-200",
              isActive("/app/voice-lab") ? "bg-espresso/[0.06] text-espresso" : "text-muted hover:bg-espresso/[0.04] hover:text-espresso",
            )}
          >
            <span className="flex w-6 justify-center"><Microphone size={22} weight={isActive("/app/voice-lab") ? "fill" : "regular"} aria-hidden /></span>
            {m.voiceLab.nav}
          </Link>
        ) : null}
        {testCall ? (
          <Link
            href={href("/app/lab")}
            prefetch={false}
            aria-current={isActive("/app/lab") ? "page" : undefined}
            className={cn(
              "mt-2 flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-[0.95rem] font-semibold transition-colors duration-200",
              isActive("/app/lab") ? "bg-espresso/[0.06] text-espresso" : "text-muted hover:bg-espresso/[0.04] hover:text-espresso",
            )}
          >
            <span className="flex w-6 justify-center"><PhoneOutgoing size={22} weight={isActive("/app/lab") ? "fill" : "regular"} aria-hidden /></span>
            {m.lab.testCall.nav}
          </Link>
        ) : null}
        <div className="mt-auto space-y-3 px-2">
          {/* The owner's name opens Settings: the block is a door, not a label. "Demo" is said once, in the top bar. */}
          {ws.settings.owner.name.trim() ? (
            <div className="border-t border-stone/70 pt-3">
              <Link
                href={`${href("/app/settings")}#settings-ranch`}
                prefetch={false}
                className="-mx-1 flex min-h-11 items-center truncate rounded-lg px-1 text-sm font-semibold text-espresso underline-offset-4 hover:underline"
              >
                {ws.settings.owner.name}
              </Link>
            </div>
          ) : null}
          <LocaleSwitcher className="-ms-2.5" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-ivory">
          {/* Phones only: on desktop the sidebar names the product and the estate. The dusk bar runs under the notch. */}
          <div className={cn("naqah-dusk naqah-dusk-ui box-content flex h-14 items-center px-3 pt-[env(safe-area-inset-top)] sm:px-6 lg:hidden", voiceLab && testCall ? "gap-1" : "gap-1 sm:gap-3")}>
            <Logo locale={locale} href={href("/")} className="min-h-11" />
            {/* Phones: "demo" is said once, here, so no second bar sits under the header. */}
            {account ? null : (
              <span role="note" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-brown sm:hidden">
                <Flask size={14} className="shrink-0" aria-hidden />
                <span>{m.common.demo.label}</span>
              </span>
            )}
            <div className={cn("ms-auto flex items-center", !(voiceLab && testCall) && "gap-1")}>
              {!account && !isActive("/app/lab") && !isActive("/app") ? (
                <Link href={href("/app/lab")} prefetch={false} aria-label={m.common.demo.simulateCall} title={m.common.demo.simulateCall} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-brown hover:bg-espresso/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown sm:hidden">
                  <PhoneOutgoing size={20} aria-hidden />
                </Link>
              ) : null}
              <LocaleSwitcher compact />
              {voiceLab ? (
                <Link href={href("/app/voice-lab")} prefetch={false} aria-label={m.voiceLab.nav} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-espresso/5">
                  <Microphone size={22} aria-hidden />
                </Link>
              ) : null}
              {testCall ? (
                <Link href={href("/app/lab")} prefetch={false} aria-label={m.lab.testCall.nav} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-espresso/5">
                  <PhoneOutgoing size={22} aria-hidden />
                </Link>
              ) : null}
              <Link
                href={href("/app/settings")}
                prefetch={false}
                aria-label={m.common.nav.settings}
                className="inline-flex size-11 items-center justify-center rounded-full hover:bg-espresso/5"
              >
                <GearSix size={22} aria-hidden />
              </Link>
            </div>
          </div>
          {account ? null : <DemoNotice showSimulate={!isActive("/app/lab") && !isActive("/app")} labHref={href("/app/lab")} setUpHref={href("/start")} />}
        </header>

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 focus:outline-none sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">{children}</main>
      </div>

      {/* Bottom tabs (mobile) */}
      <nav
        aria-label={m.common.nav.main}
        className="naqah-dusk naqah-dusk-ui fixed inset-x-0 bottom-0 z-40 border-t border-stone pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className={cn("mx-auto grid max-w-lg", nav.length > 4 ? "grid-cols-4" : "grid-cols-3")}>
          {nav.filter((n) => n.key !== "settings").map((item) => {
            const active = isActive(item.path);
            return (
              <Link
                key={item.key}
                href={href(item.path)}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "naqah-press relative flex h-[3.75rem] flex-col items-center justify-center gap-1 text-[0.72rem] transition-colors duration-[var(--duration-micro)] focus-visible:-outline-offset-2 focus-visible:rounded-lg",
                  active ? "font-semibold text-espresso" : "font-medium text-muted",
                )}
              >
                <span aria-hidden className={cn("absolute inset-x-7 top-0 h-[3px] rounded-b-full bg-brown transition-[opacity,scale] duration-[var(--duration-confirm)] ease-[var(--ease-standard)]", active ? "opacity-100" : "scale-x-0 opacity-0")} />
                <NavIcon icon={item.icon} active={active} />
                <span className="max-w-full truncate px-1">{m.common.nav[item.key]}</span>
                {item.key === "tickets" && openTasks > 0 ? (
                  <span className="ltr-nums absolute top-2 start-1/2 ms-2.5 min-w-4 rounded-full bg-brown px-1 text-center text-[0.65rem] font-bold leading-4 text-cream">
                    {openTasks}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/**
 * Every record in this browser workspace is simulated (sample farm or Call Lab runs); real
 * calls don't reach it yet. One bar, identical on every dashboard page, so no one mistakes it for
 * live data. The Call Lab remains reachable on narrow screens and from the bar on wider screens.
 */
function DemoNotice({ showSimulate, labHref, setUpHref }: { showSimulate: boolean; labHref: string; setUpHref: string }) {
  const { m } = useI18n();
  return (
    <div role="note" className="hidden bg-cream sm:block">
      <div className="mx-auto flex min-h-11 max-w-6xl items-center gap-2 px-4 text-sm sm:px-6 lg:px-10">
        <Flask size={16} className="shrink-0 text-brown" aria-hidden />
        <span className="shrink-0 font-semibold text-brown">{m.common.demo.label}</span>
        <span aria-hidden className="text-muted">·</span>
        <span className="min-w-0 truncate text-muted xl:hidden">{m.common.demo.noticeShort}</span>
        <span className="hidden min-w-0 truncate text-muted xl:inline">{m.common.demo.notice}</span>
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <DemoClock />
          {showSimulate ? (
            <Link href={labHref} prefetch={false} className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap font-semibold text-brown underline decoration-stone underline-offset-4 hover:decoration-brown focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown">
              {m.common.demo.simulateCall}
              <PhoneOutgoing size={14} aria-hidden />
            </Link>
          ) : null}
          <Link href={setUpHref} prefetch={false} className="ms-2 inline-flex min-h-11 items-center whitespace-nowrap font-semibold text-espresso underline decoration-stone underline-offset-4 hover:decoration-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown">
            {m.common.demo.setUp}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Shows the workspace clock (Riyadh) — it can be moved forward in the Call Lab. */
export function DemoClock() {
  const { m, fmt } = useI18n();
  const now = useNow();
  return (
    <div className="px-2" title={m.common.demo.clockHint}>
      <span className="ltr-nums text-sm tabular-nums text-muted">
        <span className="hidden sm:inline">{fmt.dateTime(now, { hour: "numeric", minute: "2-digit", weekday: "short", day: undefined, month: undefined })}</span>
        <span className="sm:hidden">{fmt.time(now)}</span>
      </span>
    </div>
  );
}
