import {
  EVENTS_LIST_HOOK,
  NEWS_LIST_HOOK,
  PEOPLE_LIST_HOOK,
  QUESTIONS_LIST_HOOK,
  parseListOptions,
  type ListHook,
} from '@/constants/listBlocks';
import EventsList from './EventsList';
import NewsList from './NewsList';
import PeopleList from './PeopleList';
import QuestionsList from './QuestionsList';
import type { ListBlockProps } from './ListBlockParts';

const BLOCKS = {
  [PEOPLE_LIST_HOOK]: PeopleList,
  [NEWS_LIST_HOOK]: NewsList,
  [EVENTS_LIST_HOOK]: EventsList,
  [QUESTIONS_LIST_HOOK]: QuestionsList,
};

// Any of the four, by its id. The options are as the pane keeps them.
export default function ListBlock({
  hook,
  options,
  ...rest
}: Omit<ListBlockProps, 'options'> & {
  hook: ListHook;
  options: string | Record<string, unknown> | null | undefined;
}) {
  const Block = BLOCKS[hook];
  return <Block options={parseListOptions(hook, options)} {...rest} />;
}
