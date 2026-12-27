import type { SandboxSite } from '@/utils/press/sandboxSite';

// This site's own part of its sandbox (/sandbox). The installer writes this file once and
// never again. Every part may be left out; what a later release adds is optional too.
const sandbox: SandboxSite = {
  // Offer to host the drafts people make here, on a Tract Stack hub of yours. With no hub
  // the sandbox offers the download alone.
  //
  // hub: {
  //   address: 'https://hub.example.com',
  //   plans: [
  //     { id: 'monthly', name: 'Monthly', price: '$20 a month', about: 'One site, hosted.' },
  //   ],
  // },
  // "Want a hand?", shown after a download. False leaves it out; or give it your words.
  // hand: { title: 'Want a hand?', text: 'Leave your email and we will get in touch.' },
};

export default sandbox;
