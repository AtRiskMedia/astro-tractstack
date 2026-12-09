// utils/validate-config.ts
import type { TractStackConfig, AstroIntegrationLogger } from '@/types/astro';

export function validateConfig(
  userConfig: TractStackConfig,
  logger: AstroIntegrationLogger
): TractStackConfig {
  // Log configuration summary
  logger.info('TractStack configuration applied');

  if (userConfig.enableMultiTenant) {
    logger.info('Multi-tenant mode enabled');
  }

  if (userConfig.includeExamples) {
    logger.info('Example components will be included');
  }

  return userConfig;
}

/** Why a PUBLIC_GO_BACKEND value cannot be used, or null when it can. */
export function checkGoBackend(value: string | undefined): string | null {
  if (!value) return 'is not set';
  if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) {
    return `must be an http:// or https:// address, not "${value}"`;
  }
  if (value.endsWith('/')) return `must not end with a slash: "${value}"`;
  return null;
}

/**
 * Vite plugin: stops when PUBLIC_GO_BACKEND cannot be used. It checks the value Vite
 * resolved (.env files, mode and shell), the one that goes into the site's code.
 */
export function goBackendCheck() {
  return {
    name: 'tractstack-go-backend',
    configResolved(config: { env: Record<string, any> }) {
      const problem = checkGoBackend(config.env.PUBLIC_GO_BACKEND);
      if (problem) throw new Error(`TractStack: PUBLIC_GO_BACKEND ${problem}`);
    },
  };
}
