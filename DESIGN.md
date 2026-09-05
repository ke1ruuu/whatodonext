# Design System

<!-- impeccable:design-schema 1 -->

## Visual Identity: Liquid Glass Interface (Apple-inspired 2025)

The What To Do Next app uses **Liquid Glass** as its primary design material—a translucent, backdrop-blurred aesthetic inspired by Apple's iOS 26 design language. This creates depth through transparency and light refraction rather than heavy shadows or decorative elements.

## Color Palette

### Light Mode
- **Background**: `#f5f5f7` (warm off-white, Apple-standard)
- **Card Base**: `rgba(255, 255, 255, 0.7)` (white glass with 70% opacity)
- **Sidebar**: `rgba(245, 245, 247, 0.8)` (background-tinted glass)
- **Primary Text**: `#1d1d1f` (Apple gray-black)
- **Secondary Text**: `#2c2c2e` (medium gray)
- **Tertiary Text**: `#86868b` (light gray)
- **Accent**: `#007aff` (Apple blue)
- **Success**: `#30d158` (Apple green)
- **Warning**: `#ff9f0a` (Apple orange)
- **Danger**: `#ff453a` (Apple red)

### Dark Mode
- **Background**: `#000000` (pure black)
- **Card Base**: `rgba(22, 22, 24, 0.65)` (dark glass)
- **Sidebar**: `rgba(22, 22, 24, 0.75)` (darker glass)
- **Primary Text**: `#fcfcfc` (white)
- **Secondary Text**: `#e5e5e7` (light gray)
- **Tertiary Text**: `#a1a1a6` (medium gray)
- **Accent**: `#0a84ff` (Apple light blue)

## Typography

### Font Family
- **System Fonts**: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
- **Display Font** (Headings): Bricolage Grotesque (Google Fonts)
- **Body Font** (Copy): Inter (Google Fonts)

### Type Scale
- **Display**: `clamp(1.85rem, 4.5vw, 3rem)`, weight 700, tracking -0.035em, leading 1.08
- **Headline**: `clamp(1.35rem, 2.8vw, 1.85rem)`, weight 600, tracking -0.025em, leading 1.18
- **Title**: `clamp(1rem, 1.8vw, 1.25rem)`, weight 600, tracking -0.015em, leading 1.35
- **Body**: `clamp(0.85rem, 1.2vw, 0.95rem)`, weight 400, tracking -0.005em, leading 1.55
- **Label**: `clamp(0.68rem, 0.9vw, 0.75rem)`, weight 600, letter-spacing 0.05em, uppercase

All sizes use `clamp()` for fluid scaling across breakpoints. No fixed sizes; typography breathes with viewport.

## Components & Materials

### Liquid Glass Cards
- **Background**: `rgba(255, 255, 255, 0.7)` (light) / `rgba(22, 22, 24, 0.65)` (dark)
- **Backdrop Filter**: `blur(24px) saturate(180%)`
- **Border**: `1px solid rgba(255, 255, 255, 0.4)` (light) / `rgba(255, 255, 255, 0.08)` (dark)
- **Radius**: 20px (cards), 999px (pills/buttons)
- **Shadow**: Multi-layered soft shadows for subtle depth

### Spotlights (Hero Elements)
- **Backdrop Filter**: `blur(32px) saturate(200%)` (heavier blur)
- **Border**: `1px solid rgba(255, 255, 255, 0.3)`
- **Background Gradient**: Linear gradient overlay from semi-transparent white to transparent (top to bottom)
- **Used for**: Next action card, completed goals hero, empty states

### Buttons
- **Primary**: Blue (`#007aff`/`#0a84ff` dark), white text, rounded pill (999px), shadow on hover
- **Secondary**: Glass card style, border, light text, rounded pill
- **Ghost**: Transparent, text-only, rounded pill

### Interactive States
- **Hover**: Subtle transform `translateY(-1px)`, enhanced shadow, border color shift
- **Active/Focus**: Glow ring 2px solid accent, outline offset 2px
- **Disabled**: Opacity 50%, cursor not-allowed

## Spacing & Rhythm

- **Gaps**: 12px (tight), 16px (default), 20px (generous), 24px+ (section breaks)
- **Padding Cards**: 20px small, 24px medium, 32px large
- **Margins**: More space above headings than below (golden ratio)
- **Sidebar Width**: 320px (fixed on desktop, drawer on mobile)

## Motion & Animation

### Easing Functions
- **Standard**: `cubic-bezier(0.22, 1, 0.36, 1)` (spring-like ease-out, Apple style)
- **Duration**: 300-500ms for transitions, 400ms for entrance animations

### Animations
- **Fade In Slide Up**: Opacity 0→1, translateY 12px→0, blur 4px→0, duration 500ms
- **Scale In**: Opacity 0→1, scale 0.96→1, duration 350ms
- **Card Hover**: Transform translateY(-2px), box-shadow intensify
- **Button Active**: Scale 0.98 on click, release quickly

## Responsive Behavior

- **Breakpoints**: Tailwind defaults (sm: 640px, md: 768px, lg: 1024px, xl: 1280px)
- **Desktop**: Full sidebar visible, 3-column layout available
- **Tablet**: Collapsible sidebar drawer, 2-column where possible
- **Mobile**: Full-width drawer sidebar, single column, optimized touch targets

## Accessibility

- **Focus Rings**: 2px solid accent color, 2px offset
- **Contrast Ratios**: Body text ≥4.5:1, large text ≥3:1 (WCAG AA)
- **Text Selection**: Blue accent background, white text
- **Scrollbar**: Thin 6px, semi-transparent, themed to light/dark mode
- **Keyboard Navigation**: Tab through all interactive elements in logical order

## Dark Mode

- All colors shift to dark palette (documented in `:root .dark`)
- Borders use white with lower opacity instead of black
- Shadows deepen, multi-layered for edge definition
- Typography remains consistent (same scales, weights)
- Animated transitions stay smooth across theme switch

## Non-Negotiable Design Rules

1. **No decorative gradients**: All gradients serve function (glass reflection, progress indicators)
2. **No unnecessary borders**: Borders only define structure or interactive boundaries
3. **No neumorphism**: Depth comes from glass blur and shadow layering, not gradients
4. **No icon costumes**: Icons drawn from Lucide or same stroke weight/system
5. **No fake materials**: Textures and surfaces only when built with real CSS or imagery
6. **No scattered effects**: Motion is purposeful, not scattered across page
7. **No hardcoded sizes**: Typography and spacing use `clamp()` for fluidity

## Asset Provenance

### Icon Library
- **Lucide React** (MIT): All UI icons (24x24, 1.5-2px stroke)

### Fonts
- **Inter** (Google Fonts, OFL): Body and UI text
- **Bricolage Grotesque** (Google Fonts, OFL): Display/headlines

### Images
- None required for launch (text-based interface)

## Component Library

### Already Built
- Header (goal switcher, quick actions, dark mode toggle)
- DynamicNextCard (hero action spotlight, breakdown controls)
- GoalSidebar (drawer navigation, goal list with filters)
- QuickFilterBar (time/energy segmented controls)
- RoadmapTimeline (milestone and task tree view)
- FocusModeModal (timer and focus management)
- StatsModal (activity tracking and streaks)
- CommandPalette (keyboard-driven navigation)
- GoalPromptModal (AI goal decomposition entry)

### Patterns
- Glass cards with subtle borders
- Pill-shaped buttons and filters
- Stacked metric displays
- Tag and badge system
- Progress indicators with gradient fill
- Drawer sidebars with backdrop overlay

## Performance Constraints

- **Blur Effects**: GPU-accelerated with `backdrop-filter`, fallback to solid color on older browsers
- **Animations**: 300-500ms max duration, use `transform` and `opacity` only for 60fps
- **Scrollbars**: Native, styled but performant
- **No auto-layout**: All spacing intentional, no flexbox gaps spiraling

## Deviation Docs

None yet—design is committed and builds entirely with Tailwind + custom CSS. If a new surface is added, its brief documents any deviations here.


---

## Animation & Motion System (v2 - Aceternity-Inspired)

Updated to use **Framer Motion** with premium Aceternity UI patterns for sophisticated, performant animations.

### Core Motion Principles
- **Performance-First**: Only animate `transform` and `opacity` (GPU-accelerated)
- **Spring Physics**: User interactions use spring animations for natural, responsive feel
- **Apple Spring Curve**: `cubic-bezier(0.22, 1, 0.36, 1)` for smooth, premium motion
- **Staggered Sequences**: Lists animate with 120ms delays between children
- **Subtle Feedback**: Tap animations scale 0.97 (never feels like lag)
- **Accessible**: Hover effects don't hide information; touch devices never blocked by hover

### Animation Categories

#### Entrance Animations (Tweens)
Used for predictable, orchestrated animations:
- **slideUpFadeItemVariants**: 20px slide + fade (400ms, spring curve)
- **scaleInItemVariants**: Scale 0.92→1 with fade (400ms, spring curve)
- **fadeItemVariants**: Fade only (300ms, subtle)

#### Container Animations (Stagger)
Applied to parents to sequence children:
- **containerVariants**: Stagger 120ms between children, fade parent in
- **fastContainerVariants**: Stagger 80ms (for quick interactions)

#### Gesture Animations (Springs)
User-initiated interactions with natural overshoot:
- **hoverTapVariants**: Scale 1.02 on hover, 0.96 on tap (spring physics)
- **liftOnHoverVariants**: Translate up 4px on hover (spring)
- **buttonPressVariants**: Scale 0.97 on tap (subtle feedback)

#### Page & Modal Transitions
- **slideInLeftVariants** / **slideInRightVariants**: Page entrance
- **slideDownVariants**: Header/modal top entrance
- **backdropVariants**: Overlay fade
- **modalVariants**: Premium modal pop (scale + fade + slide + spring)

### Spring Configurations

```typescript
smoothSpring  // Most interactions: stiffness 400, damping 30, mass 0.5
snappySpring  // Immediate feedback: stiffness 600, damping 25, mass 0.4
bouncySpring  // Celebratory: stiffness 300, damping 15, mass 0.6
```

### Implementation Details

**Imported Library**: `framer-motion` (v11.0+)

**Preset File**: `/lib/aceternity-animations.ts`
- 30+ pre-built animation variants
- Spring configurations
- Easing curves
- Ready-to-use animation presets

**Spotlight Component**: `/components/Spotlight.tsx`
- SVG-based radial gradient effect
- Mouse-following for interactivity
- Automatic drift animation (8s loop)
- Perfect for hero sections and emphasis

### Component Animations

#### DynamicNextCard
```typescript
<motion.div
  variants={modalVariants}
  initial="hidden"
  animate="visible"
  exit="exit"
/>
```
Premium modal entrance with spring physics.

#### Goal Lists (Future)
```typescript
<motion.div variants={containerVariants} initial="hidden" animate="visible">
  {goals.map(goal => (
    <motion.div key={goal.id} variants={slideUpFadeItemVariants} />
  ))}
</motion.div>
```
Staggered list entrance with 120ms between items.

#### Interactive Elements
```typescript
<motion.button
  variants={hoverTapVariants}
  whileHover="hover"
  whileTap="tap"
/>
```
Natural spring-based interaction feedback.

### Animation Timing Standards

| Type | Duration | Delay | Trigger |
|---|---|---|---|
| Entrance (modal) | 400-600ms | - | Page/modal load |
| Entrance (list item) | 400ms | 120ms stagger | Container animation |
| Exit | 200-300ms | - | Unmount/dismiss |
| Tap feedback | 100ms | - | Button press |
| Hover | 200-300ms | - | Mouse enter |

### Performance Characteristics

- **Framer Motion Size**: ~42KB gzipped
- **GPU Acceleration**: All transform/opacity animations
- **No Layout Shift**: Uses `transform` instead of width/position changes
- **60fps Target**: Tested on mid-range hardware (throttled CPU)

### Next Enhancement Opportunities

1. **Drag-to-Reorder**: Use Framer Motion's drag handlers for tasks/goals
2. **Parallax Scrolling**: useScroll hook for viewport-based animations
3. **Canvas Effects**: Spotlight shader for cinematic hero sections
4. **AnimatePresence**: Exit animations for modals and pages
5. **Reduced Motion**: useReducedMotion hook for accessibility
6. **Shared Layouts**: Layout IDs for smooth transitions between views

### Design Philosophy

The animation system balances:
- **Premium Feel** (spring physics, staggered sequences)
- **Performance** (transform/opacity only, GPU-accelerated)
- **Accessibility** (no motion hiding content, optional reduced motion)
- **Consistency** (unified easing and timing across app)

All animations follow Apple's motion guidelines and Aceternity UI's battle-tested patterns for SaaS applications.

See `/ACETERNITY_PATTERNS.md` for detailed technical documentation.
