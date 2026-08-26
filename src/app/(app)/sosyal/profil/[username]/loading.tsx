export default function ProfileLoading() {
  return (
    <div className="app-page">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="skeleton h-48 rounded-2xl" />
        <div className="space-y-4">
          <div className="skeleton h-40 rounded-xl" />
          <div className="skeleton h-40 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
