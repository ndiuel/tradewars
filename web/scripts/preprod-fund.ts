import { TxBuilder, output, validity } from "@meshsdk/core";

import { loadDemoContext, waitForTx, walletFor } from "./preprod-lib";

/**
 * Sends ADA from a funded Preprod demo wallet to any address.
 *   npx tsx scripts/preprod-fund.ts <address> [ada]
 */
async function main() {
  const target = process.argv[2];
  const ada = Number(process.argv[3] ?? "5000");
  if (!target || !target.startsWith("addr_test1")) {
    throw new Error("Pass a Preprod address as the first argument");
  }
  if (!Number.isFinite(ada) || ada <= 0) {
    throw new Error("Amount must be a positive number of ADA");
  }

  const context = await loadDemoContext();
  const funded: { name: string; lovelace: bigint; wallet: Awaited<ReturnType<typeof walletFor>> }[] = [];
  for (const entry of context.wallets) {
    const wallet = await walletFor(context, entry.name);
    const utxos = await context.provider.fetchAddressUTxOs(wallet.changeAddress);
    const lovelace = utxos.reduce(
      (sum, utxo) =>
        sum +
        BigInt(
          utxo.output.amount.find((asset) => asset.unit === "lovelace")?.quantity ??
            0,
        ),
      0n,
    );
    funded.push({ name: entry.name, lovelace, wallet });
  }
  funded.sort((a, b) => (b.lovelace > a.lovelace ? 1 : -1));
  const source = funded[0]!;
  console.log(
    `Source ${source.name}: ${Number(source.lovelace) / 1_000_000} tADA`,
  );

  const amount = BigInt(Math.round(ada * 1_000_000));
  if (source.lovelace < amount + 5_000_000n) {
    throw new Error("Not enough ADA in the demo wallets for this transfer");
  }

  const builder = new TxBuilder({
    network: context.network,
    provider: context.provider,
  });
  const built = await builder.build(
    [
      output({
        address: target,
        value: { lovelace: amount },
        label: "fund",
      }),
      validity({
        from: Date.now() - 180_000,
        until: Date.now() + 15 * 60_000,
      }),
    ],
    { payer: source.wallet.wallet },
  );
  await built.sign();
  await built.submit();
  console.log(`Sent ${ada} tADA -> ${target}`);
  console.log(`tx: ${built.txHash}`);
  await waitForTx(context, built.txHash);
  console.log("Confirmed on Preprod.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
