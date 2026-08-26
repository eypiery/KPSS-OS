export default function DiscoverLoading() {
  return (
    <div className="app-page">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="skeleton h-20 rounded-xl" />
        <div className="skeleton h-12 rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="skeleton h-32 rounded-xl" />
          <div className="skeleton h-32 rounded-xl" />
          <div className="skeleton h-32 rounded-xl" />
        </div>
        <div className="space-y-4">
          <div className="skeleton h-44 rounded-xl" />
          <div className="skeleton h-44 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
