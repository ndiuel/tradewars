// TradeWars off-chain library. Re-exports the framework-agnostic core so the
// package can be imported from a backend or a frontend:
//
//   import { TournamentContract } from "cardano-tournament-protocol-off-chain";
//
// Node-only helpers (env loading, mnemonic wallet, Yaci/Demeter providers) live
// behind the "/node" subpath so they never reach a browser bundle.
export * from "./contract.js";
