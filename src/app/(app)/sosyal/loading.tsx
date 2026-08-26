export default function SocialLoading() {
  return (
    <div className="app-page">
      <div className="mx-auto grid max-w-7xl gap-6 xl:grid-cols-[minmax(0,740px)_320px]">
        <div className="space-y-4">
          <div className="skeleton h-28 rounded-xl" />
          <div className="skeleton h-40 rounded-xl" />
          <div className="skeleton h-56 rounded-xl" />
        </div>
        <div className="hidden xl:block">
          <div className="skeleton h-72 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
