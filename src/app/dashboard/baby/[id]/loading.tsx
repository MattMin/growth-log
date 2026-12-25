export function GrowthPlaceholder() {
  return (
    <section aria-busy="true" aria-label="正在读取成长记录" className="grid gap-4">
      <div aria-hidden="true" className="panel h-36 animate-pulse motion-reduce:animate-none" />
      <div aria-hidden="true" className="panel h-24 animate-pulse motion-reduce:animate-none" />
    </section>
  );
}

export default function BabyDetailLoading() {
  return (
    <div>
      <header className="player"><h1>成长记录</h1></header>
      <GrowthPlaceholder />
    </div>
  );
}
