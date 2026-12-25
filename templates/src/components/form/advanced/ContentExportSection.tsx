import { goBackendUrl } from '@/utils/goBackend';
import { useState } from 'react';
import ArrowDownTrayIcon from '@heroicons/react/24/outline/ArrowDownTrayIcon';

export default function ContentExportSection() {
  const [isDownloading, setIsDownloading] = useState(false);

  const downloadExport = async () => {
    if (isDownloading) return;
    try {
      setIsDownloading(true);

      const config = window.TRACTSTACK_CONFIG;
      const backendUrl = goBackendUrl();
      const response = await fetch(`${backendUrl}/api/v1/config/export`, {
        method: 'GET',
        headers: {
          'X-Tenant-ID': config?.tenantId || 'default',
        },
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Download failed');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'content-export.zip';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Error downloading content export:', error);
      alert('Failed to download the content export. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="bg-white shadow md:rounded-lg">
      <div className="px-4 py-5 md:p-6">
        <h3 className="text-base font-bold leading-6 text-gray-900">
          Content Export
        </h3>
        <div className="mt-2 max-w-xl text-sm text-gray-500">
          <p>
            Download a zip of your pages, panes, menus, resources, beliefs,
            epinets, file records, redirects and brand settings as JSON. Media
            files, keys, users and visitor data are not included.
          </p>
        </div>
        <div className="mt-5">
          <button
            type="button"
            onClick={downloadExport}
            disabled={isDownloading}
            className="inline-flex items-center gap-1 rounded bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
          >
            <ArrowDownTrayIcon className="h-4 w-4" />
            {isDownloading ? 'Downloading...' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
}
