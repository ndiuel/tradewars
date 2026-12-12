import { BlockfrostProvider } from "@meshsdk/core";

/**
 * Build a Blockfrost-compatible provider.
 *
 * - Standard Blockfrost: pass only the project id; Mesh derives the network
 *   endpoint and adds the `project_id` header.
 * - Demeter/custom endpoint: pass the full URL plus the project id; Mesh's URL
 *   constructor does not add the header, so we add it here.
 */
export function createBlockfrostProvider(
  apiKey: string,
  endpoint?: string,
): BlockfrostProvider {
  const provider = endpoint
    ? new BlockfrostProvider(endpoint)
    : new BlockfrostProvider(apiKey);
  if (endpoint && apiKey) {
    (
      provider as unknown as {
        _axiosInstance: {
          defaults: { headers: { common: Record<string, string> } };
        };
      }
    )._axiosInstance.defaults.headers.common.project_id = apiKey;
  }
  return provider;
}
