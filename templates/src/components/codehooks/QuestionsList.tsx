import { QUESTIONS_LIST_HOOK } from '@/constants/listBlocks';
import { classNames } from '@/utils/helpers';
import { grouped, listWords, shownItems } from '@/utils/listBlocks';
import {
  Heading,
  ListFrame,
  LongText,
  type ListBlockProps,
} from './ListBlockParts';

const CSS = `
.t8k-questions{max-width:820px}
.t8k-questions>li{border-top:1px solid currentColor}
.t8k-questions>li:last-child{border-bottom:1px solid currentColor}
.t8k-questions details>summary{display:flex;justify-content:space-between;gap:24px;padding:20px 0;cursor:pointer;list-style:none}
.t8k-questions details>summary:after{content:"";flex:none;width:12px;height:12px;margin:6px 4px 0 0;border:solid currentColor;border-width:0 3px 3px 0;transform:rotate(45deg)}
.t8k-questions details[open]>summary:after{transform:rotate(225deg);margin-top:12px}
.t8k-questions .t8k-list-text{padding-bottom:24px}
.t8k-questions-open>li{padding:24px 0}
.t8k-questions-open .t8k-list-text{padding:10px 0 0}
@media (prefers-reduced-motion:no-preference){.t8k-questions details>summary:after{transition:transform .15s}}
`;

export default function QuestionsList({
  options,
  items: nodes,
  now,
  lang = 'en',
}: ListBlockProps) {
  const { items } = shownItems(QUESTIONS_LIST_HOOK, options, nodes, [], now);
  if (items.length === 0) return null;
  const words = listWords(lang);
  const folded = options.layout === 'folded';
  const top = options.title ? 1 : 0;
  return (
    <ListFrame options={options} css={CSS}>
      {grouped(items, options.slugs.length > 0).map((group) => {
        const above = top + (group.name ? 1 : 0);
        const answer = (text: string, about: string) => (
          <LongText text={text} more={words.more} about={about} whole />
        );
        return (
          <div key={group.name} className="t8k-list-part">
            {group.name && (
              <Heading above={top} className="t8k-list-group">
                {group.name}
              </Heading>
            )}
            <ul
              className={classNames(
                't8k-questions',
                folded ? '' : 't8k-questions-open'
              )}
            >
              {group.items.map((item) => (
                <li key={item.slug}>
                  {folded ? (
                    <details>
                      <summary>
                        <Heading above={above} className="t8k-list-name">
                          {item.title}
                        </Heading>
                      </summary>
                      {answer(item.text, item.title)}
                    </details>
                  ) : (
                    <>
                      <Heading above={above} className="t8k-list-name">
                        {item.title}
                      </Heading>
                      {answer(item.text, item.title)}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </ListFrame>
  );
}
