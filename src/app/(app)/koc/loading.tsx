export default function KocLoading() {
  return (
    <div
      className="flex h-[calc(100dvh-4rem-4.5rem)] w-full overflow-hidden bg-[var(--app-canvas)] md:h-[calc(100dvh-4rem)]"
      role="status"
      aria-label="AI Koç yükleniyor"
    >
      {/* Left Skeleton */}
      <div className="hidden w-72 shrink-0 flex-col space-y-4 border-r border-[var(--app-line)] bg-[var(--app-surface-strong)] p-4 md:flex">
        <div className="flex items-center justify-between">
          <div className="skeleton h-5 w-24 rounded-md" />
          <div className="skeleton h-8 w-16 rounded-lg" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton h-12 rounded-lg" />
          ))}
        </div>
      </div>

      {/* Center Skeleton */}
      <div className="flex h-full min-w-0 flex-1 flex-col space-y-6 p-6">
        <div className="flex items-center justify-between border-b border-[var(--app-line)] pb-4">
          <div className="space-y-2">
            <div className="skeleton h-5 w-32 rounded-md" />
            <div className="skeleton h-3.5 w-48 rounded-md" />
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center space-y-4">
          <div className="skeleton size-12 rounded-xl" />
          <div className="skeleton h-6 w-48 rounded-md" />
          <div className="skeleton h-4 w-64 rounded-md" />
          <div className="grid w-full grid-cols-2 gap-3 pt-4">
            <div className="skeleton h-20 rounded-xl" />
            <div className="skeleton h-20 rounded-xl" />
          </div>
        </div>

        <div className="skeleton h-14 rounded-2xl" />
      </div>

      {/* Right Skeleton */}
      <div className="hidden w-80 shrink-0 flex-col space-y-4 border-l border-[var(--app-line)] bg-[var(--app-surface-strong)] p-4 xl:flex">
        <div className="skeleton h-5 w-32 rounded-md" />
        <div className="grid grid-cols-2 gap-2">
          <div className="skeleton h-16 rounded-xl" />
          <div className="skeleton h-16 rounded-xl" />
        </div>
        <div className="skeleton h-32 rounded-xl" />
      </div>
    </div>
  );
}
