"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SupportedOAuthProvider } from "@/lib/auth/oauth";

type SocialAuthButtonsProps = {
  nextPath?: string | null;
  disabled?: boolean;
  onProviderSelect?: (provider: SupportedOAuthProvider) => void;
};

type ProviderConfig = {
  id: SupportedOAuthProvider;
  name: string;
  actionText: string;
  pendingText: string;
  icon: (props: { className?: string }) => React.JSX.Element;
};

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={cn("size-4 shrink-0", className)}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
        fill="#EA4335"
      />
    </svg>
  );
}

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg
      className={cn("size-4 shrink-0", className)}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
        fill="#1877F2"
      />
    </svg>
  );
}

function AppleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={cn("size-4 shrink-0", className)}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.84c.67-.82 1.13-1.96.99-3.11-.98.04-2.17.65-2.87 1.47-.61.71-1.15 1.86-1.01 2.98 1.1.09 2.22-.52 2.89-1.34" />
    </svg>
  );
}

const PROVIDERS: readonly ProviderConfig[] = [
  {
    id: "google",
    name: "Google",
    actionText: "Google ile devam et",
    pendingText: "Google'a yönlendiriliyor...",
    icon: GoogleIcon,
  },
  {
    id: "facebook",
    name: "Facebook",
    actionText: "Facebook ile devam et",
    pendingText: "Facebook'a yönlendiriliyor...",
    icon: FacebookIcon,
  },
  {
    id: "apple",
    name: "Apple",
    actionText: "Apple ile devam et",
    pendingText: "Apple'a yönlendiriliyor...",
    icon: AppleIcon,
  },
] as const;

export function SocialAuthButtons({
  nextPath,
  disabled = false,
  onProviderSelect,
}: SocialAuthButtonsProps) {
  const [pendingProvider, setPendingProvider] = useState<SupportedOAuthProvider | null>(null);
  const [, startTransition] = useTransition();

  const handleProviderClick = (provider: SupportedOAuthProvider) => {
    if (disabled || pendingProvider) return;

    setPendingProvider(provider);
    onProviderSelect?.(provider);

    const params = new URLSearchParams();
    if (nextPath) {
      params.set("next", nextPath);
    }
    const queryString = params.toString() ? `?${params.toString()}` : "";
    const targetUrl = `/auth/oauth/${provider}${queryString}`;

    startTransition(() => {
      window.location.href = targetUrl;
    });
  };

  const isAnyPending = pendingProvider !== null;

  return (
    <div className="flex flex-col gap-2.5 w-full">
      {PROVIDERS.map((provider) => {
        const Icon = provider.icon;
        const isCurrentPending = pendingProvider === provider.id;
        const isButtonDisabled = disabled || (isAnyPending && !isCurrentPending);

        return (
          <button
            key={provider.id}
            type="button"
            onClick={() => handleProviderClick(provider.id)}
            disabled={isButtonDisabled || isCurrentPending}
            aria-label={provider.actionText}
            className={cn(
              "group relative flex h-11 w-full cursor-pointer items-center justify-center gap-3 rounded-lg border border-[var(--app-line)] bg-[var(--app-surface)] px-4 text-sm font-medium text-foreground transition-colors duration-[var(--motion-duration-fast)]",
              "hover:border-[var(--input)] hover:bg-[var(--app-hover)] hover:text-foreground",
              "active:translate-y-px focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40",
              "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
              isCurrentPending && "border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_8%,var(--app-surface))]",
            )}
          >
            {isCurrentPending ? (
              <>
                <Loader2 className="size-4 motion-safe:animate-spin text-[var(--primary)]" aria-hidden="true" />
                <span>{provider.pendingText}</span>
              </>
            ) : (
              <>
                <Icon />
                <span>{provider.actionText}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
