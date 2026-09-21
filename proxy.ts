import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

/* The landing page, the auth routes, and static assets are public. The product
   itself is not: /app is where a signed-in person's own goals live, so an
   unauthenticated request there is sent to sign in rather than shown an empty
   shell it has no account to fill. */
const isProtectedRoute = createRouteMatcher(['/space(.*)']);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
    '/__clerk/:path*',
  ],
};
