export default function Loading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 animate-pulse">
      <div className="h-64 sm:h-96 bg-cream rounded-3xl" />
      <div className="mt-8 h-8 w-56 bg-gray-100 rounded-full" />
      <div className="mt-5 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="border rounded-2xl overflow-hidden">
            <div className="aspect-square bg-cream" />
            <div className="p-3 space-y-2"><div className="h-3 bg-gray-100 rounded" /><div className="h-3 w-2/3 bg-gray-100 rounded" /><div className="h-5 w-1/2 bg-gray-100 rounded" /></div>
          </div>))}
      </div>
    </div>
  );
}
