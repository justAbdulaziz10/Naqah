"use client";

import { ArrowLeft, ArrowRight, CheckCircle } from "@phosphor-icons/react";
import { Fragment, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import type { WorkspaceUpdate } from "@/components/setup";
import {
  CallStep,
  RanchStep,
  ReadyStep,
  stepNeedsFixing,
  TeamStep,
  WIZARD_STEPS,
  type WizardStepKey,
} from "@/components/setup/onboarding/WizardSteps";
import { StepHead } from "@/components/setup/onboarding/WizardParts";
import { StepDemoFill } from "@/components/setup/onboarding/StepDemoFill";
import { FinishMoment, JourneyBar, JourneyPanel } from "@/components/setup/onboarding/Journey";
import { getCallSetupGaps } from "@/components/setup/CallSetupStatus";
import { buttonClass } from "@/components/ui/Button";
import { LocaleSwitcher } from "@/components/shell/LocaleSwitcher";
import { uid } from "@/domain/id";
import type { Workspace } from "@/domain/types";
import { useI18n } from "@/i18n/client";
import { setup as setupMessages } from "@/i18n/messages/setup";
import { planSelectionResumePath } from "@/lib/account/plan-selection-paths";
import { safeReturnPath } from "@/lib/supabase/auth-input";
import { useIsAccount, useSaveStatus, useWorkspaceStore } from "@/store/workspace";
import { useOnboardingStore } from "@/store/onboarding";

/**
 * Owner onboarding: Ranch → Workers and herd → Report call → Ready. Every field saves as it is
 * typed through `update`, so leaving and coming back loses nothing. A finished farm never lands
 * here: the account boundary (or, in the demo, this page) sends it to the dashboard.
 * The step lives in the URL (`?step=2`), so refresh keeps it and the browser's Back goes one step back.
 */
export default function StartPage() {
  return <Suspense fallback={null}><Onboarding /></Suspense>;
}

function stepFromQuery(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= WIZARD_STEPS.length ? n - 1 : 0;
}

function Onboarding() {
  const router = useRouter();
  const params = useSearchParams();
  const { locale, m, href } = useI18n();
  const f = m.setup.flow;
  const account = useIsAccount();
  const hydrated = useWorkspaceStore((state) => state.hydrated);
  const workspace = useWorkspaceStore((state) => state.workspace);
  const setupDraft = useOnboardingStore((state) => state.draft);
  const setSetupDraft = useOnboardingStore((state) => state.setDraft);
  const startSetupDraft = useOnboardingStore((state) => state.start);
  const clearSetupDraft = useOnboardingStore((state) => state.clear);
  const ws = account ? workspace : setupDraft;
  const startOnboarding = useWorkspaceStore((state) => state.startOnboarding);
  const returnTo = safeReturnPath(params.get("returnTo"));
  const saveFailed = useSaveStatus((state) => state.status === "failed") && !account; // The account banner covers it.
  const step = stepFromQuery(params.get("step"));
  const [showErrors, setShowErrors] = useState(false);
  const [finishing, setFinishing] = useState(false);
  // Local demo: bumped by «تعبئة تجريبية» so the fields drop what they held locally (a half-typed herd count).
  const [fills, setFills] = useState(0);
  // Which way the last step change went, so the new step slides in from the matching side.
  const [seen, setSeen] = useState({ step, back: false });
  if (seen.step !== step) setSeen({ step, back: step < seen.step });
  const finished = account ? workspace?.setupComplete === true : !setupDraft && workspace?.setupComplete === true;
  const editing = Boolean(ws) && !finished;

  useEffect(() => {
    if (!hydrated) return;
    if (account) {
      if (!workspace) startOnboarding("basic");
      return;
    }
    if (setupDraft) return;
    if (workspace && !workspace.setupComplete) {
      setSetupDraft(workspace);
    } else if (!workspace) {
      startSetupDraft(locale, "basic");
    }
  }, [account, hydrated, locale, setSetupDraft, setupDraft, startOnboarding, startSetupDraft, workspace]);

  useEffect(() => {
    // A farm finished elsewhere goes straight on; one finished here first shows its moment (see finish()).
    // In the demo a finished ranch (usually the sample) asks first, so «جهّز عزبتك» never lands back on it.
    if (finished && !finishing && account) router.replace(planSelectionResumePath(locale, true, returnTo));
  }, [account, finished, finishing, href, locale, returnTo, router]);

  // Focus the heading once per step, not on every keystroke.
  useEffect(() => {
    if (editing) document.getElementById("current-step-title")?.focus({ preventScroll: true });
  }, [editing, step]);

  if (finishing) return <FinishMoment />;
  if (hydrated && workspace && finished && !account) {
    const sample = workspace!;
    const name = sample.settings.farm.name.trim() || m.app.overview.estateFallback;
    return (
      <div className="naqah-dusk flex min-h-dvh flex-col bg-[var(--dusk-1)] text-[var(--dusk-text)]">
        <header className="mx-auto flex w-full max-w-[44rem] items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-6">
          <Logo locale={locale} href={href("/")} tone="light" />
          <LocaleSwitcher tone="light" className="px-3" />
        </header>
        <main className="mx-auto flex w-full max-w-[44rem] flex-1 flex-col justify-center px-4 pb-16 sm:px-6">
          <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] sm:text-[2.75rem]">{f.existing.title}</h1>
          <p className="mt-4 max-w-[36rem] text-[1.0625rem] leading-relaxed text-[var(--dusk-muted)]">{f.existing.body(name)}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => {
                startSetupDraft(locale, "basic");
                router.replace(href("/start"));
              }}
              className="naqah-press naqah-dusk-cta inline-flex min-h-12 items-center justify-center rounded-full px-8 text-[1rem] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {f.existing.start}
            </button>
            <Link
              href={href("/app")}
              className="inline-flex min-h-12 items-center justify-center rounded-full px-5 text-[1rem] font-semibold text-[var(--dusk-text)] underline decoration-[var(--dusk-muted)] underline-offset-4 hover:decoration-[var(--dusk-text)]"
            >
              {f.existing.back(name)}
            </Link>
          </div>
        </main>
      </div>
    );
  }
  if (!hydrated || !ws || finished) {
    return <div role="status" className="flex min-h-dvh items-center justify-center px-6 text-center text-muted">{finished ? f.opening : f.loading}</div>;
  }

  const steps = WIZARD_STEPS;
  const current: WizardStepKey = steps[Math.min(step, steps.length - 1)];
  const isLast = step === steps.length - 1;
  const change = (update: WorkspaceUpdate) => {
    if (account) useWorkspaceStore.getState().update(update);
    else useOnboardingStore.getState().update(update);
  };

  function go(next: number) {
    const target = Math.max(0, Math.min(next, steps.length - 1));
    setShowErrors(false);
    if (target === step) return;
    const query = new URLSearchParams();
    if (target > 0) query.set("step", String(target + 1));
    if (returnTo) query.set("returnTo", returnTo);
    router.push(`${href("/start")}${query.size ? `?${query}` : ""}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function nextStep() {
    const invalid = stepNeedsFixing(current, ws!) || Boolean(document.querySelector("main [aria-invalid='true']"));
    if (invalid) {
      setShowErrors(true);
      // Centre the field so its message is not hidden behind the phone's sticky Continue bar.
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLElement>("main [aria-invalid='true']");
        field?.focus({ preventScroll: true });
        field?.scrollIntoView({ block: "center" });
      });
      return;
    }
    go(step + 1);
  }

  function finish() {
    // The step list lets an owner jump ahead; the ranch name is still required.
    const missing = steps.findIndex((key) => stepNeedsFixing(key, ws!));
    if (missing >= 0) {
      go(missing);
      requestAnimationFrame(() => setShowErrors(true));
      return;
    }
    setFinishing(true);
    const complete = (latest: Workspace): Workspace => ({
      ...latest,
      setupComplete: true,
      ownerSetupCompleted: true,
      events: [...latest.events, {
        id: uid("evt"),
        at: new Date().toISOString(),
        tone: "success",
        text: { ar: setupMessages.ar.flow.setupEvent, en: setupMessages.en.flow.setupEvent },
      }],
    });
    if (account) {
      useWorkspaceStore.getState().update(complete);
    } else {
      const latest = useOnboardingStore.getState().draft;
      if (!latest) return;
      useWorkspaceStore.getState().setWorkspace(complete(latest));
      clearSetupDraft();
    }
    // A short, calm completion moment, then the dashboard (at once with reduced motion).
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const destination = account ? planSelectionResumePath(locale, true, returnTo) : href("/app");
    window.setTimeout(() => router.replace(destination), reduced ? 0 : 1400);
  }

  const content = (() => {
    switch (current) {
      case "ranch": return <RanchStep ws={ws} onChange={change} showErrors={showErrors} />;
      case "team": return <TeamStep ws={ws} onChange={change} showErrors={showErrors} />;
      case "call": return <CallStep ws={ws} onChange={change} showErrors={showErrors} />;
      case "ready": return <ReadyStep ws={ws} onEdit={(key) => go(steps.indexOf(key))} />;
    }
  })();
  // "Ready" only when NAQAH has everything it needs to call.
  const heads = m.onboarding.flow.heads;
  // In the demo the ranch step opens with the plan cards, so its line names the plan first.
  const head = current === "ready" && getCallSetupGaps(ws).length ? heads.almost : current === "ranch" && !account ? heads.ranchDemo : heads[current];

  return (
    <div className="min-h-dvh bg-ivory lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[25rem_minmax(0,1fr)]">
      <div className="hidden lg:block">
        <JourneyPanel ws={ws} step={step} onGo={go} />
      </div>

      <div className="flex min-h-dvh flex-col">
        <header>
          {/* Phones: the dusk bar of the owner app. Wide screens: the switcher alone, beside the dusk panel. */}
          <div className="naqah-dusk lg:hidden">
            <div className="mx-auto flex w-full max-w-[44rem] items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <Logo locale={locale} href={href("/")} tone="light" />
              <LocaleSwitcher tone="light" className="px-3" />
            </div>
          </div>
          <div className="hidden justify-end px-10 py-6 lg:flex">
            <LocaleSwitcher className="px-3" />
          </div>
        </header>

        <main className="flex flex-1 flex-col">
          <JourneyBar step={step} />
          <div className="mx-auto w-full max-w-[44rem] flex-1 px-4 pb-12 pt-8 sm:px-6 sm:pt-10 lg:pt-[max(2rem,7vh)]">
          <div key={current} className={seen.back ? "naqah-step-back" : "naqah-step-in"}>
            <StepHead title={head.title} lead={head.lead} />
            <StepDemoFill step={current} onFilled={() => setFills((count) => count + 1)} />
            <Fragment key={fills}>{content}</Fragment>
          </div>
          {saveFailed ? <p className="mt-6 text-[0.975rem] leading-relaxed text-danger" role="alert">{f.notSaved}</p> : null}

          {account || isLast ? null : <p className="mt-10 text-[0.9375rem] text-muted lg:hidden">{f.demoNote}</p>}

          {/* Phones: the actions stay in thumb reach at the bottom while the step scrolls; wider screens keep them under the step. */}
          <div className="sticky bottom-0 z-20 -mx-4 mt-8 flex items-center justify-between gap-3 border-t border-stone/80 bg-ivory px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:static sm:mx-0 sm:mt-10 sm:px-0 sm:pb-0 sm:pt-6">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => go(step - 1)}
                className="naqah-press inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[1rem] font-semibold text-espresso hover:bg-espresso/5"
              >
                <ArrowLeft size={18} className="rtl:-scale-x-100" aria-hidden />
                {m.common.actions.back}
              </button>
            ) : <span />}
            <button
              type="button"
              id="step-primary"
              data-step-next={isLast ? undefined : ""}
              onClick={isLast ? finish : nextStep}
              className={buttonClass({ size: "lg", className: "naqah-press px-8 shadow-none! max-sm:flex-1" })}
            >
              {isLast ? (
                <>
                  <CheckCircle size={22} weight="fill" aria-hidden />
                  {f.openDashboard}
                </>
              ) : (
                <>
                  {m.common.actions.next}
                  <ArrowRight size={20} className="rtl:-scale-x-100" aria-hidden />
                </>
              )}
            </button>
          </div>
          </div>
        </main>
      </div>
    </div>
  );
}
