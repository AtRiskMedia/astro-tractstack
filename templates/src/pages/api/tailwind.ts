import type { APIRoute } from '@/types/astro';
import { createTailwindcss } from '@mhsdesign/jit-browser-tailwindcss';
import fs from 'node:fs/promises';
import path from 'node:path';

// Builds the live frontend CSS from the stored panes alone (plus the whitelist). The
// save calls it after its panes are stored, so nothing unsaved reaches live pages.
export const POST: APIRoute = async ({ request, locals }) => {
  const tenantId =
    locals.tenant?.id || import.meta.env.PUBLIC_TENANTID || 'default';
  const goBackend =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

  try {
    // Forward authentication cookies to the backend
    const cookieHeader = request.headers.get('cookie') || '';

    // Every stored pane's classes plus the whitelist (Go requires the field)
    const classesResponse = await fetch(
      `${goBackend}/api/v1/tailwind/classes`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'X-Tenant-ID': tenantId,
        },
        body: JSON.stringify({ excludePaneIds: [] }),
      }
    );

    if (!classesResponse.ok) {
      throw new Error(
        `Failed to get classes from Go backend: ${classesResponse.status}`
      );
    }

    const { classes } = await classesResponse.json();
    const allClasses: string[] = classes || [];

    // Read base tailwind config from project root
    const configPath = path.join(process.cwd(), 'tailwind.config.cjs');
    const configContent = await fs.readFile(configPath, 'utf-8');
    const baseTailwindConfig = new Function(
      'module',
      'exports',
      configContent + '; return module.exports;'
    )({ exports: {} }, {});

    // Create config with safelist
    const tailwindConfigWithSafelist = {
      ...baseTailwindConfig,
      safelist: allClasses,
    };

    // Generate CSS using JIT with safelist
    const tailwindCss = createTailwindcss({
      tailwindConfig: tailwindConfigWithSafelist,
    });

    // Use simple HTML content since safelist should handle class generation
    const htmlContent = ['<div>Using the safelist</div>'];

    const generatedCss = await tailwindCss.generateStylesFromContent(
      `@tailwind base; @tailwind utilities;`,
      htmlContent
    );

    return new Response(
      JSON.stringify({
        success: true,
        classes: allClasses.length,
        frontend: generatedCss.length,
        stylesVer: Date.now(),
        generatedCss,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Tailwind Error:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
