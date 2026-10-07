---
version: 1
slug: "app-sign-in-sign-in-page-tsx"
primary_target: "app/sign-in/[[...sign-in]]/page.tsx"
related_targets: ["app/sign-up/[[...sign-up]]/page.tsx","components/auth"]
---

# Auth pages

Scope: `/sign-in` and `/sign-up` (catch-all routes, including their `sso-callback` segments) and the shared flow components under `components/auth/`. Mode: Operate.

Job: get a returning person into `/space`, or a new person into an account and then `/space`, with no Clerk-drawn UI anywhere. Both land on `/space`.

Coverage (user-confirmed): password, email code, passkey, GitHub and Google sign-in; sign-up with username, email, 15+ character password and 6-digit email verification; forgot/reset password; second-factor and new-device codes; the OAuth callback, including an OAuth sign-up that still needs a username. Smart captcha must have `#clerk-captcha` in the DOM during sign-up.

Constraints: Achromatic Precision / Monolith stays the system; no new hue; `--danger` stays reserved for destructive actions. Lucide for interface icons; provider marks are monochrome authored SVG in `currentColor`. Clerk v7 signal hooks (`useSignIn`, `useSignUp`), `HandleSSOCallback`.

Unresolved: none.

## Direction contract

THESIS: The product hands you one next action; the door does too. Every auth step is one question set at display scale with one field under it. Refuses the centered card of stacked labelled fields that Clerk and every SaaS login ship.

OWN-WORLD: Monolith as shipped: page ground, --fg ink, the three-step grey ramp, edge-to-edge hairlines, pills. The field is headline-size type on one 1.5px rule that inks to --fg on focus; codes are six underlined cells in tabular figures. Answers given so far sit in a hairline receipt on the right. No card, no hue; errors speak in --fg with an icon and a nudge.

STORY: The visitor reads one question, answers, presses Enter, and the next question rises. The bar says how many remain, the receipt says what they already said, and they land in /space.

FIRST VIEWPORT: Slim bar: wordmark left; step fraction and the sign-in/sign-up switch right. From the gutter: the question as display type (two lines at most), the underlined field at headline size, a Continue pill with an Enter hint, then a hairline and GitHub / Google / passkey as outline pills. From 1024px, the receipt column on the right, pending rows dashed.

FORM: One Question at a Time, position 1 on the ordered list; seed key f386c35e.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Signature interaction: Enter lifts the answered question out through the top of its crop, the answer settles into its receipt row out of a 7px blur, and the next question rises from below its crop. On success the sentence becomes "You're in." and the page moves to /space.
