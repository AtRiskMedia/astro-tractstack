/**
 * TractStack Singleton Application Manager
 *
 * This script is loaded with `is:persist` and runs only once per session.
 * Its purpose is to manage long-lived application state and services,
 * primarily the Server-Sent Events (SSE) connection. It provides a stable
 * API on `window.TractStackApp` for transient view scripts to interact with.
 * It is completely decoupled from the DOM and HTMX.
 */

const VERBOSE = false;

function log(message, ...args) {
  if (VERBOSE) console.log('✅ SINGLETON [app.js]:', message, ...args);
}

function logError(message, ...args) {
  if (VERBOSE) console.error('❌ SINGLETON [app.js]:', message, ...args);
}

const SESSION_KEY = 'tractstack_session_id';
// When the server last said that sections changed, whichever tab it told.
const CHANGED_KEY = 'tractstack_sections_changed';
const FINGERPRINT_COOKIE = 'tractstack_fingerprint';
const ONE_DAY = 60 * 60 * 24;
const ONE_YEAR = ONE_DAY * 365;

// How long a click waits for a lost connection, and the pause between tries.
const READY_TIMEOUT = 5000;
const READY_RETRY = 500;

// A stream that stayed open this long was healthy: the next wait starts over.
const HEALTHY_STREAM = 60000;

/**
 * The wait before reconnect number `attempt` (from 0): random, up to 1 s, then
 * 2, 4 ... 30 s, so the tabs of a site do not all return at the same moment.
 */
function reconnectDelay(attempt, rand) {
  return Math.max(250, Math.round(rand * Math.min(30000, 1000 * 2 ** attempt)));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readCookie(name) {
  const entry = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1) : '';
}

function writeCookie(name, value, maxAge) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${value}; path=/; SameSite=Lax; max-age=${maxAge}${secure}`;
}

/**
 * "Remember my preferences" on the profile page. Only a visitor who turned it
 * on is remembered across visits; for everyone else the session is the 24 hour
 * cookie the server set, which nothing here may extend or bring back.
 */
function hasConsent() {
  return localStorage.getItem('tractstack_consent') === '1';
}

if (!window.TractStackApp) {
  log('INITIALIZING SINGLETON for the first time.');

  const TractStackApp = {
    config: {},
    eventSource: null,

    // The one session of this browser: the stream, every event and
    // window.TRACTSTACK_CONFIG use it.
    sessionId: '',
    // The session the server drew the current page for.
    pageSessionId: '',
    streamSessionId: '',
    streamOpenedAt: 0,
    // CHANGED_KEY when this page was left.
    changedWhenLeft: null,
    reconnectTimer: null,
    reconnectAttempt: 0,
    settling: null,
    connecting: null,

    initialize(config) {
      log('Initializing with config from first page load.', config);
      this.config = config;
      this.settle(config.sessionId);
    },

    /**
     * Decides which session a newly drawn page uses: the one it was drawn for,
     * unless the visitor asked to be remembered and this browser stored another.
     */
    settle(pageSessionId) {
      this.pageSessionId = pageSessionId;
      this.settling = null;
      if (!pageSessionId) return;

      const stored = localStorage.getItem(SESSION_KEY);
      if (!hasConsent() || !stored || stored === pageSessionId) {
        this.adoptSession(pageSessionId);
        return;
      }

      log('The stored session differs from the page. Restoring it.', {
        stored,
        pageSessionId,
      });
      // The page was drawn for a new session, which the campaign link they came by went
      // to. The remembered visitor came by it too.
      const code = new URLSearchParams(location.search).get('from');
      const settling = this.visit(stored, code).then((visit) => {
        if (this.settling !== settling) return;
        this.settling = null;
        if (visit) this.adoptSession(visit.sessionId, visit.fingerprintToken);
        else this.adoptSession(pageSessionId);
      });
      this.settling = settling;
    },

    /**
     * Asks the server for a session: the given one, which it restores if a
     * restart lost it, or a new one. Returns null when there is no answer.
     */
    async visit(sessionId, code) {
      const body = sessionId
        ? {
            sessionId,
            fingerprintToken: readCookie(FINGERPRINT_COOKIE),
            ...(code && { arrival: { code: code.trim().toLowerCase() } }),
          }
        : {};
      try {
        const response = await fetch(
          `${this.config.backendUrl}/api/v1/auth/visit`,
          {
            method: 'POST',
            headers: {
              'X-Tenant-ID': this.config.tenantId,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          }
        );
        if (response.ok) return await response.json();
        logError('Visit refused.', response.status);
      } catch (error) {
        logError('Visit network error.', error);
      }
      return null;
    },

    /**
     * Uses a session everywhere. `isNew` marks one the server just made because
     * this browser had none.
     */
    adoptSession(sessionId, fingerprintToken, isNew = false) {
      const consent = hasConsent();
      const maxAge = consent ? ONE_YEAR : ONE_DAY;

      if (consent || isNew) writeCookie(SESSION_KEY, sessionId, maxAge);
      // The token only serves the session cookie: without one it is not stored,
      // and without consent an unchanged one is left to expire.
      const current = readCookie(FINGERPRINT_COOKIE);
      const token = fingerprintToken || current;
      if (
        token &&
        readCookie(SESSION_KEY) &&
        (consent || isNew || token !== current)
      ) {
        writeCookie(FINGERPRINT_COOKIE, token, maxAge);
      }
      localStorage.setItem(SESSION_KEY, sessionId);

      this.sessionId = sessionId;
      this.publishSession();

      if (!this.eventSource || this.streamSessionId !== sessionId) {
        this.startSSE();
      }
    },

    /** A page the server drew without a session (StoryKeep) sends nothing. */
    publishSession() {
      const sessionId = this.pageSessionId ? this.sessionId : '';
      this.config.sessionId = sessionId;
      if (window.TRACTSTACK_CONFIG) {
        window.TRACTSTACK_CONFIG.sessionId = sessionId;
      }
    },

    updateConfig(newConfig) {
      log('Configuration updated due to page navigation.', newConfig);
      const pageSessionId = newConfig.sessionId;
      const isNewSession =
        !!pageSessionId &&
        pageSessionId !== this.pageSessionId &&
        pageSessionId !== this.sessionId;
      this.config = { ...this.config, ...newConfig };

      if (isNewSession) {
        this.settle(pageSessionId);
        return;
      }
      if (this.settling && pageSessionId) return;

      this.pageSessionId = pageSessionId;
      this.publishSession();
      if (
        this.config.sessionId &&
        !this.eventSource &&
        !this.reconnectTimer &&
        !this.connecting
      ) {
        this.startSSE();
      }
    },

    getConfig() {
      return this.config;
    },

    closeSSE() {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
    },

    startSSE() {
      this.closeSSE();

      const { backendUrl, sessionId, storyfragmentId, tenantId } = this.config;
      if (!sessionId || !tenantId || !storyfragmentId) {
        logError(
          'Cannot start SSE connection: missing sessionId or tenantId or storyfragmentId.'
        );
        return;
      }

      const sseUrl = `${backendUrl}/api/v1/auth/sse?sessionId=${sessionId}&storyfragmentId=${storyfragmentId}&tenantId=${tenantId}`;
      log('Attempting to establish SSE connection...', { url: sseUrl });

      const source = new EventSource(sseUrl);
      this.eventSource = source;
      this.streamSessionId = sessionId;
      this.streamOpenedAt = 0;

      source.onopen = () => {
        log('SSE Connection opened successfully.');
        this.streamOpenedAt = Date.now();
      };

      // Every end of a stream comes here: the server's 30 minute cycle, a
      // restart, a network error, a refusal. The browser's own retry is not
      // used: it has no jitter, and it cannot restore a session first.
      source.onerror = (error) => {
        logError('SSE Connection error occurred.', error);
        if (this.eventSource !== source) return;
        this.closeSSE();
        this.scheduleReconnect();
      };

      source.addEventListener('panes_updated', (event) => {
        try {
          const data = JSON.parse(event.data);
          log('Received `panes_updated` event from server.', data);
          localStorage.setItem(CHANGED_KEY, String(Date.now()));

          log(
            'Dispatching `tractstack:panes-updated` CustomEvent to the window.'
          );
          window.dispatchEvent(
            new CustomEvent('tractstack:panes-updated', { detail: data })
          );
        } catch (error) {
          logError('Failed to parse `panes_updated` event data.', {
            error,
            rawData: event.data,
          });
        }
      });
    },

    scheduleReconnect() {
      if (this.reconnectTimer) return;
      if (
        this.streamOpenedAt &&
        Date.now() - this.streamOpenedAt >= HEALTHY_STREAM
      ) {
        this.reconnectAttempt = 0;
      }
      this.streamOpenedAt = 0;
      this.reconnectTimer = setTimeout(
        () => this.reconnect(),
        reconnectDelay(this.reconnectAttempt++, Math.random())
      );
    },

    /**
     * Restores the session, then opens the stream; one at a time. Resolves to
     * whether the server knows the session again.
     */
    reconnect() {
      if (this.connecting) return this.connecting;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      // A page without a session has no stream; the next page starts one.
      if (!this.config.sessionId) return Promise.resolve(false);

      // All tabs share the stored session. When it is gone the visitor cleared
      // it, so this tab lets go of its own and starts a new one.
      const stored = localStorage.getItem(SESSION_KEY);
      this.connecting = this.visit(stored).then((visit) => {
        this.connecting = null;
        if (!visit) {
          this.scheduleReconnect();
          return false;
        }
        if (localStorage.getItem(SESSION_KEY) !== stored) {
          // Cleared or replaced by another tab while the server answered.
          return this.reconnect();
        }
        this.adoptSession(visit.sessionId, visit.fingerprintToken, !stored);
        return true;
      });
      return this.connecting;
    },

    isConnected() {
      return (
        !this.settling &&
        !!this.eventSource &&
        this.eventSource.readyState === EventSource.OPEN
      );
    },

    /**
     * Resolves when the server knows this session, reconnecting at once instead
     * of waiting for the timer; with `stream`, when its answer can also reach
     * the page. Gives up after READY_TIMEOUT, so nothing is held back for good.
     */
    async ready({ stream = false } = {}) {
      if (!this.pageSessionId || !this.config.storyfragmentId) return;
      const deadline = Date.now() + READY_TIMEOUT;
      const left = () => Math.max(0, deadline - Date.now());

      if (this.settling) {
        await Promise.race([this.settling, sleep(READY_TIMEOUT)]);
      }
      // These tries are the visitor's, so they do not lengthen the timer's waits.
      const attempt = this.reconnectAttempt;
      while (!this.eventSource && left() > 0) {
        const known = await Promise.race([this.reconnect(), sleep(left())]);
        if (known) break;
        this.reconnectAttempt = attempt;
        await sleep(Math.min(READY_RETRY, left()));
      }

      const source = this.eventSource;
      if (stream && source && source.readyState === EventSource.CONNECTING) {
        await Promise.race([
          new Promise((resolve) => {
            source.addEventListener('open', resolve, { once: true });
            source.addEventListener('error', resolve, { once: true });
          }),
          sleep(left()),
        ]);
      }
    },
  };

  window.TractStackApp = TractStackApp;

  if (window.TRACTSTACK_CONFIG) {
    window.TractStackApp.initialize({ ...window.TRACTSTACK_CONFIG });
  } else {
    logError('Initial config not found at singleton creation time.');
  }

  document.addEventListener('astro:page-load', () => {
    log('`astro:page-load` detected. Updating internal config.');
    if (window.TRACTSTACK_CONFIG) {
      window.TractStackApp.updateConfig(window.TRACTSTACK_CONFIG);
    } else {
      logError(
        '`astro:page-load` fired, but `window.TRACTSTACK_CONFIG` was not found!'
      );
    }
  });

  // The browser keeps a page that is left, for Back. It must not keep its stream:
  // over plain http a browser opens six connections to a server, and the streams
  // of six pages would leave none for a click.
  window.addEventListener('pagehide', () => {
    const app = window.TractStackApp;
    app.changedWhenLeft = localStorage.getItem(CHANGED_KEY);
    app.closeSSE();
  });

  // Back to a kept page. If sections changed meanwhile (an answer given on another
  // page or in another tab) the server draws the page again.
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    const app = window.TractStackApp;
    if (localStorage.getItem(CHANGED_KEY) !== app.changedWhenLeft) {
      location.reload();
    } else if (!app.settling) {
      app.reconnect();
    }
  });

  // Another tab cleared the session (consent turned off): let go of it here too.
  window.addEventListener('storage', (event) => {
    const cleared =
      event.key === null ||
      (event.key === SESSION_KEY && event.newValue === null);
    if (!cleared) return;
    window.TractStackApp.closeSSE();
    window.TractStackApp.reconnect();
  });
}
