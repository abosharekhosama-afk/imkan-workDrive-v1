# IMKAN Office — accessibility & mobile editor pattern

Phase 3c (2026-12-20). Scope: the Zoho-model shell shared by
Writer/Sheet/Show, its toolbars, inspectors and dialogs, ar/en,
light/dark, laptop + phone (390px).

## Accessibility

- **Skip links**: "Skip to document" and "Skip to menu bar" (ar/en),
  visible on focus, at the start of the editor shell. Caveat measured
  2026-12-20: the global WorkDrive top bar/sidebar wraps the editor
  pages, so the very first Tab stop on the page is still the global
  chrome ("إمكان وورك درايف"), not the editor skip link. Making the
  skip link the page's first stop needs a global-layout change
  (render editor skip links before the app chrome) — not done here.
- **Landmarks & roles**: title bar header, `menubar`/`menu`/`menuitem`,
  `toolbar`, canvas `main`, inspector `aside` with label, rail `nav`,
  status bar footer, presence/save `role="status"`, Sheet grid
  `role="grid"`, mobile toolbar `role="toolbar"`, Show thumbnail strip
  `listbox`/`option`.
- **Names**: icon-only toolbar buttons carry `aria-label` (Writer/Sheet/
  Show toolbars, rail, mobile bar, dialog close × buttons, colour
  buttons); toggles carry `aria-pressed`; menus `aria-haspopup`/
  `aria-expanded`.
- **Keyboard paths**:
  - Menu bar: ←/→ (RTL-aware), Home/End, ↓ opens and focuses first item,
    ↑/↓/Home/End inside the dropdown, Esc closes and returns focus.
  - Toolbar: ←/→/Home/End roving focus between controls (text inputs are
    never hijacked).
  - Rail: ↑/↓/Home/End.
  - Inspector: Esc closes it and returns focus to the rail.
  - Dialogs: every `[role="dialog"]` inside the shell (help, sign/
    approval, conflict, per-editor page dialogs, mobile bottom sheets)
    gets `aria-modal`, initial focus, a Tab trap, Esc-to-close via the
    dialog's own close/cancel control, and focus return to the opener
    (shell dialog enhancer in `office-zoho-shell.tsx`). The shared
    `OfficeModal` (portalled) implements the same trap/Esc/return.
  - Help stays on F1 / Ctrl+/ and the title-bar/rail buttons.
- **Visible focus**: 2px accent outline on `:focus-visible` throughout
  the shell (white on the coloured title bar).
- **Contrast** (WCAG ratios computed in
  `frontend/src/office/shared/office-a11y-logic.ts`, asserted by its
  spec against the CSS values): Sheet title-bar accent `#1e9e57`
  (white text 3.45:1) → `#15803d` (5.02:1); Show `#e4572e` (3.68:1) →
  `#c2410c` (5.18:1); Writer `#2c66dd` already passed (5.18:1).
  Translucent-white save/mode labels (4.16–4.41:1) → full white.
  Light/dark chrome text and muted pairs all ≥ 4.5:1; focus rings
  ≥ 3:1 on light and dark surfaces.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` in the
  shell CSS kills animations/transitions/smooth scrolling. The legacy
  `OfficeAccessibility` component had a dead selector (rules keyed off a
  data attribute on an empty element) — fixed to a real media query.
- **Automated checks**: scripted assertions in
  `office-a11y-logic.spec.ts` (contrast pairs vs CSS, skip links/roles,
  trap/roving math, dialog labels, phone bottom-sheet + 40px rules) run
  in `npm test` and `npm run test:office`; axe-core (already present as
  a transitive dev dependency, 4.13.0) run against the editors at
  laptop/phone in the screenshot pass (mocked API, disclosed).
  Measured 2026-12-20 after fixes: Writer ar laptop and Sheet en dark
  laptop have **no critical violations**; the only serious node left is
  the global top bar's team switcher
  (`label-content-name-mismatch`, outside the editor shell). Writer en
  phone and Show ar phone have only moderate global-chrome findings
  (duplicate banner landmark from the app layout, no page `h1`,
  content outside landmarks incl. the skip links themselves). Fixes
  driven by axe in this phase: menubar `menuitem` children, duplicate
  `main` landmark removed, Sheet grid `grid`/`row`/`rowheader`/
  `columnheader`/`gridcell` semantics (319–406 critical nodes → 0),
  worksheet tablist children, Show side thumbnails as real buttons,
  presence/formula/combo dark-contrast ink, ribbon/mobile label names.
  Not a substitute for a screen-reader pass: NVDA/VoiceOver with real
  documents is still unverified.

## Mobile editor pattern (≤767px, tested 390px)

- **Bottom toolbar** (`office-mobile.tsx`): fixed, safe-area aware,
  key operations per app — Writer undo/redo/B/I/U/find/outline, Sheet
  undo/redo/format/edit-cell/find + formula bar, Show undo/redo/slides/
  notes/edit/present — plus a Tools button opening the inspector and
  Save. The shell reserves bottom padding so the status bar and canvas
  are never covered.
- **Inspector as bottom sheet**: full-width, rounded top, drag-handle
  bar, sticky header with label + 40px close button, max-height 62dvh,
  sitting above the bottom toolbar. Esc/close returns focus to the rail.
- **Show thumbnail strip**: horizontal strip above the bottom toolbar
  (numbered, titled, active slide outlined, `aria-current`), tapping a
  thumbnail switches slide; the side thumbnail rail also widens with
  ≥44px targets on phone.
- **Touch targets**: shell phone rules raise menu items, toolbar
  buttons/selects/inputs, rail buttons, title-bar controls, status-bar
  buttons and mobile-bar buttons to ≥40px (most 44–48px).
- **No horizontal overflow** at 390px in ar/en for all three editors
  (measured in the screenshot pass; Writer page canvas is clipped to the
  viewport width as before).
- Mobile panels and the bottom bar use shell colour tokens, so dark
  mode works (previously hard-coded white).

## Spellcheck dictionaries

No hunspell/system dictionary exists in the build environment
(`/usr/share/hunspell` absent, no Python/Node dictionary packages), and
third-party lexicons carry their own licences, so nothing external is
bundled. Expansion is from this repo plus authored vocabulary:

- `wordlists-repo.ts` (generated by
  `frontend/scripts/build-office-wordlists.mjs`): 1,116 English +
  3,750 Arabic words harvested from i18n messages, the help center,
  starter templates and Office UI Arabic copy.
- `EN/AR_EXTRA_WORDS` in `wordlists.ts`: authored common
  business/academic/office vocabulary.
- Totals: English base 1,440 → 3,484 unique (99,283 with morphological
  expansion incl. prefixes); Arabic base 1,223 → 4,829 unique, recognised
  with clitic prefixes/suffixes by stripping at lookup (replacing the
  old ~245k materialised expansion, which also slowed suggestions).
- Coverage probe (common office/academic words): English 138/262 →
  262/262 and Arabic 168/281 → 281/281 on the probe set — note the probe
  misses were a target of the authored expansion, so treat this as
  "the targeted vocabulary now passes", not a general lexicon claim.
  Rare/technical terms are still flagged; the UI says so and offers
  add-to-dictionary.
