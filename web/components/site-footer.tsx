import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-white/[0.07]">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
        <div>
          <div className="display text-lg font-bold">
            TRADE<span className="text-lime-300">WARS</span>
          </div>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/45">
            Permissionless trading competitions on Cardano. Virtual portfolios,
            real CoinGecko prices, escrowed ADA prizes and deterministic
            on-chain settlement.
          </p>
        </div>
        <div>
          <p className="label">Protocol</p>
          <ul className="mt-3 space-y-2 text-sm text-white/55">
            <li><Link className="hover:text-white" href="/tournaments">Explore tournaments</Link></li>
            <li><Link className="hover:text-white" href="/fixtures">Fixtures</Link></li>
            <li><Link className="hover:text-white" href="/markets">Markets</Link></li>
            <li><Link className="hover:text-white" href="/create">Create a tournament</Link></li>
            <li><Link className="hover:text-white" href="/dashboard">Dashboard</Link></li>
          </ul>
        </div>
        <div>
          <p className="label">Build</p>
          <ul className="mt-3 space-y-2 text-sm text-white/55">
            <li><a className="hover:text-white" href="https://aiken-lang.org" target="_blank" rel="noreferrer">Aiken</a></li>
            <li><a className="hover:text-white" href="https://meshjs.dev" target="_blank" rel="noreferrer">MeshJS</a></li>
            <li><a className="hover:text-white" href="https://github.com/input-output-hk/contracts-library" target="_blank" rel="noreferrer">ContractsLibrary</a></li>
            <li><a className="hover:text-white" href="https://github.com/input-output-hk/cardano-init" target="_blank" rel="noreferrer">cardano-init</a></li>
          </ul>
        </div>
        <div>
          <p className="label">Trust model</p>
          <p className="mt-3 text-sm leading-relaxed text-white/45">
            Prize funds are locked by Aiken validators. Rankings are computed
            off-chain and attested by the tournament&apos;s settlement authority.
            The trust assumptions are documented in the repository.
          </p>
        </div>
      </div>
      <div className="border-t border-white/[0.06] px-5 py-4 text-center text-xs text-white/30">
        TradeWars · AlwaysTrue Cardano Hackathon · Built with cardano-init,
        Aiken and MeshJS
      </div>
    </footer>
  );
}
