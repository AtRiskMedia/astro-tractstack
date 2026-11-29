import { useMemo, useState, type ReactNode } from 'react';
import ArchiveBoxIcon from '@heroicons/react/24/outline/ArchiveBoxIcon';
import ArrowUpTrayIcon from '@heroicons/react/24/outline/ArrowUpTrayIcon';
import ChevronDownIcon from '@heroicons/react/24/outline/ChevronDownIcon';
import ChevronRightIcon from '@heroicons/react/24/outline/ChevronRightIcon';
import CodeBracketIcon from '@heroicons/react/24/outline/CodeBracketIcon';
import DocumentIcon from '@heroicons/react/24/outline/DocumentIcon';
import DocumentPlusIcon from '@heroicons/react/24/outline/DocumentPlusIcon';
import DocumentTextIcon from '@heroicons/react/24/outline/DocumentTextIcon';
import FolderIcon from '@heroicons/react/24/outline/FolderIcon';
import FolderPlusIcon from '@heroicons/react/24/outline/FolderPlusIcon';
import PaintBrushIcon from '@heroicons/react/24/outline/PaintBrushIcon';
import RectangleGroupIcon from '@heroicons/react/24/outline/RectangleGroupIcon';
import TrashIcon from '@heroicons/react/24/outline/TrashIcon';

export type TreeNode = {
  name: string;
  path: string;
  size: number;
  mtime: string;
  isDir: boolean;
  flag?: string;
  tooLarge?: boolean;
};

export type RegistryHook = {
  id: string;
  kind: string;
  blade: string | null;
  files: string[];
  origin: string;
};

export type RegistryRoute = {
  name: string;
  shell: string;
  view?: string;
  origin: string;
  shellMode: string;
};

export type Registry = {
  hooks: RegistryHook[];
  routes: RegistryRoute[];
  manifest?: { file: string; mode: string };
};

export type HookUsageRow = {
  paneId: string;
  paneTitle: string;
  isContextPane: boolean;
  storyFragmentId?: string;
  storyFragmentSlug?: string;
};

type Selection =
  | { kind: 'source'; path: string; tooLarge?: boolean }
  | {
      kind: 'asset';
      path: string;
      size?: number;
      mtime?: string;
      isDir: boolean;
    }
  | null;

function buildChildren(nodes: TreeNode[], parentPath: string): TreeNode[] {
  const prefix = parentPath ? parentPath + '/' : '';
  return nodes.filter((n) => {
    if (!n.path.startsWith(prefix) && parentPath !== '') return false;
    const rest = parentPath ? n.path.slice(prefix.length) : n.path;
    return rest.length > 0 && !rest.includes('/');
  });
}

function Folder({
  label,
  nodes,
  rootPrefix,
  badge,
  onOpenFile,
  onSelectDir,
  selectedDir,
  selectedFile,
  depth = 0,
  selectableDirs = false,
}: {
  label: string;
  nodes: TreeNode[];
  rootPrefix: string;
  badge?: (n: TreeNode) => string | null;
  onOpenFile: (n: TreeNode) => void;
  onSelectDir?: (path: string) => void;
  selectedDir?: string;
  selectedFile?: string | null;
  depth?: number;
  selectableDirs?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const children = useMemo(
    () => buildChildren(nodes, rootPrefix),
    [nodes, rootPrefix]
  );
  const isSelectedDir = selectableDirs && selectedDir === rootPrefix;

  return (
    <div style={{ marginLeft: depth ? 12 : 0 }}>
      <button
        type="button"
        className={`flex w-full items-center gap-1 py-0.5 text-left text-sm hover:bg-black hover:bg-opacity-5 ${
          isSelectedDir ? 'bg-black/10' : ''
        }`}
        onClick={() => {
          if (selectableDirs && onSelectDir) {
            onSelectDir(rootPrefix);
            setOpen(true);
          } else {
            setOpen((o) => !o);
          }
        }}
      >
        {open ? (
          <ChevronDownIcon className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <ChevronRightIcon className="h-3.5 w-3.5 shrink-0" />
        )}
        <FolderIcon className="h-3.5 w-3.5 shrink-0 text-black text-opacity-60" />
        <span className="font-bold">{label}</span>
      </button>
      {open &&
        children.map((n) =>
          n.isDir ? (
            <Folder
              key={n.path}
              label={n.name}
              nodes={nodes}
              rootPrefix={n.path}
              badge={badge}
              onOpenFile={onOpenFile}
              onSelectDir={onSelectDir}
              selectedDir={selectedDir}
              selectedFile={selectedFile}
              depth={depth + 1}
              selectableDirs={selectableDirs}
            />
          ) : (
            <button
              key={n.path}
              type="button"
              className={`flex w-full items-center gap-1 py-0.5 pl-4 text-left text-sm hover:bg-black hover:bg-opacity-5 ${
                selectedFile === n.path ? 'bg-black/10' : ''
              }`}
              style={{ marginLeft: 12 }}
              onClick={() => onOpenFile(n)}
            >
              <DocumentIcon className="h-3.5 w-3.5 shrink-0 text-black text-opacity-50" />
              <span className="truncate">{n.name}</span>
              {n.flag ? (
                <span className="shrink-0 text-xs text-black text-opacity-40">
                  {n.flag}
                </span>
              ) : null}
              {badge?.(n) ? (
                <span className="shrink-0 text-xs text-amber-800">
                  {badge(n)}
                </span>
              ) : null}
            </button>
          )
        )}
    </div>
  );
}

function PairOpenButton({
  label,
  path,
  icon,
  onOpen,
}: {
  label: string;
  path: string | null | undefined;
  icon: ReactNode;
  onOpen: (path: string) => void;
}) {
  const disabled = !path;
  return (
    <button
      type="button"
      disabled={disabled}
      title={path || `${label} missing`}
      className="inline-flex items-center gap-0.5 text-xs hover:underline disabled:cursor-not-allowed disabled:opacity-50"
      onClick={() => {
        if (path) onOpen(path);
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export type LatestRebuildJob = {
  status?: string;
  jobId?: string;
  builtAt?: string;
  reloadedAt?: string;
  message?: string;
} | null;

export type SiteHistoryPoint = {
  jobId: string;
  sealedAt: string;
  fileCount: number;
  totalBytes: number;
  builtAt?: string;
  status?: string;
};

export default function ExtendTree({
  showSource,
  showBuild,
  sourceBadge,
  registryBadge,
  publishAvailable,
  hasSavedSource,
  latestJob,
  onRebuild,
  stampJobId,
  siteHistoryPoints,
  onRestoreSite,
  sourceNodes,
  assetNodes,
  registry,
  onSelect,
  onUploadFiles,
  onAddHook,
  onRemoveHook,
  onAddRoute,
  onRemoveRoute,
  registryNotice,
  selectedDir,
  selectedZip,
  selectedFile,
  canDeleteAsset,
  onSelectAssetDir,
  onMkdir,
  onExpandZip,
  onDeleteAsset,
  selectedSourceDir,
  onSelectSourceDir,
  onCreateSourceFile,
  onEditCustomCss,
}: {
  showSource: boolean;
  showBuild: boolean;
  sourceBadge: (n: TreeNode) => string | null;
  registryBadge: (mtimePath: string | null | undefined) => string | null;
  publishAvailable: boolean;
  hasSavedSource: boolean;
  latestJob: LatestRebuildJob;
  onRebuild: () => void;
  stampJobId: string | null;
  siteHistoryPoints: SiteHistoryPoint[];
  onRestoreSite: (jobId: string) => void;
  sourceNodes: TreeNode[];
  assetNodes: TreeNode[];
  registry: Registry | null;
  onSelect: (sel: Selection) => void;
  onUploadFiles: (files: FileList, asDirectory: boolean) => void;
  onAddHook: (id: string, kind: 'astro' | 'astro+jsx') => void;
  onRemoveHook: (id: string) => void;
  onAddRoute: (name: string) => void;
  onRemoveRoute: (name: string) => void;
  registryNotice: string | null;
  selectedDir: string;
  selectedZip: string | null;
  selectedFile: string | null;
  canDeleteAsset: boolean;
  onSelectAssetDir: (path: string) => void;
  onMkdir: () => void;
  onExpandZip: () => void;
  onDeleteAsset: () => void;
  selectedSourceDir: string;
  onSelectSourceDir: (path: string) => void;
  onCreateSourceFile: () => void;
  onEditCustomCss: () => void;
}) {
  const [sourceOpen, setSourceOpen] = useState(false);
  const [hooksOpen, setHooksOpen] = useState(false);
  const [routesOpen, setRoutesOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [buildOpen, setBuildOpen] = useState(false);
  const [hookId, setHookId] = useState('');
  const [hookKind, setHookKind] = useState<'astro' | 'astro+jsx'>('astro');
  const [routeName, setRouteName] = useState('');

  const targetLabel = selectedDir ? `/custom/${selectedDir}` : '/custom';

  function openSourcePath(path: string) {
    onSelect({ kind: 'source', path });
  }

  return (
    <div className="border border-black/10 p-2 text-sm">
      {showSource && (
        <div className="mb-2">
          <button
            type="button"
            className="mb-1 flex w-full items-center gap-1 font-action text-base"
            onClick={() => setSourceOpen((o) => !o)}
          >
            {sourceOpen ? (
              <ChevronDownIcon className="h-4 w-4" />
            ) : (
              <ChevronRightIcon className="h-4 w-4" />
            )}{' '}
            Source
          </button>
          <p className="mb-1 text-xs text-black text-opacity-60">
            Code for codehooks, routes, the custom header and state.
          </p>
          {sourceOpen && (
            <div className="pl-2">
              {registryNotice && (
                <p className="mb-2 border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-950">
                  {registryNotice}
                </p>
              )}

              <div className="mb-2">
                <button
                  type="button"
                  className="mb-1 flex w-full items-center gap-1 font-action text-base"
                  onClick={() => setHooksOpen((o) => !o)}
                >
                  {hooksOpen ? (
                    <ChevronDownIcon className="h-4 w-4" />
                  ) : (
                    <ChevronRightIcon className="h-4 w-4" />
                  )}{' '}
                  Hooks
                </button>
                <p className="mb-1 text-xs text-black text-opacity-60">
                  Codehook blades (pane) and HeaderWidget.astro (custom header).
                </p>
                {hooksOpen && (
                  <div className="pl-2">
                    <div className="mb-2 space-y-1 border border-black/10 p-2 text-xs">
                      <div className="font-bold">Create hook</div>
                      <input
                        className="w-full border border-black border-opacity-20 px-1 py-0.5"
                        placeholder="id (a-z…)"
                        value={hookId}
                        onChange={(e) => setHookId(e.target.value)}
                      />
                      <select
                        className="w-full border border-black border-opacity-20 px-1 py-0.5"
                        value={hookKind}
                        onChange={(e) =>
                          setHookKind(e.target.value as 'astro' | 'astro+jsx')
                        }
                      >
                        <option value="astro">astro</option>
                        <option value="astro+jsx">astro+jsx</option>
                      </select>
                      <button
                        type="button"
                        className="bg-black px-2 py-0.5 text-white"
                        onClick={() => {
                          if (!hookId.trim()) return;
                          onAddHook(hookId.trim(), hookKind);
                          setHookId('');
                        }}
                      >
                        Create hook
                      </button>
                    </div>
                    {registry?.manifest && (
                      <button
                        type="button"
                        className="block w-full truncate py-0.5 text-left hover:bg-black hover:bg-opacity-5"
                        onClick={() =>
                          onSelect({
                            kind: 'source',
                            path: registry.manifest!.file,
                          })
                        }
                      >
                        codehooks.ts ({registry.manifest.mode})
                      </button>
                    )}
                    <button
                      type="button"
                      className="block w-full truncate py-0.5 text-left hover:bg-black hover:bg-opacity-5"
                      onClick={() =>
                        onSelect({
                          kind: 'source',
                          path: 'src/custom/HeaderWidget.astro',
                        })
                      }
                    >
                      HeaderWidget.astro
                    </button>
                    {(registry?.hooks || []).map((h) => (
                      <div
                        key={h.id}
                        className="flex flex-wrap items-center gap-2 py-0.5 pl-2 text-sm"
                      >
                        <span
                          className="min-w-0 flex-1 truncate font-medium"
                          title={h.kind}
                        >
                          hook:{h.id}
                        </span>
                        {registryBadge(h.blade) ? (
                          <span className="shrink-0 text-xs text-amber-800">
                            {registryBadge(h.blade)}
                          </span>
                        ) : null}
                        <PairOpenButton
                          label="blade"
                          path={h.blade}
                          icon={<CodeBracketIcon className="h-3.5 w-3.5" />}
                          onOpen={openSourcePath}
                        />
                        {(h.files?.length ? h.files : [null]).map((fp, i) => (
                          <PairOpenButton
                            key={fp || `pane-missing-${i}`}
                            label={
                              h.files?.length && h.files.length > 1
                                ? `pane ${i + 1}`
                                : 'pane'
                            }
                            path={fp}
                            icon={
                              <RectangleGroupIcon className="h-3.5 w-3.5" />
                            }
                            onOpen={openSourcePath}
                          />
                        ))}
                        <button
                          type="button"
                          className="inline-flex shrink-0 items-center gap-0.5 text-xs text-red-800 hover:underline"
                          onClick={() => onRemoveHook(h.id)}
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mb-2">
                <button
                  type="button"
                  className="mb-1 flex w-full items-center gap-1 font-action text-base"
                  onClick={() => setRoutesOpen((o) => !o)}
                >
                  {routesOpen ? (
                    <ChevronDownIcon className="h-4 w-4" />
                  ) : (
                    <ChevronRightIcon className="h-4 w-4" />
                  )}{' '}
                  Routes
                </button>
                <p className="mb-1 text-xs text-black text-opacity-60">
                  Collection routes: pages at /route/slug.
                </p>
                {routesOpen && (
                  <div className="pl-2">
                    <div className="mb-2 space-y-1 border border-black/10 p-2 text-xs">
                      <div className="font-bold">Create route</div>
                      <input
                        className="w-full border border-black border-opacity-20 px-1 py-0.5"
                        placeholder="name (a-z…)"
                        value={routeName}
                        onChange={(e) => setRouteName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="bg-black px-2 py-0.5 text-white"
                        onClick={() => {
                          if (!routeName.trim()) return;
                          onAddRoute(routeName.trim());
                          setRouteName('');
                        }}
                      >
                        Create route
                      </button>
                    </div>
                    {(registry?.routes || []).map((r) => (
                      <div
                        key={r.name}
                        className="flex flex-wrap items-center gap-2 py-0.5 pl-2 text-sm"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">
                          route:{r.name}
                        </span>
                        {registryBadge(r.shell) ? (
                          <span className="shrink-0 text-xs text-amber-800">
                            {registryBadge(r.shell)}
                          </span>
                        ) : null}
                        <PairOpenButton
                          label="blade"
                          path={r.shell}
                          icon={<CodeBracketIcon className="h-3.5 w-3.5" />}
                          onOpen={openSourcePath}
                        />
                        <PairOpenButton
                          label="page"
                          path={r.view}
                          icon={<DocumentTextIcon className="h-3.5 w-3.5" />}
                          onOpen={openSourcePath}
                        />
                        <button
                          type="button"
                          className="inline-flex shrink-0 items-center gap-0.5 text-xs text-red-800 hover:underline"
                          onClick={() => onRemoveRoute(r.name)}
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mb-2">
                <button
                  type="button"
                  className="mb-1 flex w-full items-center gap-1 font-action text-base"
                  onClick={() => setFilesOpen((o) => !o)}
                >
                  {filesOpen ? (
                    <ChevronDownIcon className="h-4 w-4" />
                  ) : (
                    <ChevronRightIcon className="h-4 w-4" />
                  )}{' '}
                  Files
                </button>
                <p className="mb-1 text-xs text-black text-opacity-60">
                  src/custom: components and state used by hooks, routes and the
                  header.
                </p>
                {filesOpen && (
                  <div className="pl-2">
                    <p className="mb-1 text-xs text-black text-opacity-60">
                      Target:{' '}
                      <span className="font-mono font-bold">
                        {selectedSourceDir || 'src/custom'}
                      </span>
                    </p>
                    <div className="mb-2 flex flex-wrap gap-1">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 bg-black/10 px-2 py-0.5 text-xs"
                        onClick={() => onCreateSourceFile()}
                      >
                        <DocumentPlusIcon className="h-3.5 w-3.5" />
                        New file
                      </button>
                    </div>
                    <Folder
                      label="src"
                      nodes={sourceNodes}
                      rootPrefix="src"
                      badge={sourceBadge}
                      selectableDirs
                      selectedDir={selectedSourceDir}
                      onSelectDir={onSelectSourceDir}
                      onOpenFile={(n) =>
                        onSelect({
                          kind: 'source',
                          path: n.path,
                          tooLarge: n.tooLarge,
                        })
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mb-2">
        <button
          type="button"
          className="mb-1 flex w-full items-center gap-1 font-action text-base"
          onClick={() => setAssetsOpen((o) => !o)}
        >
          {assetsOpen ? (
            <ChevronDownIcon className="h-4 w-4" />
          ) : (
            <ChevronRightIcon className="h-4 w-4" />
          )}{' '}
          Assets
          <span className="ml-1 text-xs font-normal text-green-800">live</span>
        </button>
        <p className="mb-1 text-xs text-black text-opacity-60">
          Custom files at /custom/, live on upload.
        </p>
        {assetsOpen && (
          <div className="pl-2">
            <p className="mb-1 text-xs text-black text-opacity-60">
              Target: <span className="font-mono font-bold">{targetLabel}</span>
              {selectedZip ? (
                <>
                  {' '}
                  · zip: <span className="font-mono">{selectedZip}</span>
                </>
              ) : null}
            </p>
            <div className="mb-2 flex flex-wrap gap-1">
              <label className="inline-flex cursor-pointer items-center gap-1 bg-black/10 px-2 py-0.5 text-xs">
                <ArrowUpTrayIcon className="h-3.5 w-3.5" />
                Upload files
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length)
                      onUploadFiles(e.target.files, false);
                    e.target.value = '';
                  }}
                />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 bg-black/10 px-2 py-0.5 text-xs">
                <FolderIcon className="h-3.5 w-3.5" />
                Upload folder
                <input
                  type="file"
                  // @ts-expect-error webkitdirectory
                  webkitdirectory=""
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length)
                      onUploadFiles(e.target.files, true);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                disabled={!selectedZip}
                className="inline-flex items-center gap-1 bg-black/10 px-2 py-0.5 text-xs disabled:opacity-50"
                onClick={() => onExpandZip()}
              >
                <ArchiveBoxIcon className="h-3.5 w-3.5" />
                Expand zip
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 bg-black/10 px-2 py-0.5 text-xs"
                onClick={() => onMkdir()}
              >
                <FolderPlusIcon className="h-3.5 w-3.5" />
                New folder
              </button>
              <button
                type="button"
                disabled={!canDeleteAsset}
                title={
                  !canDeleteAsset && selectedDir && !selectedFile
                    ? 'Folder is not empty'
                    : undefined
                }
                className="inline-flex items-center gap-1 bg-red-800 bg-opacity-10 px-2 py-0.5 text-xs text-red-900 disabled:opacity-50"
                onClick={() => onDeleteAsset()}
              >
                <TrashIcon className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
            <Folder
              label="/custom"
              nodes={assetNodes}
              rootPrefix=""
              selectableDirs
              selectedDir={selectedDir}
              selectedFile={selectedFile}
              onSelectDir={onSelectAssetDir}
              onOpenFile={(n) =>
                onSelect({
                  kind: 'asset',
                  path: n.path,
                  size: n.size,
                  mtime: n.mtime,
                  isDir: false,
                })
              }
            />
          </div>
        )}
      </div>

      <div className="mb-2">
        <button
          type="button"
          className="mb-1 flex w-full items-center gap-1 font-action text-base"
          onClick={() => onEditCustomCss()}
        >
          <PaintBrushIcon className="h-4 w-4" /> Edit custom.css
          <span className="ml-1 text-xs font-normal text-green-800">live</span>
        </button>
        <p className="mb-1 text-xs text-black text-opacity-60">
          Custom CSS when Tailwind is not enough. Live on save.
        </p>
      </div>

      {showBuild && (
        <div>
          <button
            type="button"
            className="mb-1 flex w-full items-center gap-1 font-action text-base"
            onClick={() => setBuildOpen((o) => !o)}
          >
            {buildOpen ? (
              <ChevronDownIcon className="h-4 w-4" />
            ) : (
              <ChevronRightIcon className="h-4 w-4" />
            )}{' '}
            Build
            {hasSavedSource ? (
              <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">
                saved
              </span>
            ) : null}
          </button>
          <p className="mb-1 text-xs text-black text-opacity-60">
            Publish source changes.
          </p>
          {buildOpen && (
            <div className="space-y-2 pl-4 text-xs text-black text-opacity-70">
              {latestJob?.status ? (
                <p>
                  Last job:{' '}
                  <span className="font-bold">{latestJob.status}</span>
                  {latestJob.jobId ? (
                    <span className="ml-1 font-mono text-black text-opacity-50">
                      {latestJob.jobId}
                    </span>
                  ) : null}
                  {latestJob.builtAt || latestJob.reloadedAt ? (
                    <span className="ml-1 text-black text-opacity-50">
                      · {latestJob.builtAt || latestJob.reloadedAt}
                    </span>
                  ) : null}
                </p>
              ) : (
                <p>No rebuild job yet.</p>
              )}
              {publishAvailable ? (
                <button
                  type="button"
                  disabled={!hasSavedSource}
                  className="bg-black px-2 py-1 text-xs font-bold text-white disabled:opacity-50"
                  onClick={onRebuild}
                >
                  Rebuild site
                </button>
              ) : null}
              <div className="mt-3 border-t border-black/10 pt-2">
                <p className="mb-1 font-bold text-black text-opacity-80">
                  History
                </p>
                {siteHistoryPoints.length === 0 ? (
                  <p className="text-black text-opacity-50">
                    No sealed site points yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {siteHistoryPoints.map((p) => {
                      const isCurrent = !!stampJobId && p.jobId === stampJobId;
                      return (
                        <li
                          key={p.jobId}
                          className="rounded border border-black/10 bg-black bg-opacity-5 p-2"
                        >
                          <div className="flex flex-wrap items-center gap-1 font-mono text-xs">
                            <span>{p.jobId}</span>
                            {isCurrent ? (
                              <span className="rounded bg-green-100 px-1 font-bold text-green-900">
                                current
                              </span>
                            ) : null}
                            {p.status ? (
                              <span className="text-black text-opacity-50">
                                {p.status}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs text-black text-opacity-60">
                            sealed {p.sealedAt}
                            {p.builtAt ? ` · built ${p.builtAt}` : ''}
                            {` · ${p.fileCount} files`}
                          </p>
                          <button
                            type="button"
                            className="mt-1 border border-black border-opacity-20 bg-white px-2 py-0.5 text-xs font-bold disabled:opacity-50"
                            disabled={isCurrent}
                            onClick={() => onRestoreSite(p.jobId)}
                          >
                            Restore site to this point
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
