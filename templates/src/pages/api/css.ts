import type { APIRoute } from '@/types/astro';
import { verifySandboxToken } from '@/utils/sandboxToken';
import { getTenantId } from '@/utils/tenantResolver';
import { compileCreativeCss } from '@/utils/creativeCss';
import fs from 'node:fs/promises';
import path from 'node:path';

// Go's own cap on POST /api/v1/fragments/ast-preview, where the same pane goes
// next: an image picked from disk travels in the pane's HTML until it is saved.
const MAX_BODY_BYTES = 10 * 1024 * 1024;

const jsonError = (status: number, error: string) =>
  new Response(JSON.stringify({ success: false, error }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// The compile is for a signed-in admin or editor of this tenant, as Go
// verifies the session, or for the /sandbox editor's token. The cookie is
// never decoded here.
async function mayCompile(request: Request, tenantId: string) {
  if (verifySandboxToken(request).ok) return true;

  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return false;
  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;
  try {
    const statusResponse = await fetch(`${goBackend}/api/v1/auth/status`, {
      headers: { Cookie: cookieHeader, 'X-Tenant-ID': tenantId },
    });
    if (!statusResponse.ok) return false;
    const status = await statusResponse.json();
    return status.authenticated === true;
  } catch (error) {
    console.error('CSS compile: the session check failed:', error);
    return false;
  }
}

// The request body as text, or null once it passes maxBytes.
async function readBodyText(request: Request, maxBytes: number) {
  if (Number(request.headers.get('content-length')) > maxBytes) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf-8');
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!(await mayCompile(request, getTenantId({ locals })))) {
    return jsonError(401, 'Authentication required');
  }

  const bodyText = await readBodyText(request, MAX_BODY_BYTES);
  if (bodyText === null) {
    return jsonError(413, 'Request body too large');
  }

  try {
    const { html, css: userCss } = JSON.parse(bodyText);

    const configPath = path.join(process.cwd(), 'tailwind.config.cjs');
    const configContent = await fs.readFile(configPath, 'utf-8');

    const tailwindConfig = new Function(
      'module',
      'exports',
      configContent + '; return module.exports;'
    )({ exports: {} }, {});

    const compiled = await compileCreativeCss(html, userCss, tailwindConfig);

    return new Response(
      JSON.stringify({
        success: true,
        css: compiled.css,
        viewportCss: compiled.viewportCss,
        classMap: compiled.classMap,
        ruleMap: compiled.ruleMap,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('CSS Compilation Error:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
