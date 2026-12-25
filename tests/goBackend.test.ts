// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { goBackendForHost, goBackendUrl } from '@/utils/goBackend';

// The tests are run from the package's folder.
const root = process.cwd();
const compiled = 'https://install.com:10001';

describe('the Go address a page hands to the browser', () => {
  it('is the compiled address on a single-tenant site, whatever the host', () => {
    expect(goBackendForHost('example.com', compiled, false)).toBe(compiled);
    expect(goBackendForHost('other.org', compiled, false)).toBe(compiled);
  });

  it("is the compiled address for the install's own domain and under it", () => {
    expect(goBackendForHost('install.com', compiled, true)).toBe(compiled);
    expect(goBackendForHost('acme.install.com', compiled, true)).toBe(compiled);
    expect(goBackendForHost('www.install.com', compiled, true)).toBe(compiled);
    expect(goBackendForHost('INSTALL.com', compiled, true)).toBe(compiled);
    expect(goBackendForHost('install.com:443', compiled, true)).toBe(compiled);
  });

  it("is a tenant's own domain with the Go port, for a page served there", () => {
    expect(goBackendForHost('customer.com', compiled, true)).toBe(
      'https://customer.com:10001'
    );
    expect(goBackendForHost('Shop.Customer.com', compiled, true)).toBe(
      'https://shop.customer.com:10001'
    );
    expect(goBackendForHost('customer.com:443', compiled, true)).toBe(
      'https://customer.com:10001'
    );
    // A name that only ends like the install's is not under it.
    expect(goBackendForHost('notinstall.com', compiled, true)).toBe(
      'https://notinstall.com:10001'
    );
  });

  it('keeps the compiled address when there is no port in it', () => {
    expect(goBackendForHost('customer.com', 'https://install.com', true)).toBe(
      'https://customer.com'
    );
  });

  it('never puts a host that is no hostname into the page', () => {
    for (const host of [
      null,
      '',
      'localhost',
      'evil.com/path',
      'evil.com" onload="x',
      'a b.com',
      'user@evil.com',
      '-bad.com',
      '<script>',
    ]) {
      expect(goBackendForHost(host, compiled, true)).toBe(compiled);
    }
    expect(goBackendForHost('customer.com', 'not an address', true)).toBe(
      'not an address'
    );
    expect(goBackendForHost('customer.com', '', true)).toBe('');
  });
});

describe('the Go address in the browser', () => {
  afterEach(() => {
    delete (window as any).TRACTSTACK_CONFIG;
  });

  it('is the one the page was given', () => {
    (window as any).TRACTSTACK_CONFIG = {
      backendUrl: 'https://customer.com:10001',
    };
    expect(goBackendUrl()).toBe('https://customer.com:10001');
  });

  it('is the compiled one when the page was given none', () => {
    const compiledHere = import.meta.env.PUBLIC_GO_BACKEND || '';
    expect(goBackendUrl()).toBe(compiledHere);
    (window as any).TRACTSTACK_CONFIG = { backendUrl: '' };
    expect(goBackendUrl()).toBe(compiledHere);
  });
});

// Everything under components/ can run in the browser. A file there that reads the
// compiled address calls the install's Go server from a page served under a tenant's own
// domain, where the tenant's session cookie is not sent. They read the helper instead.
describe('no component reads the compiled Go address', () => {
  const components = join(root, 'templates/src/components');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (/\.(tsx?|astro)$/.test(entry)) {
        files.push(path);
      }
    }
  };
  walk(components);

  it('finds the components', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('finds no read of PUBLIC_GO_BACKEND under components/', () => {
    const offenders = files
      .filter((file) =>
        /env\??\.PUBLIC_GO_BACKEND/.test(readFileSync(file, 'utf-8'))
      )
      .map((file) => relative(root, file));
    expect(offenders).toEqual([]);
  });

  it('lists the helper among the files a site gets', () => {
    const listed = readFileSync(join(root, 'utils/inject-files.ts'), 'utf-8');
    expect(listed).toContain("'src/utils/goBackend.ts'");
    expect(listed).toContain('../templates/src/utils/goBackend.ts');
  });
});
