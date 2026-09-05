# Aceternity UI Patterns Implementation

## Overview
This document details how Aceternity UI animation and design patterns have been integrated into What To Do Next.

## Installed Dependencies
- **framer-motion** - Professional animation library (replaced basic CSS animations)
- Follows Aceternity's approach: animate only `transform` and `opacity` for performance

## Animation System Architecture

### 1. Animation Presets (`lib/aceternity-animations.ts`)
Comprehensive set of pre-configured animation patterns:

#### Container Animations (Parent Elements)
- **containerVariants**: Staggered entrance for lists/grids
  - Stagger delay: 120ms between children
  - Used for: Goal lists, task lists, filter bars
  
- **fastContainerVariants**: Quick stagger for rapid interactions
  - Stagger delay: 80ms between children
  - Used for: Filter pill animations, quick focus transitions

#### Item Animations (Children)
- **slideUpFadeItemVariants**: Classic Aceternity entrance
  - Slides up 20px while fading in
  - Easing: Apple spring curve `[0.22, 1, 0.36, 1]`
  - Duration: 400ms
  - Used for: Task rows, goal cards, modal content

- **scaleInItemVariants**: Attention-grabbing entrance
  - Scales from 0.92 to 1 with fade
  - Premium feel for important elements
  - Used for: DynamicNextCard, focus badges

- **fadeItemVariants**: Subtle entrance
  - Only opacity change
  - Duration: 300ms
  - Used for: Secondary content, metadata

#### Gesture Animations (Hover/Tap)
- **hoverTapVariants**: Spring-based hover effects
  - Scale 1.02 on hover (spring physics)
  - Scale 0.96 on tap (quick tween)
  - Stiffness: 400, Damping: 20
  - Never hides information (accessible on touch)

- **liftOnHoverVariants**: Card lift effect
  - Translates up 4px on hover
  - Spring animation for natural feel
  - Used for: Goal cards, task cards

- **buttonPressVariants**: Button feedback
  - Scale 0.97 on tap (very subtle)
  - Prevents lag sensation
  - Used for: All interactive buttons

#### Page Transitions
- **slideInRightVariants**: Right-to-left page entrance
- **slideInLeftVariants**: Left-to-right page entrance  
- **slideDownVariants**: Top-to-bottom entrance (headers)
- **backdropVariants**: Overlay fade
- **modalVariants**: Premium modal entrance (scale + fade + slide)

### 2. Spring Configurations

Following Aceternity's spring physics philosophy:

```typescript
smoothSpring: { stiffness: 400, damping: 30, mass: 0.5 }
// For most user interactions - natural, slightly bouncy

snappySpring: { stiffness: 600, damping: 25, mass: 0.4 }
// For immediate feedback - faster response

bouncySpring: { stiffness: 300, damping: 15, mass: 0.6 }
// For special moments - playful motion
```

### 3. Easing Curves
All inspired by Apple's design language:

```typescript
spring: [0.22, 1, 0.36, 1]  // Main curve - smooth, natural
sharp: [0.4, 0, 0.2, 1]      // Quick response
gentle: [0.25, 0.46, 0.45, 0.94]  // Subtle, measured
```

## Component Integration

### DynamicNextCard
- **Import**: `motion`, `modalVariants`, animation presets
- **Animation**: Premium modal entrance with spring physics
- **Gesture**: Scale and tap feedback
- **Effect**: Feels premium, draws user attention

```typescript
<motion.div
  variants={modalVariants}
  initial="hidden"
  animate="visible"
  exit="exit"
  className="...card..."
/>
```

### Spotlight Component
New Aceternity-inspired component for visual emphasis:

**Features**:
- Mouse-following spotlight effect
- SVG-based with radial gradients
- Automatic drift animation (8s loop)
- Mouse enter/leave state management
- Perfect for drawing attention to key elements

**Usage**:
```typescript
<Spotlight 
  className="absolute inset-0"
  fill="rgba(0,0,0,0.1)"
  size={300}
  spotlightColor="rgba(0,0,0,0.08)"
/>
```

## Design Principles Applied

### 1. Performance First
- ✅ Only animate `transform` and `opacity`
- ✅ All scale/translate use `transform` property
- ✅ No animating width/height/position
- ✅ Pre-rendered shadow layers instead of animating box-shadow

### 2. Accessibility
- ✅ Hover effects don't hide information
- ✅ Interactive elements remain real buttons/links
- ✅ Focus states properly managed
- ✅ Could add `useReducedMotion` for motion preferences

### 3. Natural Motion
- ✅ Springs for user-initiated actions
- ✅ Tweens for entrances/exits
- ✅ Apple spring curve for consistency
- ✅ Subtle tap feedback (0.97 scale, not laggy)

### 4. Black & White Aesthetic
- ✅ Pure black/white only (no colors)
- ✅ Opacity-based depth (rgba with opacity)
- ✅ Glass-morphism with backdrop-blur
- ✅ High contrast for accessibility

## Animation Timing Standards

| Animation Type | Duration | Delay | Use Case |
|---|---|---|---|
| Entrance (tween) | 400ms | - | Page loads, modals |
| Entrance (spring) | 400-600ms | - | User actions |
| Exit | 200-300ms | - | Dismissals |
| Stagger | - | 120ms per item | Lists |
| Tap feedback | 100ms | - | Button presses |
| Hover | 200-300ms | - | Interactive elements |

## Next Steps for Enhancement

### Potential Additions
1. **Canvas-reveal effects** - Framer Motion with canvas rendering
2. **Parallax scrolling** - useScroll hook from Framer Motion
3. **Drag interactions** - Drag to reorder goals/tasks
4. **AnimatePresence** - Exit animations for unmounting components
5. **Shared layout animations** - Smooth transitions between views
6. **useReducedMotion** - Respect user motion preferences

### Component Opportunities
- [ ] Enhance GoalSidebar with motion stagger
- [ ] Add spotlight effect to DynamicNextCard
- [ ] Implement gesture animations on goal cards
- [ ] Add drag-to-reorder for tasks
- [ ] Page transitions with AnimatePresence

## Performance Notes

### Build Impact
- Framer Motion: ~42KB gzipped
- No impact on Core Web Vitals when used properly
- Animation GPU-accelerated in modern browsers

### Optimization Tips
1. Use `layout` prop sparingly - it's expensive
2. Prefer `transform` over layout changes
3. Use `motion.div` only where animation needed
4. Batch animations with `staggerChildren`
5. Test on throttled CPU, not high-end machines

## References
- [Aceternity UI Components](https://ui.aceternity.com)
- [Framer Motion Best Practices](https://www.framer.com/motion/)
- [Apple Design Guidelines](https://developer.apple.com/design/resources/)
