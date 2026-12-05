import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  bookingsActiveTabStore,
  PRODUCT_SERVICE_BOUND_FIELD,
} from '@/stores/shopify';
import ResourceForm from './controls/content/ResourceForm';
import { saveBrandConfigWithStateUpdate } from '@/utils/api/brandConfig';
import {
  getResource,
  getResourcesByCategory,
} from '@/utils/api/resourceConfig';
import {
  convertToBackendFormat,
  convertToLocalState,
} from '@/utils/api/brandHelpers';
import type {
  BrandConfig,
  BrandConfigState,
  ResourceConfig,
} from '@/types/tractstack';
import type { ResourceNode } from '@/types/compositorTypes';
import ShopifyDashboard_BookingFunnel from './shopify/ShopifyDashboard_BookingFunnel';
import ShopifyDashboard_Bookings from './shopify/ShopifyDashboard_Bookings';
import ShopifyDashboard_Services from './shopify/ShopifyDashboard_Services';
import ShopifyDashboard_Schedule from './shopify/ShopifyDashboard_Schedule';
import ShopifyDashboard_Emails from './shopify/ShopifyDashboard_Emails';

interface DashboardBookingsProps {
  brandConfig: BrandConfig;
  existingResources: ResourceNode[];
  isAdmin: boolean;
}

type MachineState = 'INIT' | 'CONFIG' | 'UPDATE' | 'READY';

const tabs = [
  { id: 'dashboards', name: 'Dashboard' },
  { id: 'bookings', name: 'Bookings' },
  { id: 'services', name: 'Services' },
  { id: 'schedule', name: 'Schedule' },
  { id: 'emails', name: 'Emails' },
];

export default function StoryKeepDashboard_Bookings({
  brandConfig,
  existingResources,
  isAdmin,
}: DashboardBookingsProps) {
  const activeTab = useStore(bookingsActiveTabStore);

  const [machineState, setMachineState] = useState<MachineState>('INIT');
  // The brand config as last saved here: Schedule saves the whole of it, so it
  // is handed the copy that holds the 'service' resource type set up below.
  const [currentBrandConfig, setCurrentBrandConfig] =
    useState<BrandConfig>(brandConfig);
  const [internalBrandConfig, setInternalBrandConfig] =
    useState<BrandConfigState | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [resources, setResources] = useState<ResourceNode[]>(existingResources);
  // The service form: a service being edited, or null for a new one.
  const [resourceForm, setResourceForm] = useState<{
    resource: ResourceConfig | null;
  } | null>(null);

  const storeEnabled = brandConfig.FEATURE_STORE === true;
  // The schedule governs what the public booking pages offer: admins only.
  const visibleTabs = isAdmin
    ? tabs
    : tabs.filter((tab) => tab.id !== 'schedule');

  useEffect(() => {
    const localState = convertToLocalState(brandConfig);
    setCurrentBrandConfig(brandConfig);
    setInternalBrandConfig(localState);
    setMachineState(localState.knownResources['service'] ? 'READY' : 'CONFIG');
  }, [brandConfig]);

  useEffect(() => {
    if (!resourceForm) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setResourceForm(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [resourceForm]);

  const refreshResources = async () => {
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    try {
      const promises = [getResourcesByCategory(tenantId, 'service')];
      if (internalBrandConfig?.knownResources['product']) {
        promises.push(getResourcesByCategory(tenantId, 'product'));
      }
      const results = await Promise.all(promises);
      const flattened = results.flat() as ResourceNode[];

      setResources((prev) => {
        const otherTypes = prev.filter(
          (r) => r.categorySlug !== 'product' && r.categorySlug !== 'service'
        );
        return [...otherTypes, ...flattened];
      });
    } catch (e) {
      console.error('Failed to refresh resources', e);
    }
  };

  const handleEditResource = async (resourceId: string) => {
    try {
      const resource = await getResource(
        window.TRACTSTACK_CONFIG?.tenantId || 'default',
        resourceId
      );
      setResourceForm({ resource });
    } catch (error) {
      console.error('Failed to load resource for editing:', error);
    }
  };

  const handleConfigContinue = async () => {
    if (!internalBrandConfig) return;
    setIsSaving(true);
    setMachineState('UPDATE');

    try {
      const updatedKnownResources = { ...internalBrandConfig.knownResources };

      updatedKnownResources['service'] = {
        gid: { type: 'string', optional: true },
        group: { type: 'string', optional: true },
        allowRemote: {
          type: 'boolean',
          optional: false,
          defaultValue: false,
        },
        remoteOnly: { type: 'boolean', optional: false, defaultValue: false },
        bookingLengthMinutes: {
          type: 'number',
          optional: false,
          minNumber: 15,
          maxNumber: 120,
          defaultValue: 15,
        },
      };
      // A product set up in the Shopify area before there were services can
      // now be bound to one.
      if (updatedKnownResources['product']) {
        updatedKnownResources['product'] = {
          ...updatedKnownResources['product'],
          serviceBound: PRODUCT_SERVICE_BOUND_FIELD,
        };
      }

      const freshConfig = await saveBrandConfigWithStateUpdate(
        window.TRACTSTACK_CONFIG?.tenantId || 'default',
        { ...internalBrandConfig, knownResources: updatedKnownResources }
      );

      setInternalBrandConfig(freshConfig);
      setCurrentBrandConfig((current) => ({
        ...current,
        ...convertToBackendFormat(freshConfig),
      }));
      setMachineState('READY');
    } catch (error) {
      console.error('Failed to configure booking resources:', error);
      setMachineState('CONFIG');
    } finally {
      setIsSaving(false);
    }
  };

  if (machineState === 'INIT') return null;

  if (machineState === 'CONFIG' || machineState === 'UPDATE') {
    return (
      <div className="mt-8 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="mb-6 border-b border-gray-100 pb-4">
          <h2 className="text-xl font-bold text-gray-900">Bookings Setup</h2>
          <p className="mt-1 text-sm text-gray-500">
            Configure how bookings work with StoryKeep content.
          </p>
        </div>

        <div className="space-y-6">
          <div className="rounded-md bg-blue-50 p-4">
            <div className="flex">
              <div className="flex-shrink-0">
                <span className="text-blue-400">ℹ️</span>
              </div>
              <div className="ml-3">
                <h3 className="text-sm font-bold text-blue-800">
                  Resource Configuration
                </h3>
                <div className="mt-2 text-sm text-blue-700">
                  <p>
                    We need to create a 'service' resource type for bookings and
                    appointments.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4">
            <button
              onClick={handleConfigContinue}
              disabled={isSaving}
              className="inline-flex items-center rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 disabled:opacity-50"
            >
              {isSaving ? 'Configuring...' : 'Continue'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <div className="mb-6 border-b border-gray-100 pb-4">
        <h2 className="text-xl font-bold text-gray-900">Bookings</h2>
        <p className="mt-1 text-sm text-gray-500">
          Manage your bookings, services and schedule.
        </p>
      </div>

      <div className="mb-8 border-b border-gray-200">
        <nav className="-mb-px flex flex-wrap gap-x-8" aria-label="Tabs">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => bookingsActiveTabStore.set(tab.id)}
              className={`whitespace-nowrap border-b-2 px-1 py-4 text-sm font-bold ${
                activeTab === tab.id
                  ? 'border-cyan-500 text-cyan-600'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
              } `}
            >
              {tab.name}
            </button>
          ))}
        </nav>
      </div>

      <div className="space-y-6">
        {activeTab === 'dashboards' && <ShopifyDashboard_BookingFunnel />}

        {activeTab === 'bookings' && (
          <ShopifyDashboard_Bookings
            existingResources={resources}
            timezone={currentBrandConfig.SCHEDULING?.timezone || ''}
            storeEnabled={storeEnabled}
            isAdmin={isAdmin}
          />
        )}

        {activeTab === 'services' && (
          <ShopifyDashboard_Services
            resources={resources}
            onEdit={handleEditResource}
            onCreate={() => setResourceForm({ resource: null })}
            onRefresh={refreshResources}
            storeEnabled={storeEnabled}
            isAdmin={isAdmin}
          />
        )}

        {activeTab === 'schedule' && isAdmin && (
          <ShopifyDashboard_Schedule
            brandConfig={currentBrandConfig}
            onBrandConfigUpdate={setCurrentBrandConfig}
          />
        )}

        {activeTab === 'emails' && (
          <ShopifyDashboard_Emails feature="bookings" />
        )}
      </div>

      {resourceForm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900 bg-opacity-50 backdrop-blur-sm">
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-lg bg-white p-6 shadow-xl">
              <ResourceForm
                resourceData={resourceForm.resource || undefined}
                fullContentMap={resources as any}
                categorySlug={resourceForm.resource?.categorySlug || 'service'}
                categorySchema={
                  internalBrandConfig?.knownResources[
                    resourceForm.resource?.categorySlug || 'service'
                  ] || {}
                }
                tenantRemoteOnly={Boolean(
                  currentBrandConfig.SCHEDULING?.remoteOnly
                )}
                isCreate={resourceForm.resource === null}
                onOpenLinkedProduct={(resourceId) => {
                  void handleEditResource(resourceId);
                }}
                onClose={(saved) => {
                  setResourceForm(null);
                  if (saved) refreshResources();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
