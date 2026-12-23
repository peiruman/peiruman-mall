export default function Loading() {
  return <div className="animate-pulse" aria-busy="true" aria-label="Carregando / 加载中">
    <div className="h-8 w-56 rounded bg-neutral-200" />
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0,1,2,3].map(i => <div key={i} className="h-28 rounded-2xl bg-neutral-200" />)}</div>
    <div className="mt-6 h-64 rounded-2xl bg-neutral-200" />
  </div>;
}
