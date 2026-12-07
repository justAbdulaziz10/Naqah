# NAQAH Premium v2 — design brief

One design direction for every page. AGENT.md §4 and its
"Design rules" still apply; this brief sharpens them.

## Direction

**Modern Saudi technology × premium minimalism × authentic desert identity.** Calm, quiet confidence: the
product reassures an owner that the ranch is looked after («اطمئنان، دون انشغال»). It is a tool used daily by
livestock owners, not a marketing toy: answers first, generous whitespace, one focal point per screen.

## System (use tokens in `src/app/globals.css`; extend, don't fork)

- **Palette.** One desert dusk from the landing to the dashboard. Colour roles stay the same on every owner page
  (tokens scoped to `.naqah-app`; onboarding and sign-in keep the milk-white tokens):
  - *Dusk* (`.naqah-dusk`) for the shell: desktop sidebar, phone top bar and tab bar, loading and empty screens.
    `.naqah-dusk-ui` swaps text and ground tokens so shared parts read correctly on it; never hard-code light text.
  - *Sand ground* (`ivory`) under *paper surfaces* (`cream`) wherever data is read and compared. Ink is `espresso`.
  - *Brown* is the primary action on paper; *gold* is the one call to action on dusk (`.naqah-dusk-cta`, dark text),
    otherwise decorative or large text only.
  - Status colours stay muted (`ok/warn/danger/info`) and never carry meaning alone.
  - The herd is drawn as small camels: the approved mark tinted by health, unnamed camels in sand, with the state
    always said in words beside it.
- **Type.** Alexandria leads Arabic, Montserrat leads Latin; numbers in Latin digits. One scale for the app:
  page title (2xl/3xl, semibold, tight leading), section heading (lg, semibold), body (base, relaxed leading,
  Arabic +0.1 line height), meta (sm, `muted`). Avoid lone last words: `text-pretty` on paragraphs and headings.
- **Space and rhythm.** 4px grid. Page gutters 20px mobile / 40px desktop; sections 32px mobile / 48px desktop;
  inside cards 20/24px. Content max width ~72rem; reading width ~40rem.
- **Surfaces.** Cards: `radius-card`, hairline `stone` border, no shadow, never nested. Overlays (sheet, dialog,
  menus) may use `shadow-lift`. The dusk field (`.naqah-dusk .naqah-estate`: warm gradient with a gold glow from the
  end edge) is reserved for the estate header, the "your ranch's week" card and the Call Lab phone header. No other
  gradients except dark scrims under text on photos.
- **Controls.** Primary = brown filled; secondary = hairline outline; tertiary = text link with underline offset.
  At most one primary per view region. 44px minimum targets. Visible focus ring (brown, 2px, offset 2px).
  Forms: label above, help below in `muted`, error in `danger` with an icon and text.
- **Icons.** Phosphor, regular weight in UI, fill only for state. Never in tinted tiles. The camel is
  `<CamelMark/>`, never an icon.
- **Imagery.** Real desert/camel photography from `public/images/landing` (credits in `asset-ledger.md`) on the
  landing and onboarding only; the app uses data visuals, not decoration. No stock illustrations, no AI art.
- **Motion.** Purposeful only: entrance fade/rise 180–260ms with `--ease-standard`, list stagger ≤ 40ms per item,
  sheet/dialog slide, state changes (saved, checked) with a short confirmation. Everything stops under
  `prefers-reduced-motion`. No perpetual loops.
- **States.** Every page has a designed empty state (one sentence + one action), a loading state
  (`role=status`, quiet skeleton or the camel), an error state (plain cause + retry), and a success confirmation
  that never claims more than the system confirmed.

## Page intents

- **Landing:** the dark night palette (`.naqah-night`); the first screen answers "what is this and why trust it"
  with ناقة herself, the camel mark standing in 3D. Rules in AGENT.md "Current landing".
- **Onboarding/auth:** few steps, one question per screen on mobile, progress always visible.
- **Overview:** keep the owner-requested call row (AGENT.md exception). Mobile order: ranch + one-sentence answer,
  call row, then *Needs your attention* before the full week strip and next-call details where possible.
- **Herd, Tasks, Calls:** same page header (title + one-sentence answer), scannable rows, filters as quiet
  segmented controls, details in sheets.
- **Call Lab:** primary call action above the fold on mobile; simulations clearly labelled.
- **Settings:** grouped, folded on mobile, every section one tap away, save state always visible.
- **Navigation:** desktop side rail, mobile bottom bar with clear active state; both identical in information.

## Quality bar

Verify on a production build (`npm run build && npx next start`) at 375×812 and 1440×900 in `/ar` and `/en`:
no horizontal scroll, no console errors, RTL mirroring correct, 44px targets, AA contrast, keyboard focus.
