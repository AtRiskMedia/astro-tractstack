import { EVENTS_LIST_HOOK } from '@/constants/listBlocks';
import { classNames } from '@/utils/helpers';
import {
  isoDate,
  listWords,
  shownItems,
  whenWords,
  type ListItem,
} from '@/utils/listBlocks';
import {
  Heading,
  ListFrame,
  LongText,
  Named,
  Photo,
  type ListBlockProps,
} from './ListBlockParts';

const CSS = `
.t8k-events-next{border-top:6px solid var(--brand-3);padding-top:28px}
.t8k-events-next+*{margin-top:56px!important}
.t8k-events-next .t8k-list-name{font-size:34px;line-height:1.15;margin-top:12px}
.t8k-events-next .t8k-list-date{font-size:20px}
.t8k-events-next .t8k-list-text{margin-top:20px;max-width:640px}
.t8k-events-photo{overflow:hidden;margin-bottom:24px}
.t8k-events-photo img{aspect-ratio:3/2;object-fit:cover;object-position:50% 30%}
.t8k-events li{border-top:1px solid currentColor;padding:24px 0}
.t8k-events .t8k-list-name{margin-top:4px}
.t8k-events .t8k-list-text{margin-top:10px;font-size:17px;max-width:720px}
.t8k-events-place{margin-top:6px!important}
.t8k-events-said{margin:8px 0!important}
.t8k-events-past{margin-top:64px!important}
@container (min-width:800px){.t8k-events li{display:grid;grid-template-columns:300px minmax(0,1fr);gap:32px}.t8k-events .t8k-list-date{padding-top:4px!important}.t8k-events .t8k-list-name{margin-top:0}.t8k-events .t8k-events-said{margin-top:0!important}.t8k-events-next.t8k-events-seen{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:48px;align-items:start}.t8k-events-photo{margin-bottom:0}.t8k-events-next .t8k-list-name{font-size:44px}}
`;

export default function EventsList({
  options,
  items: nodes,
  now,
  lang = 'en',
}: ListBlockProps) {
  const { items, past } = shownItems(EVENTS_LIST_HOOK, options, nodes, [], now);
  if (nodes.length === 0 || (options.when === 'past' && items.length === 0))
    return null;
  const words = listWords(lang);
  const top = options.title ? 1 : 0;
  // Only a dated event that is on can be the next one.
  const next =
    options.layout === 'next' && options.when !== 'past'
      ? items.find((item) => item.date > 0 && !item.cancelled)
      : undefined;
  const rest = items.filter((item) => item !== next);

  const when = (item: ListItem) => {
    const said = whenWords(item, options.tz, lang);
    if (!said) return null;
    return (
      <p className="t8k-list-date">
        {item.date ? <time dateTime={isoDate(item.date)}>{said}</time> : said}
      </p>
    );
  };
  const about = (item: ListItem, above: number) => (
    <>
      {item.cancelled && (
        <p className="t8k-events-said">
          <span className="t8k-list-off">{words.cancelled}</span>
        </p>
      )}
      <Heading above={above} className="t8k-list-name">
        <Named item={item} />
      </Heading>
      {item.place && <p className="t8k-events-place">{item.place}</p>}
      <LongText text={item.text} more={words.more} about={item.title} />
    </>
  );
  const list = (shown: ListItem[], above: number) => (
    <ul className="t8k-events">
      {shown.map((item) => (
        <li key={item.slug}>
          <div>{when(item)}</div>
          <div>{about(item, above)}</div>
        </li>
      ))}
    </ul>
  );

  return (
    <ListFrame options={options} css={CSS}>
      {items.length === 0 && <p>{words.none}</p>}
      {next && (
        <div
          className={classNames(
            't8k-events-next',
            next.photo ? 't8k-events-seen' : ''
          )}
        >
          {next.photo && (
            <div className="t8k-events-photo">
              <Photo
                photo={next.photo}
                sizes="(min-width: 800px) 552px, 100vw"
              />
            </div>
          )}
          <div>
            {when(next)}
            {about(next, top)}
          </div>
        </div>
      )}
      {rest.length > 0 && list(rest, top)}
      {past.length > 0 && (
        <div className="t8k-events-past">
          <Heading above={top} className="t8k-list-group">
            {words.past}
          </Heading>
          {list(past, top + 1)}
        </div>
      )}
    </ListFrame>
  );
}
