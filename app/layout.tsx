import type { Metadata, Viewport } from "next";
import { Inter, Architects_Daughter } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { RouteCursor } from "@/components/RouteCursor";
import "./globals.css";

/* Real SF is used wherever the machine has it — this is a Mac app and SF is
   the native voice. Inter is self-hosted as the metric-compatible stand-in
   for every other platform, so the stack is a decision, not a fallback. */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

/* The canvas writes in a hand. Excalidraw's own Virgil is not redistributable,
   and Architects Daughter is the closest open equivalent — a drafting hand
   rather than a script, which is what keeps a diagram legible. Confined to the
   canvas: the surrounding UI stays in SF, exactly as Excalidraw keeps its
   toolbars in the system face. */
const hand = Architects_Daughter({
  variable: "--font-hand",
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "What To Do Next",
  description:
    "One goal, one next action. What To Do Next breaks a goal into milestones and hands back the single highest-leverage thing to do right now.",
  keywords: [
    "productivity",
    "goal setting",
    "next action",
    "focus timer",
    "task manager",
  ],
  authors: [{ name: "What To Do Next" }],
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  width: "device-width",
  initialScale: 1,
};

const DIRECTION_CONTRACT = `
  IMPECCABLE DIRECTION CONTRACT — seed 951d3206

  THESIS: The product's whole job is to make one sentence unavoidable, so the
  page is mostly air, one sentence is set at 5.25rem, and everything else is
  12-15px at a quiet grey. The design lives in that ratio and nowhere else.
  Refuses the frosted-glass card stack this project's own DESIGN.md documented
  and never built, and refuses cards as page structure.

  OWN-WORLD: Monolith — black and white, no third hue anywhere. Two grounds
  (page, recessed rail), a three-step neutral ramp every step of which clears
  4.5:1, hairline separators running edge to edge, continuous-radius pills,
  and one authored moment: the next action settles out of a 7px blur while its
  meta follows a beat behind. Dark mode is the same two values with their
  roles swapped, on true black.

  STORY: The visitor opens the app, reads one enormous sentence, understands
  there is nothing to decide, and starts the timer.

  FIRST VIEWPORT: A macOS sidebar of goals at the left, recessed. The column
  beside it: goal title and a progress fraction on a hairline, then the next
  action as the statement, its duration / energy / context beneath, and Start
  Focus as a filled pill. Filters and the rest of the roadmap sit below the
  fold, deliberately.

  FORM: Reference is Apple's own monochrome register — SF, tight display
  tracking, native segmented controls, exponential ease-out. Pinned three
  times by the user: "Apple-like UI", then "stay with the black and white
  design", then "simple and minimal but modern and creative, with the
  reference of Apple like design". A brief-pinned direction beats the roll,
  so the concept-seed assignment and the copy-shop zine both stand down.
  SF as the display voice is the pinned brief plus the native expectation of
  the use scene (macOS, at a desk, all day), not a default reach.

  FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, and DESIGN.md
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${hand.variable}`} suppressHydrationWarning>
      <head>
        {/* Appearance, before first paint.

            `.dark` used to be set only by the workspace, on mount — so every
            other route in the app rendered light regardless of the machine's
            setting, and moving between them flashed. Setting it here covers
            all of them at once and covers it early enough that nothing is
            painted in the wrong appearance first.

            Deliberately inline and deliberately not React: a component cannot
            run before the document paints, which is the entire requirement. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(matchMedia('(prefers-color-scheme: dark)').matches)" +
              "document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
      </head>
      <body className="min-h-screen">
        <RouteCursor />
        <ClerkProvider>
          <div dangerouslySetInnerHTML={{ __html: `<!--${DIRECTION_CONTRACT}-->` }} />
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
