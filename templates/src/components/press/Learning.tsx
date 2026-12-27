import type { PressView } from '@/utils/press/api';
import { card } from './styles';

const host = (address: string) => {
  try {
    const url = new URL(address);
    return `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return address;
  }
};

const NAMES: [string, string, string][] = [
  ['people', 'person', 'people'],
  ['news', 'piece of news', 'pieces of news'],
  ['events', 'event', 'events'],
  ['questions', 'question answered', 'questions answered'],
  ['services', 'service', 'services'],
];

export const learningStatus = (view: PressView): string =>
  !view.steps.read || view.steps.read.state === 'running'
    ? 'Reading what you have already published'
    : !view.card
      ? 'Working out who you are'
      : view.steps.cards
        ? 'Dealing your cards'
        : 'Working out who comes to you';

// What is being learned, as it is learned: their pages, their pictures, then what they say.
export default function Learning({
  view,
  pictures,
}: {
  view: PressView;
  pictures: Record<string, string>;
}) {
  const shown = view.pictures.filter((id) => pictures[id]).slice(0, 12);
  const counted = NAMES.flatMap(([kind, one, many]) => {
    const n = view.counts?.[kind] || 0;
    return n > 0 ? [`${n} ${n === 1 ? one : many}`] : [];
  });
  const found = view.found || [];
  return (
    <div className={card}>
      {view.card ? (
        <>
          <p className="text-xl font-bold text-gray-900">{view.card.name}</p>
          <p className="mt-1 text-gray-700">{view.card.oneLine}</p>
        </>
      ) : (
        <ul className="space-y-1 text-sm text-gray-700">
          {(view.reading || []).slice(-6).map((address) => (
            <li key={address}>{host(address)}</li>
          ))}
        </ul>
      )}
      {counted.length > 0 && (
        <p className="mt-4 font-bold text-gray-900" aria-live="polite">
          Found {counted.join(', ')}
        </p>
      )}
      {shown.length > 0 && (
        <div
          className="mt-4"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
            gap: 8,
          }}
        >
          {shown.map((id) => (
            <img
              key={id}
              src={pictures[id]}
              alt=""
              style={{ width: '100%', height: 80, objectFit: 'cover' }}
            />
          ))}
        </div>
      )}
      {found.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm text-gray-700">
          {found.slice(-6).map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
