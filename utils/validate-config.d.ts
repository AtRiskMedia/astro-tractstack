import type { TractStackConfig, AstroIntegrationLogger } from '@/types/astro';
export declare function validateConfig(
  userConfig: TractStackConfig,
  logger: AstroIntegrationLogger
): TractStackConfig;
/** Why a PUBLIC_GO_BACKEND value cannot be used, or null when it can. */
export declare function checkGoBackend(
  value: string | undefined
): string | null;
/**
 * Vite plugin: stops when PUBLIC_GO_BACKEND cannot be used. It checks the value Vite
 * resolved (.env files, mode and shell), the one that goes into the site's code.
 */
export declare function goBackendCheck(): {
  name: string;
  configResolved(config: { env: Record<string, any> }): void;
};
