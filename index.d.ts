import type { TractStackConfig, AstroIntegration } from '@/types/astro';
export { checkGoBackend } from './utils/validate-config.js';
export default function tractstack(
  userConfig?: TractStackConfig
): AstroIntegration;
