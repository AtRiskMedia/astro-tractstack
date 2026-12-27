import { NEWS_LIST_HOOK } from '@/constants/listBlocks';
import { listWords, shownItems } from '@/utils/listBlocks';
import {
  Dated,
  Heading,
  ListFrame,
  LongText,
  Named,
  Photo,
  type ListBlockProps,
} from './ListBlockParts';

const CSS = `
.t8k-news{display:grid;grid-template-columns:minmax(0,1fr);gap:48px 32px}
.t8k-news li{border-top:3px solid var(--brand-3);padding-top:20px}
.t8k-news-photo{overflow:hidden;margin-bottom:20px}
.t8k-news-photo img{aspect-ratio:3/2;object-fit:cover;object-position:50% 30%}
.t8k-news .t8k-list-name{margin-top:6px}
.t8k-news .t8k-list-text,.t8k-news-lines .t8k-list-text{margin-top:12px;font-size:17px}
.t8k-news-lines li{border-top:1px solid currentColor;padding:24px 0}
.t8k-news-lines .t8k-list-name{margin-top:4px}
@container (min-width:560px){.t8k-news{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (min-width:960px){.t8k-news{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container (min-width:800px){.t8k-news-lines li{display:grid;grid-template-columns:220px minmax(0,1fr);gap:32px}.t8k-news-lines .t8k-list-date{padding-top:4px!important}.t8k-news-lines .t8k-list-name{margin-top:0}.t8k-news-lines .t8k-list-text{max-width:720px}}
`;

export default function NewsList({
  options,
  items: nodes,
  articles = [],
  now,
  lang = 'en',
}: ListBlockProps) {
  const { items } = shownItems(NEWS_LIST_HOOK, options, nodes, articles, now);
  if (items.length === 0) return null;
  const words = listWords(lang);
  const cards = options.layout === 'cards';
  return (
    <ListFrame options={options} css={CSS}>
      <ul className={cards ? 't8k-news' : 't8k-news-lines'}>
        {items.map((item) => (
          <li key={item.slug}>
            {cards && item.photo && (
              <div className="t8k-news-photo">
                <Photo
                  photo={item.photo}
                  sizes="(min-width: 960px) 350px, (min-width: 560px) 50vw, 100vw"
                />
              </div>
            )}
            <div>
              <Dated item={item} tz={options.tz} lang={lang} />
            </div>
            <div>
              <Heading above={options.title ? 1 : 0} className="t8k-list-name">
                <Named item={item} />
              </Heading>
              <LongText text={item.text} more={words.more} about={item.title} />
            </div>
          </li>
        ))}
      </ul>
    </ListFrame>
  );
}
