export default function KocLoading() {
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] w-full overflow-hidden bg-[var(--app-canvas)] animate-pulse">
      {/* Left Skeleton */}
      <div className="hidden md:flex w-72 shrink-0 flex-col border-r border-[var(--app-line)] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-5 w-24 rounded bg-[var(--app-surface-subtle)]" />
          <div className="h-8 w-16 rounded-lg bg-[var(--app-surface-subtle)]" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-12 rounded-lg bg-[var(--app-surface-subtle)]" />
          ))}
        </div>
      </div>

      {/* Center Skeleton */}
      <div className="flex flex-1 flex-col min-w-0 h-full p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-[var(--app-line)] pb-4">
          <div className="space-y-2">
            <div className="h-5 w-32 rounded bg-[var(--app-surface-subtle)]" />
            <div className="h-3 w-48 rounded bg-[var(--app-surface-subtle)]" />
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-center items-center max-w-md mx-auto space-y-4 w-full">
          <div className="size-12 rounded-2xl bg-[var(--app-surface-subtle)]" />
          <div className="h-6 w-48 rounded bg-[var(--app-surface-subtle)]" />
          <div className="h-4 w-64 rounded bg-[var(--app-surface-subtle)]" />
          <div className="grid grid-cols-2 gap-3 w-full pt-4">
            <div className="h-20 rounded-xl bg-[var(--app-surface-subtle)]" />
            <div className="h-20 rounded-xl bg-[var(--app-surface-subtle)]" />
          </div>
        </div>

        <div className="h-14 rounded-2xl bg-[var(--app-surface-subtle)]" />
      </div>

      {/* Right Skeleton */}
      <div className="hidden xl:flex w-80 shrink-0 flex-col border-l border-[var(--app-line)] p-4 space-y-4">
        <div className="h-5 w-32 rounded bg-[var(--app-surface-subtle)]" />
        <div className="grid grid-cols-2 gap-2">
          <div className="h-16 rounded-xl bg-[var(--app-surface-subtle)]" />
          <div className="h-16 rounded-xl bg-[var(--app-surface-subtle)]" />
        </div>
        <div className="h-32 rounded-xl bg-[var(--app-surface-subtle)]" />
      </div>
    </div>
  );
}
