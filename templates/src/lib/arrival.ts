// Where a visitor came from: the ending of a campaign link (?from=ending) and the host
// name of the site that linked here. The full address they were on is never read further
// than its host name, and is never sent or stored.

export interface Arrival {
  code?: string;
  referrerHost?: string;
}

const CODE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const bareHost = (host: string) =>
  host
    .toLowerCase()
    .replace(/:\d+$/, '')
    .replace(/^www\./, '');

export function arrivalOf(url: URL, headers: Headers): Arrival | undefined {
  const arrival: Arrival = {};

  const code = url.searchParams.get('from')?.trim().toLowerCase();
  if (code && code.length <= 40 && CODE.test(code)) arrival.code = code;

  const referrer = headers.get('referer');
  if (referrer) {
    try {
      const { protocol, hostname } = new URL(referrer);
      const here = [
        url.host,
        headers.get('host'),
        // The site's own address, when a proxy passes another host on.
        headers.get('x-forwarded-host'),
      ].map((host) => bareHost(host || ''));
      const from = bareHost(hostname);
      if (/^https?:$/.test(protocol) && from && !here.includes(from)) {
        arrival.referrerHost = from;
      }
    } catch {
      // Not an address: nothing is known.
    }
  }

  return arrival.code || arrival.referrerHost ? arrival : undefined;
}
