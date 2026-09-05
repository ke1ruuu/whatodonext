export const meta = {
  name: 'monolith-landing',
  description: 'Research modern landing page references, then build the What To Do Next landing page in the Monolith system',
  phases: [
    { title: 'Research', detail: 'three parallel sweeps of real landing pages on the web' },
    { title: 'Concept', detail: 'synthesize one committed direction and a section spec' },
    { title: 'Build', detail: 'write app/page.tsx and the CSS it needs' },
    { title: 'Verify', detail: 'adversarial craft review + build/detector check' },
  ],
}

const SHARED = `
PROJECT CONTEXT (read these files yourself, do not guess):
- Working dir: /Users/keiru/Documents/whatodonext
- \`PRODUCT.md\` — what the product actually is.
- \`app/globals.css\` — the design system, called **Monolith**. Read the :root token
  block and the utility class vocabulary in full. This is non-negotiable ground truth.
- \`AGENTS.md\` — this is Next.js 16.3.2 with breaking changes from your training data.
  Read \`node_modules/next/dist/docs/\` before writing any Next-specific code.

THE PRODUCT, PRECISELY: "What To Do Next" decomposes a goal into milestones and
tasks, then surfaces the single highest-leverage next action, plus a focus timer.
Stack: Next.js 16 App Router, React 19, Tailwind v4, Clerk auth, Neon Postgres,
lucide-react icons.

CRITICAL HONESTY CONSTRAINT: there is NO LLM and NO AI in this product. Goal
decomposition is deterministic keyword heuristics in \`lib/goalDecomposer.ts\`.
The landing page must never say "AI", "AI-powered", "intelligent", "smart AI",
"machine learning", or imply a model. Anything claiming AI is a defect.

DESIGN LAW (the user has pinned all of this across many turns):
- STRICTLY BLACK AND WHITE. No third hue anywhere. Not one accent colour, ever.
  Hierarchy comes from weight, scale, spacing, and fill opacity only.
- "Simple and minimal but modern and creative, with the reference of Apple like
  design." Apple is the reference: confident restraint, enormous type, generous
  negative space, real editorial rhythm.
- Use the existing Monolith tokens and utilities (--fg, --bg, --bg-sunken,
  --bg-elevated, --fg-secondary, --fg-tertiary, --separator, --fill, --r-*,
  --ease, --t-*, .type-display/-headline/-title/-body/-read/-label, .t-secondary,
  .t-tertiary, .hairline, .panel, .btn + variants, .kbd, .animate-*). Add new
  classes only for genuinely new landing-page structures, in the same commented
  style as the rest of globals.css, appended in a clearly labelled section.
- Both light and dark must be correct. Tailwind's \`dark:\` variant is bound to the
  \`.dark\` class via @custom-variant — prefer tokens over dark: variants.

HARD BANS (automatic failure):
- No kicker/eyebrow line above a heading.
- No gradient text. No glass/blur as decoration. No progress rings.
- No coloured border-left thicker than 1px.
- Icons must come from lucide-react. No emoji as UI, no hand-rolled SVG icon sets.
- No fake logos, no invented customer names, no fabricated testimonials, no made-up
  metrics ("10,000 users", "trusted by X"). This product has no customers yet.
  Social proof must be omitted entirely rather than invented.
- No stock-photo placeholders or external image URLs. A strict CSP-free build is
  fine but there are no assets on disk — compose with type, layout, and CSS only.

CRAFT FLOOR: body text contrast >= 4.5:1 and large text >= 3:1; every shadow needs
both offset and soft blur; reading measure 65-75ch; display type caps at 6rem;
letter-spacing floor -0.04em; exactly ONE authored motion moment that carries
meaning, everything else is quiet; exponential ease-out; all interactive states
(hover, focus-visible, active, disabled) covered; prefers-reduced-motion honoured.
`

const BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    references: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          url: { type: 'string' },
          whatWorks: { type: 'string', description: 'specific, concrete craft observation' },
          stealThis: { type: 'string', description: 'the one transferable move' },
        },
        required: ['name', 'whatWorks', 'stealThis'],
      },
    },
    sectionPatterns: {
      type: 'array',
      items: { type: 'string' },
      description: 'section archetypes that recur across the strongest examples, in order',
    },
    typePatterns: { type: 'array', items: { type: 'string' } },
    motionPatterns: { type: 'array', items: { type: 'string' } },
    antiPatterns: { type: 'array', items: { type: 'string' }, description: 'saturated cliches to avoid in 2026' },
  },
  required: ['references', 'sectionPatterns', 'typePatterns', 'motionPatterns', 'antiPatterns'],
}

phase('Research')

const LENSES = [
  {
    key: 'apple-tier',
    prompt: `Research how the very best software product landing pages are built RIGHT NOW (2025-2026).
Use WebSearch and WebFetch aggressively — at least 8 searches and fetch the real pages.
Study specifically: apple.com product pages, linear.app, vercel.com, stripe.com, raycast.com,
arc.net, cron/notion-calendar, framer.com, height.app, superhuman.com, things.app, bear app.
For each: how does the hero establish the product in one screen? What is the actual section
order? How large is the display type relative to the viewport? How much vertical whitespace
between sections? Where does the first CTA sit and what does it say? How do they show the
product itself (real UI screenshots, abstract composition, live demo, or nothing)?
Report concrete, transferable craft observations — measurements and structure, not vibes.`,
  },
  {
    key: 'monochrome-editorial',
    prompt: `Research landing pages and digital editorial design that are STRICTLY BLACK AND WHITE —
no accent colour at all — and still feel modern, expensive, and creative in 2026.
Use WebSearch and WebFetch aggressively — at least 8 searches, fetch real pages.
Look at: awwwards/godly/land-book monochrome collections, Swiss/International Typographic
Style applied to web, brutalist-but-refined studio sites, type foundry sites (klim, grilli,
pangram pangram, commercial type), and monochrome product sites.
The core question: WITHOUT colour, what carries hierarchy, energy, and delight? Catalogue the
specific devices — scale jumps, weight contrast, rules and hairlines, inverted (black) blocks
as punctuation, grid tension, oversized numerals, tight tracking on display sizes, generous
line-height on body, asymmetry, marquees, mono/numeric type as texture.
Report the specific mechanisms, with which reference uses each.`,
  },
  {
    key: 'category-and-proof',
    prompt: `Research landing pages for PRODUCTIVITY / task / goal / focus apps specifically
(todoist, things, sunsama, amie, akiflow, motion, reclaim, tick tick, structured, hyperfocus,
opal, one sec, streaks, momentum). Use WebSearch and WebFetch aggressively — at least 8 searches.
Answer three things concretely:
1) What is the single promise each hero leads with, and what makes the good ones specific
   rather than generic ("get more done" is generic and dead)?
2) How do they demonstrate the mechanism — the thing the product actually DOES — without a
   video or a signup? What does showing-not-telling look like in static HTML?
3) What is the saturated, exhausted, instantly-dated visual and copy vocabulary in this
   category that must be avoided in 2026? Be specific and merciless.
Also note: how do pre-launch products with no customers build credibility WITHOUT fake social
proof, fake logos, or invented metrics?`,
  },
]

const briefs = await parallel(
  LENSES.map((lens) => () =>
    agent(`${SHARED}\n\nYOUR RESEARCH ASSIGNMENT (${lens.key}):\n${lens.prompt}`, {
      label: `research:${lens.key}`,
      phase: 'Research',
      schema: BRIEF_SCHEMA,
      effort: 'high',
    })
  )
)

const goodBriefs = briefs.filter(Boolean)
log(`${goodBriefs.length}/3 research briefs returned`)

phase('Concept')

const SPEC_SCHEMA = {
  type: 'object',
  properties: {
    concept: { type: 'string', description: 'the committed direction in 2-3 sentences: what makes this page unmistakable' },
    heroHeadline: { type: 'string' },
    heroSubline: { type: 'string' },
    authoredMotionMoment: { type: 'string', description: 'the ONE motion moment, what it is and what meaning it carries' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          purpose: { type: 'string' },
          layout: { type: 'string', description: 'concrete layout: grid, alignment, type scale, spacing' },
          copy: { type: 'string', description: 'the actual final copy for this section, headline and body' },
        },
        required: ['id', 'purpose', 'layout', 'copy'],
      },
    },
    monochromeDevices: { type: 'array', items: { type: 'string' }, description: 'which specific black-and-white hierarchy devices this page uses and where' },
    rejected: { type: 'array', items: { type: 'string' }, description: 'cliches explicitly rejected and why' },
  },
  required: ['concept', 'heroHeadline', 'heroSubline', 'authoredMotionMoment', 'sections', 'monochromeDevices', 'rejected'],
}

const spec = await agent(
  `${SHARED}

You are the design director. Three researchers swept the web; their findings are below.
Read PRODUCT.md and app/globals.css yourself before deciding anything.

Commit to ONE direction for the What To Do Next landing page and specify it completely
enough that an engineer can build it without a single design decision left open.

Requirements:
- The page must lead with the product's actual distinctive claim. The product's whole point
  is that it answers ONE question — "what do I do next?" — and refuses to show you a list.
  That refusal is the interesting, ownable idea. Most competitors show you everything; this
  one shows you one thing. Build the page around that.
- Sections must earn their place. Four to six sections, not ten. A generic
  hero/features/testimonials/pricing/footer skeleton is a failure.
- Show the mechanism: goal in, one next action out. Compose it in HTML/CSS with real type —
  no screenshots exist and none may be invented.
- Exactly ONE authored motion moment. Name it, and say what meaning it carries. Everything
  else is quiet arrival at most.
- No social proof of any kind. No AI claims. Strictly black and white.
- Copy voice: plain, direct, confident, short sentences. Apple-terse, never breathless.
  No exclamation marks. Write the FINAL copy, not placeholders or descriptions of copy.
- The page ends in one action: sign up. Clerk is the auth system; routes are /sign-up and
  /sign-in, and the product itself lives at /app.

RESEARCH FINDINGS:
${JSON.stringify(goodBriefs, null, 2)}`,
  { label: 'concept', phase: 'Concept', schema: SPEC_SCHEMA, effort: 'xhigh' }
)

phase('Build')

const buildReport = await agent(
  `${SHARED}

You are implementing the landing page. The design direction is fully specified below —
follow it faithfully. Do not redesign it, do not water it down, do not substitute your own
concept. Where the spec is silent on a detail, resolve it in the spirit of the spec.

ROUTING (already handled by the main session — do not change routes, do not move files):
- The product application now lives at \`/app\`. Its files are \`app/app/page.tsx\` and
  \`app/app/new/page.tsx\`. Do not touch them.
- YOUR JOB is to create \`app/page.tsx\` as the public landing page. If a file already
  exists at that path, read it first; if it is the old application, STOP and report that
  the migration has not happened yet rather than overwriting it.
- The landing page is a marketing page: it must render for signed-out visitors. Use Clerk's
  \`<SignedIn>\` / \`<SignedOut>\` components from '@clerk/nextjs' so the header CTA reads
  "Open app" (linking to /app) when signed in and "Sign in" / "Get started" (linking to
  /sign-in and /sign-up) when signed out. Read the Clerk usage already present in
  \`app/layout.tsx\` and \`components/GoalSidebar.tsx\` to match the codebase's conventions.
- Prefer a server component if nothing needs client state; add 'use client' only if required.

WHAT TO WRITE:
1. \`app/page.tsx\` — the complete landing page. Real, final copy from the spec. Semantic
   HTML with a proper heading hierarchy (exactly one h1). Every interactive element gets
   hover, focus-visible, and active states.
2. Append a clearly labelled, commented section to \`app/globals.css\` for any new
   landing-specific classes. Match the existing comment voice exactly: explain WHY a
   decision was made, in prose, not what the CSS does. Study the existing sections first.
3. Honour prefers-reduced-motion for everything you animate, in the existing pattern.
4. Responsive from 375px to 2560px. Nothing may scroll horizontally. Wide content scrolls
   inside its own overflow container.

VERIFY YOUR OWN WORK BEFORE REPORTING:
- \`npx tsc --noEmit\` must be clean.
- \`npx next build\` must succeed.
- \`node /Users/keiru/.claude/skills/impeccable/scripts/detect.mjs --json app/page.tsx app/globals.css\`
  must return \`[]\`. Fix anything it reports and re-run until clean.
Iterate until all three pass. Do not report success unless they do.

Report concisely: the section list you built, the new CSS classes you added, the one
authored motion moment as implemented, and the exact verification output.

DESIGN SPEC TO IMPLEMENT:
${JSON.stringify(spec, null, 2)}`,
  { label: 'build:landing', phase: 'Build', effort: 'xhigh' }
)

phase('Verify')

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    passed: { type: 'boolean' },
    violations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          file: { type: 'string' },
          line: { type: 'integer' },
          problem: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['severity', 'file', 'problem', 'fix'],
      },
    },
    summary: { type: 'string' },
  },
  required: ['passed', 'violations', 'summary'],
}

const LENS_CHECKS = [
  {
    key: 'law',
    prompt: `Audit \`app/page.tsx\` and the landing section of \`app/globals.css\` for violations of
DESIGN LAW and HARD BANS above. Read both files completely, line by line. Check with real
rigour and be merciless:
- Any colour that is not black, white, or a neutral grey/alpha of them. Grep for hex codes,
  rgb(), hsl(), and Tailwind colour utilities (text-red-*, bg-blue-*, etc.). ANY hue is a blocker.
- Any AI/ML/"intelligent"/"smart" claim, or any implication of a model. Blocker.
- Any invented social proof: fake company names, testimonials, user counts, "trusted by",
  star ratings, invented metrics. Blocker.
- Kicker/eyebrow above a heading; gradient text; decorative glass or blur; progress ring;
  coloured border-left over 1px; emoji used as UI; hand-rolled icon SVGs. Each a blocker.
- More than one authored motion moment (count the distinct deliberate animations).
- Heading hierarchy: exactly one h1, no skipped levels.
Report every violation with file, line, and the specific fix.`,
  },
  {
    key: 'craft',
    prompt: `Audit \`app/page.tsx\` and the landing section of \`app/globals.css\` against the CRAFT
FLOOR above, and against responsive and state correctness. Read both files completely.
Actually compute things — do not eyeball:
- Resolve every text colour against its actual background and compute the contrast ratio.
  Do this for BOTH light and dark token sets in :root and .dark. Body under 4.5:1 or large
  text under 3:1 is a blocker. Show your numbers.
- Every shadow: does it have both an offset and a soft blur? A blur-only or spread-only
  shadow is a defect.
- Reading measure: is body copy constrained to 65-75ch? Unconstrained prose across a
  2560px viewport is a defect.
- Display type: anything over 6rem is a defect. Letter-spacing tighter than -0.04em is a defect.
- Every interactive element: are hover, focus-visible, AND active all defined? A missing
  focus-visible style is a blocker for keyboard users.
- prefers-reduced-motion: is every animation and transition you can find actually covered?
- Responsive: read the layout and identify anything that would overflow horizontally at
  375px, or fall apart between 1024px and 2560px.
Report every defect with file, line, and the specific fix.`,
  },
]

const audits = (
  await parallel(
    LENS_CHECKS.map((lens) => () =>
      agent(`${SHARED}\n\nBUILD REPORT FROM THE IMPLEMENTER:\n${buildReport}\n\nYOUR AUDIT ASSIGNMENT (${lens.key}):\n${lens.prompt}`, {
        label: `audit:${lens.key}`,
        phase: 'Verify',
        schema: VERDICT_SCHEMA,
        effort: 'high',
      })
    )
  )
).filter(Boolean)

const blockers = audits.flatMap((a) => a.violations).filter((v) => v.severity !== 'minor')
log(`audits: ${audits.filter((a) => a.passed).length}/${audits.length} clean, ${blockers.length} blocking/major findings`)

let repairReport = 'no repairs needed'
if (blockers.length > 0) {
  repairReport = await agent(
    `${SHARED}

Two auditors reviewed the landing page you are about to fix. Apply EVERY finding below to
\`app/page.tsx\` and \`app/globals.css\`. Do not redesign the page — repair it. Preserve the
concept, copy, and composition; fix the defects.

For each finding, read the actual code at that location first. If a finding is wrong — the
auditor misread the code — say so explicitly in your report with evidence, and leave the
code alone. Do not make a change you cannot justify.

After repairing, re-verify and iterate until all three pass:
- \`npx tsc --noEmit\` clean
- \`npx next build\` succeeds
- \`node /Users/keiru/.claude/skills/impeccable/scripts/detect.mjs --json app/page.tsx app/globals.css\` returns []

Report: each finding and what you did about it, then the final verification output.

FINDINGS TO REPAIR:
${JSON.stringify(blockers, null, 2)}`,
    { label: 'repair', phase: 'Verify', effort: 'xhigh' }
  )
}

return {
  concept: spec?.concept,
  headline: spec?.heroHeadline,
  authoredMotion: spec?.authoredMotionMoment,
  sections: (spec?.sections ?? []).map((s) => s.id),
  monochromeDevices: spec?.monochromeDevices,
  rejected: spec?.rejected,
  buildReport,
  auditSummaries: audits.map((a) => ({ passed: a.passed, summary: a.summary, count: a.violations.length })),
  blockersFound: blockers.length,
  repairReport,
}