import { validateHelpChapters, type HelpChapter, type HelpTopic } from './help-topic';
import { appLayoutTopic, gettingStartedChapter } from './chapters/getting-started';
import { dailyWorkChapter } from './chapters/daily-work';
import { accountingSetupChapter } from './chapters/accounting-setup';
import { dataChapter } from './chapters/data-and-backups';
import { templatesChapter } from './chapters/templates';
import { excelChapter } from './chapters/excel';
import { toolsChapter } from './chapters/tools';

export const helpChapters: readonly HelpChapter[] = validateHelpChapters([
  gettingStartedChapter,
  dailyWorkChapter,
  accountingSetupChapter,
  dataChapter,
  templatesChapter,
  excelChapter,
  toolsChapter,
]);

/** The topic with this id; the first topic of the first chapter when the id is unknown or empty. */
export function findHelpTopic(topicId: string): HelpTopic {
  for (const chapter of helpChapters) {
    const topic = chapter.topics.find((candidate) => candidate.id === topicId);
    if (topic) return topic;
  }
  return appLayoutTopic;
}
