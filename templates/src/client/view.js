/**
 * TractStack View Initializer
 *
 * This script is transient and runs on every page load and client-side navigation.
 * It is responsible for initializing all logic related to the current document,
 * including HTMX configuration, analytics, and DOM event listeners. It gets its
 * configuration state from the persistent `app.js` singleton.
 */

const VERBOSE = false;

// ============================================================================
// LOGGING UTILITIES
// ============================================================================
function log(message, ...args) {
  if (VERBOSE) console.log('📄 VIEW [view.js]:', message, ...args);
}

function logError(message, ...args) {
  if (VERBOSE) console.error('❌ VIEW [view.js]:', message, ...args);
}

// ============================================================================
// STATE & CONFIGURATION
// ============================================================================

// The panes themselves; belief widgets inside a pane carry data-pane-id too.
const PANE_SELECTOR = '.pane-fragment-container, .context-pane-container';
const THRESHOLD_GLOSSED = 7000;
const THRESHOLD_READ = 42000;

// The panes in view, and since when each is being looked at (visible tab only).
const visiblePanes = new Set();
const paneViewTimes = new Map();
let globalObserver = null;
let isPageInitialized = false;

// ============================================================================
// CORE LOGIC FUNCTIONS
// ============================================================================

/**
 * A generic utility to send state updates to the backend API.
 * @param {object} data - The payload for the state update.
 * @param {object} options
 * @param {boolean} options.leaving - The page may be going away: send now, in a
 *   form that outlives it (no custom headers, so no CORS preflight).
 * @param {boolean} options.stream - The answer comes back over the stream, so a
 *   lost connection is restored first.
 * @returns {Promise<boolean>} Whether the server accepted it.
 */
async function sendStateUpdate(data, { leaving = false, stream = false } = {}) {
  const app = window.TractStackApp;
  if (!app) {
    logError('Singleton not found, cannot send state update.');
    return false;
  }
  // The page this belongs to, also if the visitor moves on while it waits.
  const { storyfragmentId } = app.getConfig();
  if (!app.getConfig().sessionId || !storyfragmentId) return false;

  if (!leaving) await app.ready({ stream });
  const { backendUrl, tenantId } = app.getConfig();
  const sessionId = app.sessionId || app.pageSessionId;

  const url = `${backendUrl}/api/v1/state`;
  const body = { paneId: '', duration: 0, ...data };
  log('Sending state update to backend.', { url, body });

  try {
    const response = leaving
      ? await fetch(`${url}?tenantId=${encodeURIComponent(tenantId)}`, {
          method: 'POST',
          keepalive: true,
          body: new URLSearchParams({ ...body, sessionId, storyfragmentId }),
        })
      : await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-Tenant-ID': tenantId,
            'X-TractStack-Session-ID': sessionId,
            'X-StoryFragment-ID': storyfragmentId,
          },
          body: new URLSearchParams(body),
        });
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    return true;
  } catch (error) {
    logError('Failed to send state update.', { error, data });
    return false;
  }
}

/** Starts timing a pane in view; a hidden tab is not being read. */
function startPaneView(paneId) {
  if (!document.hidden && !paneViewTimes.has(paneId)) {
    paneViewTimes.set(paneId, Date.now());
  }
}

/** Ends a pane's view and reports it when it was long enough to count. */
function endPaneView(paneId, options) {
  const startTime = paneViewTimes.get(paneId);
  if (!startTime) return;
  paneViewTimes.delete(paneId);

  const duration = Date.now() - startTime;
  if (duration < THRESHOLD_GLOSSED) return;
  sendStateUpdate(
    {
      beliefId: paneId,
      beliefType: 'Pane',
      beliefValue: duration >= THRESHOLD_READ ? 'READ' : 'GLOSSED',
      duration,
    },
    options
  );
}

/**
 * Initializes all analytics tracking for the current page view.
 * @param {object} config - The configuration object for the current page.
 */
function initAnalyticsTracking(config) {
  const { storyfragmentId } = config;

  log(`Initializing analytics tracking for storyfragment: ${storyfragmentId}`);

  if (globalObserver) {
    globalObserver.disconnect();
  }

  globalObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const paneId = entry.target.getAttribute('data-pane-id');
        if (!paneId) return;
        if (entry.isIntersecting) {
          visiblePanes.add(paneId);
          startPaneView(paneId);
        } else {
          visiblePanes.delete(paneId);
          endPaneView(paneId);
        }
      });
    },
    { threshold: 0.1, rootMargin: '0px' }
  );

  const panes = document.querySelectorAll(PANE_SELECTOR);
  log(`Observing ${panes.length} panes for visibility tracking.`);
  panes.forEach((pane) => globalObserver.observe(pane));

  // A context page is a single pane, not a story: it has no page view.
  if (document.querySelector('.context-pane-container')) return;

  const hasTrackedEntered =
    localStorage.getItem('tractstack_entered_tracked') === 'true';
  if (!hasTrackedEntered && storyfragmentId) {
    log('Tracking first-ever "ENTERED" event.');
    sendStateUpdate({
      beliefId: storyfragmentId,
      beliefType: 'StoryFragment',
      beliefValue: 'ENTERED',
    }).then((accepted) => {
      if (accepted) localStorage.setItem('tractstack_entered_tracked', 'true');
    });
  }

  if (storyfragmentId) {
    log(`Tracking "PAGEVIEWED" event for storyfragment: ${storyfragmentId}`);
    sendStateUpdate({
      beliefId: storyfragmentId,
      beliefType: 'StoryFragment',
      beliefValue: 'PAGEVIEWED',
    });
  }
}

/**
 * Ends every pane view: the page is being left, or its tab was hidden, which is
 * the last a phone reports before it discards a tab.
 */
function flushPendingPaneEvents() {
  log('Flushing pending pane view events.');
  [...paneViewTimes.keys()].forEach((paneId) =>
    endPaneView(paneId, { leaving: true })
  );
}

/**
 * The tab is looked at again. The observer reports changes only, so the panes
 * still in view are started here.
 */
function resumePaneViews() {
  visiblePanes.forEach(startPaneView);
}

/**
 * The htmx listeners. htmx 4 puts them on the document, which outlives a
 * navigation, so they are attached once and not on every page load.
 */
function attachHtmxListeners() {
  if (window.tractstackHtmxListenersAttached) return;
  window.tractstackHtmxListenersAttached = true;

  htmx.on('htmx:config:request', function (evt) {
    const app = window.TractStackApp;
    if (!app) return;
    const config = app.getConfig();
    const ctx = evt.detail.ctx;
    const request = ctx.request;
    log('Intercepting HTMX request with `htmx:config:request`.', {
      originalPath: request.action,
    });
    request.headers['X-Tenant-ID'] = config.tenantId;
    request.headers['X-StoryFragment-ID'] = config.storyfragmentId;
    request.headers['X-TractStack-Session-ID'] = config.sessionId;

    // A draft's panes are given only to someone signed in to StoryKeep.
    if (document.querySelector('meta[name="tractstack-draft"]')) {
      request.credentials = 'include';
    }

    const isState = request.action === '/api/v1/state';
    if (request.action && request.action.startsWith('/api/v1/')) {
      request.action = config.backendUrl + request.action;
      log('Request path rewritten.', { newPath: request.action });
    }

    // A click made while the connection is lost restores it first, so the click
    // is not dropped and its answer reaches the page.
    if (isState && !app.isConnected()) {
      const send = window.fetch.bind(window);
      ctx.fetch = async (url, options) => {
        await app.ready({ stream: true });
        return send(url, options);
      };
    }
  });

  htmx.on('htmx:before:request', async function (evt) {
    const body = evt.detail.ctx.request.body;
    if (!(body instanceof URLSearchParams)) return;
    if (body.get('beliefVerb') === 'IDENTIFY_AS') {
      log('Intercepting IDENTIFY_AS action to perform pre-unset.');
      evt.preventDefault();

      const originalPayload = Object.fromEntries(body);
      const unsetPayload = {
        unsetBeliefIds: originalPayload.beliefId,
        paneId: originalPayload.paneId || '',
      };

      log('Step 1: Sending UNSET request.', unsetPayload);
      await sendStateUpdate(unsetPayload, { stream: true });

      log('Step 2: Sending original IDENTIFY_AS request.', originalPayload);
      await sendStateUpdate(originalPayload, { stream: true });
      window.dispatchEvent(new Event('tractstack:answered'));
    }
  });
}

/**
 * Sets up HTMX for the page: the listeners once, the new body every time.
 * Cross-origin requests, history and error swaps are set in the layout's
 * `htmx-config` meta tag.
 */
function configureHtmxForPage() {
  if (!window.htmx) {
    logError('Cannot configure HTMX: window.htmx is not defined.');
    return;
  }

  attachHtmxListeners();

  log('Processing the document body with htmx.process().');
  htmx.process(document.body);
}

/**
 * Processes a `panes_updated` event received from the singleton.
 * @param {object} update - The update payload from the SSE event.
 * @param {object} config - The current page's configuration.
 */
function processStoryfragmentUpdate(update, config) {
  if (update.storyfragmentId !== config.storyfragmentId) {
    log('Ignoring update for a different storyfragment.', {
      eventStoryfragment: update.storyfragmentId,
      currentStoryfragment: config.storyfragmentId,
    });
    return;
  }

  log('Processing storyfragment update from Singleton.', { update });

  const uniquePaneIds = [...new Set(update.affectedPanes)];
  const codeHookPaneIds = [];
  const regularPaneIds = [];

  uniquePaneIds.forEach((paneId) => {
    if (
      update.CodeHookVisibility &&
      update.CodeHookVisibility.hasOwnProperty(paneId)
    ) {
      codeHookPaneIds.push(paneId);
    } else {
      regularPaneIds.push(paneId);
    }
  });

  log('Split panes for processing.', { codeHookPaneIds, regularPaneIds });

  codeHookPaneIds.forEach((paneId) => {
    const element = document.querySelector(`#pane-${paneId}`);
    if (!element) {
      logError(`Code hook element not found: #pane-${paneId}`);
      return;
    }
    const visibilityValue = update.CodeHookVisibility[paneId];
    log(`Handling Code Hook pane: ${paneId}`, { visibilityValue });
    element.style.display = visibilityValue === false ? 'none' : 'block';

    const unsetDiv = document.querySelector(`#pane-${paneId}-unset`);
    if (unsetDiv) {
      if (Array.isArray(visibilityValue)) {
        log(
          `Generating "unset" button for pane ${paneId} with beliefs:`,
          visibilityValue
        );
        const hxValsObject = {
          unsetBeliefIds: visibilityValue.join(','),
          paneId: paneId,
          goBack: '1',
        };
        // The belief keys are editor-written: they go in as an attribute
        // value, never as markup.
        const button = document.createElement('button');
        button.type = 'button';
        button.className =
          'text-mydarkgrey absolute right-2 top-2 z-10 rounded-full bg-white p-1.5 hover:bg-black hover:text-white';
        button.title = 'Go Back';
        button.setAttribute('hx-post', '/api/v1/state');
        button.setAttribute('hx-trigger', 'click');
        button.setAttribute('hx-swap', 'none');
        button.setAttribute('hx-vals', JSON.stringify(hxValsObject));
        button.setAttribute('hx-preserve', 'true');
        button.innerHTML =
          '<svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" /></svg>';
        unsetDiv.replaceChildren(button);
        htmx.process(unsetDiv);
      } else {
        log(`Clearing "unset" button for pane ${paneId}`);
        unsetDiv.innerHTML = '';
      }
    }
  });

  regularPaneIds.forEach((paneId) => {
    const element = document.querySelector(`[data-pane-id="${paneId}"]`);
    if (element && window.htmx) {
      log(`Triggering 'refresh' on regular pane element: ${paneId}`);
      htmx.trigger(element, 'refresh');
    } else {
      logError(`Could not find regular pane element to refresh: ${paneId}`);
    }
  });

  if (update.gotoPaneId) {
    setTimeout(() => {
      const targetElement = document.getElementById(
        `pane-${update.gotoPaneId}`
      );
      if (targetElement) {
        log(`Smart scrolling to target pane: ${update.gotoPaneId}`);
        const elementRect = targetElement.getBoundingClientRect();
        const viewportHeight = window.innerHeight;
        const scrollBlock =
          elementRect.height > viewportHeight ? 'start' : 'center';
        log(`Using scroll behavior: block: '${scrollBlock}'`);
        targetElement.scrollIntoView({
          behavior: 'smooth',
          block: scrollBlock,
        });
      } else {
        logError(
          `Target pane element for scrolling not found: #pane-${update.gotoPaneId}`
        );
      }
    }, 350);
  }
}

// ============================================================================
// MAIN EXECUTION & LIFECYCLE MANAGEMENT
// ============================================================================

function initializeCurrentView() {
  if (isPageInitialized) {
    log('View already initialized for this page. Skipping redundant setup.');
    return;
  }

  log('INITIALIZING VIEW for new page.');

  if (!window.TractStackApp) {
    logError('Singleton `TractStackApp` not found! Cannot initialize view.');
    return;
  }
  const config = window.TractStackApp.getConfig();
  if (!config.configured) {
    logError('Singleton config not ready. Aborting view initialization.');
    return;
  }

  configureHtmxForPage();
  initAnalyticsTracking(config);

  isPageInitialized = true;
}

function resetViewState() {
  log('Resetting view state before new page preparation.');
  flushPendingPaneEvents();
  isPageInitialized = false;
  visiblePanes.clear();
}

if (!window.tractstackViewLifecycleListenersAttached) {
  log(
    'Attaching one-time lifecycle listeners that persist across navigations.'
  );

  document.addEventListener('astro:before-preparation', resetViewState);

  document.addEventListener('change', function (event) {
    const target = event.target;
    if (
      target.matches &&
      (target.matches('select[data-belief-id]') ||
        target.matches('input[type="checkbox"][data-belief-id]'))
    ) {
      const beliefId = target.getAttribute('data-belief-id');
      const beliefType = target.getAttribute('data-belief-type');
      const paneId = target.getAttribute('data-pane-id');

      let beliefValue;
      if (target.type === 'checkbox') {
        const onVerb = target.getAttribute('data-verb');
        const offVerb = target.getAttribute('data-off-verb');
        if (onVerb && offVerb) {
          beliefValue = target.checked ? onVerb : offVerb;
        } else {
          beliefValue = target.checked ? 'BELIEVES_YES' : 'BELIEVES_NO';
        }
      } else {
        beliefValue = target.value;
      }

      sendStateUpdate(
        { beliefId, beliefType, beliefValue, paneId: paneId || '' },
        { stream: true }
      );
      if (beliefValue && beliefValue !== '0') {
        window.dispatchEvent(new Event('tractstack:answered'));
      }
    }
  });

  window.addEventListener('tractstack:panes-updated', (event) => {
    log('Received `tractstack:panes-updated` event from Singleton.');
    if (!window.TractStackApp) return;
    const data = event.detail;
    const currentConfig = window.TractStackApp.getConfig();
    if (data.updates) {
      data.updates.forEach((update) =>
        processStoryfragmentUpdate(update, currentConfig)
      );
    } else {
      processStoryfragmentUpdate(data, currentConfig);
    }
  });

  window.addEventListener('pagehide', flushPendingPaneEvents);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPendingPaneEvents();
    else resumePaneViews();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) resumePaneViews();
  });

  function closeModal() {
    const el = document.getElementById('t8k-modal');
    if (el) el.remove();
    document.documentElement.style.overflow = '';
  }

  document.addEventListener('open-modal', (e) => {
    const detail = e.detail || {};
    let src = '';
    if (detail.url) {
      let parsed;
      try {
        parsed = new URL(detail.url);
      } catch {
        return;
      }
      if (parsed.protocol !== 'https:') return;
      src = parsed.href;
    } else if (detail.hookId && /^[A-Za-z0-9_-]+$/.test(detail.hookId)) {
      const q = new URLSearchParams({
        paneId: '',
        modal: '1',
      });
      src = `/codehooks/${detail.hookId}?${q}`;
    } else {
      return;
    }

    closeModal();

    const shell = document.createElement('div');
    shell.id = 't8k-modal';
    shell.setAttribute('role', 'dialog');
    shell.className = 'fixed inset-0 bg-black bg-opacity-75';
    shell.style.zIndex = '9005';

    const relative = document.createElement('div');
    relative.className = 'relative h-full w-full';

    const closeWrap = document.createElement('div');
    closeWrap.className = 'absolute right-4 top-4 z-10';

    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.title = 'Close';
    close.className =
      'flex h-10 w-10 items-center justify-center rounded-full bg-white bg-opacity-90 shadow-lg transition-all duration-200 hover:bg-opacity-100';
    close.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-x"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>';
    close.addEventListener('click', closeModal);
    closeWrap.appendChild(close);

    const frame = document.createElement('iframe');
    frame.src = src;
    frame.className = 'h-full w-full border-0';
    frame.allow =
      'fullscreen; pointer-lock; gamepad; autoplay; xr-spatial-tracking';
    frame.setAttribute('allowfullscreen', '');
    frame.tabIndex = 0;
    frame.addEventListener('load', () => frame.focus());

    relative.append(closeWrap, frame);
    shell.appendChild(relative);
    document.body.appendChild(shell);
    document.documentElement.style.overflow = 'hidden';
    frame.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });
  document.addEventListener('astro:before-swap', closeModal);

  document.addEventListener('astro:after-swap', () => {
    document.querySelectorAll('video').forEach((video) => {
      if (video.closest('[data-astro-transition-persist]')) return;
      video.load();
      if (video.autoplay) {
        video.play().catch(() => {});
      }
    });
  });

  window.tractstackViewLifecycleListenersAttached = true;
}

initializeCurrentView();
document.addEventListener('astro:page-load', initializeCurrentView);
