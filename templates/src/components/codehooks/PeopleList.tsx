import { PEOPLE_LIST_HOOK } from '@/constants/listBlocks';
import { grouped, listWords, shownItems } from '@/utils/listBlocks';
import {
  Heading,
  ListFrame,
  LongText,
  Named,
  Photo,
  type ListBlockProps,
} from './ListBlockParts';

const CSS = `
.t8k-people{display:grid;grid-template-columns:minmax(0,1fr);gap:48px 32px}
.t8k-people-photo{overflow:hidden;margin-bottom:20px}
.t8k-people-photo img{aspect-ratio:4/5;object-fit:cover;object-position:50% 22%}
.t8k-people li{border-top:3px solid var(--brand-3);padding-top:16px}
.t8k-people li.t8k-people-seen{border-top:0;padding-top:0}
.t8k-people-role{font-weight:700;font-size:17px;line-height:1.4;margin-top:4px!important}
.t8k-people .t8k-list-text,.t8k-people-names .t8k-list-text{margin-top:12px;font-size:17px}
.t8k-people-names{display:grid;grid-template-columns:minmax(0,1fr);gap:0 48px}
.t8k-people-names li{border-top:1px solid currentColor;padding:18px 0}
@container (min-width:560px){.t8k-people,.t8k-people-names{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (min-width:960px){.t8k-people,.t8k-people-names{grid-template-columns:repeat(3,minmax(0,1fr))}}
`;

export default function PeopleList({
  options,
  items: nodes,
  now,
  lang = 'en',
}: ListBlockProps) {
  const { items } = shownItems(PEOPLE_LIST_HOOK, options, nodes, [], now);
  if (items.length === 0) return null;
  const words = listWords(lang);
  // With no photograph at all, portraits would be a page of gaps.
  const portraits =
    options.layout === 'portraits' && items.some((item) => item.photo);
  const top = options.title ? 1 : 0;
  return (
    <ListFrame options={options} css={CSS}>
      {grouped(items, options.slugs.length > 0).map((group) => (
        <div key={group.name} className="t8k-list-part">
          {group.name && (
            <Heading above={top} className="t8k-list-group">
              {group.name}
            </Heading>
          )}
          <ul className={portraits ? 't8k-people' : 't8k-people-names'}>
            {group.items.map((item) => (
              <li
                key={item.slug}
                className={
                  portraits && item.photo ? 't8k-people-seen' : undefined
                }
              >
                {portraits && item.photo && (
                  <div className="t8k-people-photo">
                    <Photo
                      photo={item.photo}
                      sizes="(min-width: 960px) 350px, (min-width: 560px) 50vw, 100vw"
                    />
                  </div>
                )}
                <Heading
                  above={top + (group.name ? 1 : 0)}
                  className="t8k-list-name"
                >
                  <Named item={item} />
                </Heading>
                {item.role && <p className="t8k-people-role">{item.role}</p>}
                <LongText
                  text={item.text}
                  more={words.more}
                  about={item.title}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </ListFrame>
  );
}
