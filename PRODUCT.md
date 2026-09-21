# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Existing Next.js 16.3.2 application using React 19, TypeScript, Tailwind CSS v4, and Lucide React icons.

## Users
Three audiences, and only these three: software engineers and technical creators shipping systems and side-projects; solo founders and indie hackers launching and growing a product; and computer science and technology students mastering technical subjects. All of them struggle with decision fatigue and task paralysis — they enter ambitious goals and need help breaking them into actionable, focused next steps. The app serves daily task selection and focus mode for sustained concentration. Goals outside these audiences (fitness training, creative writing, general life habits) are declined at intake rather than planned badly.

## Product Purpose
What To Do Next helps users eliminate decision fatigue by automatically decomposing goals into structured milestones and prioritized tasks. It identifies the single highest-leverage next action based on context (time available, energy level, task prerequisites) and provides a focused timer mode for deep work. Success means users ship work consistently by reducing friction between intention and action.

## Positioning
Unlike general task managers that dump all tasks on users, What To Do Next uses intelligent filtering and decomposition to surface only the single most important next action. It bridges the gap between goal setting and execution through automatic task breakdown and context-aware prioritization.

## Operating Context
Users interact with the app in three contexts:
1. **Goal Setup** - Entering ambitious goals with why statements and categories
2. **Task Selection** - Reviewing the recommended next action and choosing to execute, break down further, or filter alternatives
3. **Focus Mode** - Dedicated timer session for completing the selected task with ambient sound options and activity tracking

The app is used in short bursts (5-15 minutes) for task management and extended sessions (25-90 minutes) for deep work focus.

## Capabilities and Constraints
- Goal decomposition into milestones, every task arriving already broken into 2–4 atomic micro-steps, with an agent conversation to re-split any of them
- Context-based filtering: time available (max minutes), energy level (low/medium/high), task context (quick_win/deep_work/creative/admin/research)
- Focus mode timer with ambient sounds (whitenoise, rain, ocean, cafe)
- Persistent local storage for goals, tasks, and stats
- Keyboard shortcuts: Cmd+K for command palette, Cmd+N for new goal
- Dark mode support via system preference
- Audio feedback with mute toggle
- Export/import data as JSON

Constraints: Browser-based local storage only (no backend sync), client-side only functionality.

## Brand Commitments
- Apple-inspired minimalist aesthetic with glassmorphism, depth, and subtle motion
- Monochrome-first design with precise typographic hierarchy
- Soft, spring-like animations with cubic-bezier easing
- Professional but approachable tone in UI copy
- "Action Intelligence" positioning - the app is smart about what comes next

## Evidence on Hand
- Existing implementation in `app/page.tsx` with full feature set
- Component architecture in `components/` directory
- Style system in `app/globals.css` with CSS custom properties for theming
- Storybook-style component files ready for iteration

## Product Principles
1. **Clarity over cleverness** - The next action should be immediately obvious, not buried in patterns
2. **Progress over perfection** - Tasks decompose to atomic steps; users ship work by completing micro-actions
3. **Focus over fragmentation** - Single task focus mode eliminates context switching
4. **Adaptation over rigidity** - Filters respond to changing context (time available, energy level)

## Accessibility & Inclusion
The app should be fully navigable via keyboard, support system-wide dark mode, maintain sufficient color contrast (4.5:1 minimum for body text), and provide focus indicators. No image-based content requires alt text alternatives.
