import { useEffect, useState } from 'react';
import HostedButtons from '@/components/form/advanced/HostedButtons';
import { TractStackAPI } from '@/utils/api';
import { freeLine } from '@/utils/hosted';
import type { BrandConfig } from '@/types/tractstack';

// How the days of a free site stand, above every tab, for its main admin.
export default function FreeDays({ brand }: { brand: BrandConfig }) {
  const [isMain, setIsMain] = useState(false);
  const line = freeLine(brand);
  const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
  useEffect(() => {
    if (!line) return;
    new TractStackAPI(tenantId)
      .get<{ isMain?: boolean }>('/api/v1/auth/me')
      .then((me) => setIsMain(me.data?.isMain === true))
      .catch(() => {});
  }, [Boolean(line)]);
  if (!line || !isMain) return null;
  return (
    <div className="mb-4 rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-900">
      <p>{line}</p>
      <HostedButtons tenantId={tenantId} isMain offers={['starter']} />
    </div>
  );
}
