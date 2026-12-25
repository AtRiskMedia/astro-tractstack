import type { TractStackConfig, AstroIntegration } from '@/types/astro';
import { createResolver } from './utils/create-resolver.js';
import { goBackendCheck, validateConfig } from './utils/validate-config.js';
import { injectTemplateFiles } from './utils/inject-files.js';
import { resolve } from 'path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// For bin/create-tractstack.js, which asks for the address.
export { checkGoBackend } from './utils/validate-config.js';

// The version in this package's own package.json, read beside the built file
// (dist/index.js). '' when it cannot be read: the record then names no release.
function packageVersion(): string {
  try {
    const file = fileURLToPath(new URL('../package.json', import.meta.url));
    return String(JSON.parse(readFileSync(file, 'utf-8')).version || '');
  } catch {
    return '';
  }
}

export default function tractstack(
  userConfig: TractStackConfig = {}
): AstroIntegration {
  const { resolve: resolveTemplate } = createResolver(import.meta.url);

  return {
    name: 'astro-tractstack',
    hooks: {
      'astro:config:setup': async ({
        command,
        config,
        updateConfig,
        logger,
      }) => {
        validateConfig(userConfig, logger);

        const enableMultiTenant = userConfig.enableMultiTenant || false;

        logger.info('TractStack: Starting file injection...');
        await injectTemplateFiles(resolveTemplate, logger, {
          includeExamples: userConfig.includeExamples,
          enableMultiTenant,
        });
        logger.info('TractStack: File injection complete.');

        if (config.output !== 'server') {
          logger.error(
            'TractStack requires SSR mode. Please set output: "server" in your astro.config.mjs'
          );
          throw new Error(
            'TractStack requires SSR mode. Please set output: "server" in your astro.config.mjs'
          );
        }

        if (!config.adapter) {
          logger.error(
            'TractStack requires an SSR adapter. Please add @astrojs/node adapter to your astro.config.mjs'
          );
          throw new Error(
            'TractStack requires an SSR adapter. Please add @astrojs/node adapter to your astro.config.mjs'
          );
        }

        updateConfig({
          vite: {
            plugins:
              command === 'dev' || command === 'build'
                ? [goBackendCheck()]
                : [],
            define: {
              // The installed version of this package, whose prompts a site's
              // editor runs. The record of what made a pane keeps it
              // (templates/src/utils/compositor/paneMade.ts).
              __TRACTSTACK_RELEASE__: JSON.stringify(packageVersion()),
              // Where this site's server listens, for the blade fetch
              // (lib/codeHookHelper.ts resolveInternalSiteOrigin).
              __TRACTSTACK_SERVER_PORT__: JSON.stringify(config.server.port),
              __TRACTSTACK_SERVER_HOST__: JSON.stringify(config.server.host),
              'import.meta.env.PUBLIC_ENABLE_MULTI_TENANT': JSON.stringify(
                enableMultiTenant.toString()
              ),
            },
            resolve: {
              alias: {
                '@': resolve(process.cwd(), 'src'),
                '@/components': resolve(process.cwd(), 'src/components'),
                '@/utils': resolve(process.cwd(), 'src/utils'),
                '@/types': resolve(process.cwd(), 'src/types'),
                '@/lib': resolve(process.cwd(), 'src/lib'),
                '@/hooks': resolve(process.cwd(), 'src/hooks'),
                '@/constants': resolve(process.cwd(), 'src/constants'),
                '@/stores': resolve(process.cwd(), 'src/stores'),
                '@/layouts': resolve(process.cwd(), 'src/layouts'),
                '@/pages': resolve(process.cwd(), 'src/pages'),
              },
            },
            ssr: {
              noExternal: [
                '@ark-ui/react',
                '@heroicons/react',
                '@nanostores/react',
                'nanostores',
                'recharts',
                'd3',
                'd3-sankey',
                '@internationalized/date',
              ],
            },
            optimizeDeps: {
              include: [
                '@heroicons/react/24/outline',
                '@heroicons/react/20/solid',
                '@heroicons/react/24/solid',
                '@ark-ui/react',
                '@nanostores/react',
                'nanostores',
                'recharts',
                'd3',
                'd3-sankey',
                '@internationalized/date',
                'tus-js-client',
                '@tanstack/react-virtual',
              ],
            },
          },
        });

        logger.info('TractStack integration configured successfully!');
      },
    },
  };
}
