import { useState, useEffect } from 'react';
import TrashIcon from '@heroicons/react/24/outline/TrashIcon';
import {
  getRedirects,
  addRedirect,
  deleteRedirect,
  type Redirect,
} from '@/utils/api/redirectConfig';
import type { FullContentMapItem } from '@/types/tractstack';

interface RedirectTableProps {
  fullContentMap: FullContentMapItem[];
}

export default function RedirectTable({ fullContentMap }: RedirectTableProps) {
  const [redirects, setRedirects] = useState<Redirect[]>([]);
  const [fromSlug, setFromSlug] = useState('');
  const [toSlug, setToSlug] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);

  const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';

  const pages = fullContentMap
    .filter((item) => item.type === 'StoryFragment')
    .sort((a, b) => a.slug.localeCompare(b.slug));

  const loadRedirects = async () => {
    try {
      setRedirects(await getRedirects(tenantId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load redirects');
    }
  };

  useEffect(() => {
    loadRedirects();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setIsSaving(true);
      await addRedirect(tenantId, fromSlug, toSlug);
      setFromSlug('');
      setToSlug('');
      await loadRedirects();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add redirect');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (redirect: Redirect) => {
    if (
      !confirm(
        `Are you sure you want to delete the redirect from "/${redirect.fromSlug}"?`
      )
    ) {
      return;
    }
    setError(null);
    try {
      setIsDeleting(redirect.fromSlug);
      await deleteRedirect(tenantId, redirect.fromSlug);
      await loadRedirects();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete redirect'
      );
    } finally {
      setIsDeleting(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Redirects</h2>
        <p className="mt-1 text-sm text-gray-600">
          Old addresses that send visitors to a page with a permanent (301)
          redirect. Renaming a page adds one automatically.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="flex flex-col space-y-4 md:flex-row md:items-end md:space-x-4 md:space-y-0"
      >
        <div className="max-w-md flex-1">
          <label
            htmlFor="redirect-from"
            className="block text-sm font-bold text-gray-700"
          >
            Old path
          </label>
          <input
            id="redirect-from"
            type="text"
            placeholder="old-page-slug"
            value={fromSlug}
            onChange={(e) => setFromSlug(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
          />
        </div>
        <div className="max-w-md flex-1">
          <label
            htmlFor="redirect-to"
            className="block text-sm font-bold text-gray-700"
          >
            Target page
          </label>
          <select
            id="redirect-to"
            value={toSlug}
            onChange={(e) => setToSlug(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
          >
            <option value="">Choose a page</option>
            {pages.map((page) => (
              <option key={page.id} value={page.slug}>
                /{page.slug} ({page.title})
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={isSaving || !fromSlug.trim() || !toSlug}
          className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {isSaving ? 'Adding...' : 'Add Redirect'}
        </button>
      </form>

      {error && (
        <div className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow">
        {redirects.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <h3 className="text-sm font-bold text-gray-900">No redirects</h3>
          </div>
        ) : (
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wider text-gray-500 md:px-6">
                  Old path
                </th>
                <th className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wider text-gray-500 md:px-6">
                  Target page
                </th>
                <th className="px-3 py-3 text-right md:px-6">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {redirects.map((redirect) => (
                <tr key={redirect.fromSlug} className="hover:bg-gray-50">
                  <td className="px-3 py-4 text-sm text-gray-900 md:px-6">
                    /{redirect.fromSlug}
                  </td>
                  <td className="px-3 py-4 text-sm text-gray-900 md:px-6">
                    /{redirect.toSlug}
                  </td>
                  <td className="whitespace-nowrap px-3 py-4 text-right text-sm font-bold md:px-6">
                    <button
                      type="button"
                      onClick={() => handleDelete(redirect)}
                      disabled={isDeleting === redirect.fromSlug}
                      title="Delete redirect"
                      className="text-red-600 hover:text-red-900 disabled:opacity-50"
                    >
                      <TrashIcon className="h-5 w-5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
