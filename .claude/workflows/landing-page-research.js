export const meta = {
  name: 'landing-page-research',
  description: 'Research 1-2 internet references for the landing page + confirm this Next.js version conventions',
  phases: [
    { title: 'Reference', detail: 'web research: monochrome / Apple-register landing pages worth stealing structure from' },
    { title: 'Ground', detail: 'read node_modules/next docs for this exact version' },
    { title: 'Synthesize', detail: 'one landing-page spec fusing reference structure with Monolith rules' },
  ],
}

const ROOT = '/Users/keiru/Documents/whatodonext'

const REF_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['candidates'],
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'url', 'whyRelevant', 'sectionSequence', 'signatureMoves', 'typography', 'motion', 'stealables', 'avoid'],
        properties: {
          name: { type: 'string' },
          url: { type: 'string' },
          whyRelevant: { type: 'string' },
          sectionSequence: { type: 'array', items: { type: 'string' } },
          signatureMoves: { type: 'array', items: { type: 'string' } },
          typography: { type: 'string' },
          motion: { type: 'string' },
          stealables: { type: 'array', items: { type: 'string' } },
          avoid: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
}

const CONTEXT = `The product is "What To Do Next" — you type one ambitious goal, an AI interview asks you a few questions, it generates a milestone roadmap with atomic tasks (each tagged with minutes / energy level / context type), and then it surfaces exactly ONE next action — the highest-scoring eligible task — and runs a focus timer on it. Its pitch: you have one goal and a hundred possible moves; this collapses them to one.

Its design system is MONOLITH: pure black and white, NO third hue anywhere. Grounds: #ffffff page / #f5f5f7 recessed, dark mode true black #000. Type is SF Pro / Inter. ONE sentence set enormous — clamp(2.75rem, 6.2vw, 5.25rem), weight 700, letter-spacing -0.042em, line-height 0.98 — against everything else at 12-15px in a quiet grey (#6e6e73 / #86868b). Hairline separators (rgba(0,0,0,0.09)) running edge to edge. Continuous-radius pills. Exponential ease-out cubic-bezier(0.16,1,0.3,1). Apple's own monochrome register. The stated thesis: "the page is mostly air, one sentence is enormous, and everything else is 12-15px at a quiet grey. The design lives in that ratio and nowhere else." Cards-as-page-structure and frosted glass are explicitly REFUSED.`

phase('Reference')

const REF_LENSES = [
  {
    key: 'apple-register',
    prompt: `Research LANDING PAGE references. ${CONTEXT}

YOUR LENS: **Apple's own marketing pages and Apple-descendant product sites.** Use WebSearch and WebFetch on real, current pages — do NOT answer from memory. Look at how Apple structures a product page (apple.com product pages, Apple Intelligence, Vision Pro, AirPods), and Apple-register product sites in that lineage: Things (culturedcode.com), Family (family.co), Notion Calendar / Cron, Bezi, Craft (craft.do), Arc (arc.net), Rewind, Amie (amie.so).

For each get CONCRETE: the actual ordered section sequence and what each section DOES; the exact typographic scale relationships; what the scroll does; what the single signature device is. Describe geometry and sequence, never vibes.

Return the 2-3 STRONGEST candidates for a monochrome single-enormous-sentence landing page. Be exhaustively specific about what could be stolen and translated into pure black and white.`,
  },
  {
    key: 'dev-tool-minimal',
    prompt: `Research LANDING PAGE references. ${CONTEXT}

YOUR LENS: **the monochrome dev-tool / AI-product landing pages that are famously well-crafted.** Use WebSearch and WebFetch on real current pages — do NOT answer from memory: linear.app, vercel.com, raycast.com, cursor.com, resend.com, clerk.com, railway.com, cal.com, superlist.com, height.app, mymind.com, attio.com, warp.dev, zed.dev, mintlify.com, liveblocks.io.

For each get CONCRETE: exact ordered section sequence and each section's JOB; how they show a product UI without a screenshot dump; how they explain "how it works"; whether they use a bento grid, a marquee, a scroll-pinned sequence, a keyboard-driven demo, or an interactive inline widget; how the final CTA and footer land.

Return the 2-3 STRONGEST candidates for a pure black-and-white page that must feel creative rather than templated. Geometry, ratios, sequence, motion — be exhaustively specific.`,
  },
  {
    key: 'editorial-creative',
    prompt: `Research LANDING PAGE references. ${CONTEXT} The brief says "simple and minimal but modern and CREATIVE."

YOUR LENS: **editorial / award-winning sites that get creative WITHOUT color.** Use WebSearch and WebFetch — do NOT answer from memory. Hunt Awwwards / Godly / Land-book / minimal.gallery / siteinspire monochrome picks. Look for type-driven editorial pages, and pages whose whole expression is scale contrast, oversized numerals, numbered sequences, grid-and-rule layout, kinetic or scroll-linked type, tables as layout, and negative space deployed as an event. Consider basement.studio, exoape, obys.agency, igloo.inc, lusion, unseen.co, refined-brutalist studio sites, and Swiss / International-style grid pages.

Extract CONCRETE devices that create drama with zero color: how scale jumps are used, how rules and numbers structure a page, how kinetic/scroll-linked type actually works, how a one-sentence hero still feels authored.

Return the 2-3 strongest. For each, be brutally concrete about what translates into a Tailwind v4 + framer-motion build that stays pure black and white and never becomes a gimmick.`,
  },
]

const GROUND_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['findings'],
  properties: {
    findings: { type: 'string', description: 'dense, code-accurate markdown quoting exact identifiers, paths, API signatures' },
    gotchas: { type: 'array', items: { type: 'string' } },
  },
}

const refsP = parallel(REF_LENSES.map(l => () =>
  agent(l.prompt, { label: `ref:${l.key}`, phase: 'Reference', schema: REF_SCHEMA })
))

const groundP = agent(`Read the bundled Next.js docs at ${ROOT}/node_modules/next/dist/docs/ . This project pins next 16.3.2, and ${ROOT}/AGENTS.md warns this is NOT the Next.js in your training data — APIs, conventions and file structure may differ. Read the docs, do not answer from memory.

I am about to write a NEW marketing landing page at ${ROOT}/app/page.tsx (that file does not currently exist; the product moved to ${ROOT}/app/app/page.tsx). It will be a mostly-static page with some client-side scroll/interaction, using framer-motion 13, lucide-react, Tailwind v4, and Clerk (@clerk/nextjs 7) for SignedIn/SignedOut/SignInButton.

Report EXACTLY what THIS version requires:
1. Defining a page in app router here — file name, default export shape, props signature (are params/searchParams Promises?), any newly required exports.
2. \`metadata\` / \`generateMetadata\` API in this version — exact shape and any deprecated fields.
3. Server vs Client Components: exact 'use client' semantics, and whether any NEW directives exist ('use cache', 'use server'). Any change in how you opt into client interactivity, and whether a Server Component page can render client children the usual way.
4. next/link, next/image, next/font conventions in this version — breaking changes, prop renames, legacyBehavior status.
5. Grep these docs for deprecation notices relevant to: pages, metadata, links, images, fonts, css, viewport, dynamic rendering, Suspense. Quote them.
6. Whether a root \`app/page.tsx\` coexisting with a nested \`app/app/page.tsx\` route has any caveat in this version.
7. Anything about CSS import/scoping expectations.

Be exhaustive and quote the docs. Accuracy over brevity — this gates whether my code compiles.`, { label: 'ground:next-docs', phase: 'Ground', schema: GROUND_SCHEMA })

const [refs, ground] = await Promise.all([refsP, groundP])
const refsOk = refs.filter(Boolean)
log(`refs: ${refsOk.length}/3 lenses, ${refsOk.flatMap(r => r.candidates || []).length} candidates`)

phase('Synthesize')

const SPEC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['chosenReferences', 'concept', 'sections', 'motionPlan', 'implementationNotes', 'risks'],
  properties: {
    chosenReferences: {
      type: 'array', minItems: 1, maxItems: 2,
      items: {
        type: 'object', additionalProperties: false,
        required: ['name', 'url', 'whatWeTake', 'whatWeReject'],
        properties: {
          name: { type: 'string' }, url: { type: 'string' },
          whatWeTake: { type: 'array', items: { type: 'string' } },
          whatWeReject: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    concept: { type: 'string', description: 'the one-paragraph authored idea — the device a visitor remembers, specific to THIS product' },
    sections: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['id', 'job', 'layout', 'copy', 'motion', 'classes'],
        properties: {
          id: { type: 'string' },
          job: { type: 'string' },
          layout: { type: 'string', description: 'concrete geometry: grid, spans, measures, clamp values, spacing' },
          copy: { type: 'string', description: 'the ACTUAL final words in the product voice' },
          motion: { type: 'string' },
          classes: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    motionPlan: { type: 'string' },
    implementationNotes: { type: 'string' },
    risks: { type: 'array', items: { type: 'string' } },
  },
}

const spec = await agent(`You are the design director for the landing page of "What To Do Next". Produce the definitive build spec.

## THE BRIEF (user, verbatim)
"Let's build the landing page for this application. Just take 1-2 references in the Internet. Again, follow the established design we do have, but implement the landing page inspired to the references you've found. Make it creative."

So: pick exactly 1-2 references. Follow the ESTABLISHED design system (non-negotiable). Be CREATIVE within it.

## THE ESTABLISHED DESIGN SYSTEM — non-negotiable
${CONTEXT}

Direction contract in ${ROOT}/app/layout.tsx, verbatim:
- THESIS: "The product's whole job is to make one sentence unavoidable, so the page is mostly air, one sentence is set at 5.25rem, and everything else is 12-15px at a quiet grey. The design lives in that ratio and nowhere else. Refuses the frosted-glass card stack this project's own DESIGN.md documented and never built, and refuses cards as page structure."
- OWN-WORLD: "Monolith — black and white, NO THIRD HUE ANYWHERE. Two grounds, a three-step neutral ramp every step of which clears 4.5:1, hairline separators running edge to edge, continuous-radius pills, and one authored moment: the next action settles out of a 7px blur while its meta follows a beat behind. Dark mode is the same two values with roles swapped, on true black."
- FORM: "Apple's own monochrome register — SF, tight display tracking, native segmented controls, exponential ease-out." Pinned by the user three times: "Apple-like UI", "stay with the black and white design", "simple and minimal but modern and creative, with the reference of Apple like design".

## EXISTING CLASS VOCABULARY (globals.css — use these, invent as little as possible)
Type: .type-display (clamp(2.75rem,6.2vw,5.25rem)/700/-0.042em/0.98), .type-headline (clamp(1.625rem,3vw,2.25rem)/650/-0.028em), .type-title (1.0625rem/600), .type-body (0.9375rem), .type-read (1.0625rem/1.65, max-width var(--measure)=68ch), .type-label (0.75rem/500, colour --fg-secondary), .type-eyebrow (0.6875rem/600/0.055em/uppercase, --fg-tertiary), .type-num (mono, tabular), .t-secondary, .t-tertiary
Line/surface: .hairline (border-bottom), .hairline-t, .hairline-r, .divider (1px full-width), .panel (elevated + separator + r-lg + shadow-1), .sunken (--bg-sunken)
Controls: .btn + .btn-primary / .btn-secondary / .btn-outline / .btn-ghost / .btn-sm, .btn-icon (2rem square), .segmented (recessed track, selection is a raised pill, uses aria-pressed / data-selected), .field, .check (data-checked), .row, .tag, .meter (3px, inner span scaleX), .kbd, .chip
Motion: .animate-settle (the authored moment: opacity 0→1, translateY 14px→0, blur 7px→0, 480ms), .animate-fade-in, .animate-entrance/.animate-slide-up-fade (rise), .animate-slide-left-fade, .animate-pop-in/.animate-scale-in, .animate-progress-grow, .stagger (children 55ms apart), .transition-smooth, .hover-lift, .active-scale. Full prefers-reduced-motion block already exists.
Tokens: --bg --bg-sunken --bg-elevated --fg --fg-secondary --fg-tertiary --separator --separator-strong --fill --fill-hover --fill-active --scrim --shadow-1/2/3 --ring --r-xs/sm/md/lg/xl/pill --gutter (clamp(1.5rem,4vw,4.5rem)) --measure (68ch) --ease --ease-soft --ease-over --t-fast(160ms) --t-base(260ms) --t-slow(480ms) --font-text --font-display --font-num

## REAL PRODUCT TRUTH (copy must be truthful — verified from source)
- Route map: \`/\` public landing (new). \`/app\` the product (Clerk-protected via proxy.ts). \`/app/new\` the AI goal interview. \`/sign-in\`, \`/sign-up\` (Clerk, forceRedirectUrl \`/app\`).
- The interview at /app/new is a real chat: one question at a time, agent turns are plain prose (no bubbles), the visitor's turns get a quiet fill. Steps: goal → why → category → target days → review. Suggested-answer chips. Optional dictation via SpeechRecognition. It generates a roadmap preview, then "Create goal" with monochrome confetti (#1d1d1f, #6e6e73, #86868b, #d2d2d7).
- computeNextAction in lib/nextActionEngine.ts is the real brain. Base score 100. Milestone order penalty −20 each; task order penalty −5 each; atomic micro-step from a breakdown +35; fits your time window +30 (exceeds it −40); matches your energy level +25 (low-energy request vs high-energy task −35); matches context +20. Prerequisites that aren't done make a task ineligible entirely. Highest score wins, and the reason is shown to the user.
- Task tags are real: estimatedMinutes; energyLevel low|medium|high; context quick_win|deep_work|creative|admin|research. Labels in lib/ui.ts: "Quick win", "Deep work", "Creative", "Admin", "Research"; "Low energy", "Medium energy", "High energy". Duration formats as "45 min" / "1 hr 15 min".
- Goal categories: tech, business, health, writing, learning, life.
- Focus mode: a real timer modal — pomodoro / stopwatch / countdown, ambient sound (none, whitenoise, rain, ocean, cafe) with volume, notes field.
- Stats are real: completed tasks, total focus minutes, streak days, goals completed.
- Shortcuts that exist: ⌘K command palette, ⌘N new goal, ⌘\\ toggle the goal rail, Esc.
- The dock is a floating vertical capsule on the RIGHT edge, inset, holding window-level controls — a deliberate signature (a top bar would spend the scarce vertical axis).
- Real app copy for voice: "Nothing left." / "Every action on this goal is done, or the filters are hiding what is left." / "Start focus" / "Mark done" / "Break it down" / "New goal" / "Steps" / "Quick win" / "Deep work".
- MUST NOT claim: team/collaboration features, integrations, mobile apps, calendar sync, offline mode, or any pricing tier.

## REFERENCE RESEARCH (3 lenses)
${JSON.stringify(refsOk, null, 2)}

## NEXT.JS 16.3.2 GROUNDING
${JSON.stringify(ground, null, 2)}

## YOUR JOB
1. Choose 1-2 references. Justify by what they let this page DO, not prestige. Name exactly what to take and what to reject.
2. Invent ONE authored device specific to this product. The pitch — "a hundred possible moves collapse to one" — is inherently visual. Exploit it. Do NOT settle for "big hero + three feature columns." The device must be buildable in Tailwind v4 + framer-motion 13 + CSS, degrade gracefully under prefers-reduced-motion, and work in both light and dark.
3. Specify every section in order: id, job, concrete geometry (real clamp values, real spans, real spacing), FINAL copy, motion, and which existing classes to use.
4. Respect the ratio thesis: mostly air; one enormous sentence; everything else small and quiet. No cards as page structure. No colour. No decorative gradients.
5. Include a real path into the product: sign in / sign up, and /app for signed-in visitors. Also a truthful nav/header and a quiet footer.
6. Be concrete enough that an engineer writes it with zero further decisions.

Think very hard. A monochrome page earns drama through SCALE, RHYTHM, RULE, NUMBER, SEQUENCE and NEGATIVE SPACE — not ornament. Aim for something a designer would screenshot.`, { label: 'spec', phase: 'Synthesize', schema: SPEC_SCHEMA, effort: 'max' })

return { spec, allCandidates: refsOk.flatMap(r => (r.candidates || []).map(c => ({ name: c.name, url: c.url }))) }
