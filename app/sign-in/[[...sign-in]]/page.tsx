import { SignIn } from '@clerk/nextjs';

export default function SignInPage() {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <SignIn
        forceRedirectUrl="/space"
        signUpFallbackRedirectUrl="/space"
        appearance={{
          elements: {
            rootBox: 'mx-auto',
            card: 'bg-white dark:bg-black border border-black/10 dark:border-white/10 shadow-2xl rounded-2xl',
            headerTitle: 'type-headline font-bold text-black dark:text-white',
            headerSubtitle: 'type-label text-zinc-500',
            formButtonPrimary:
              'bg-black dark:bg-white text-white dark:text-black hover:opacity-90 transition-opacity',
          },
        }}
      />
    </div>
  );
}
