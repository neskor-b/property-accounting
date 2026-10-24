import type { LinkProps } from '@tanstack/react-router';

/** A route the reader can open from a step; typed by the registered route tree. */
export type HelpLink = {
  readonly label: string;
  readonly link: Pick<LinkProps, 'to' | 'search'>;
};

export type HelpStep = {
  readonly text: string;
  readonly open?: HelpLink;
};

export type HelpScreenshotCallout = {
  readonly step: number;
  readonly x: number;
  readonly y: number;
};

export type HelpScreenshot = {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly callouts?: readonly HelpScreenshotCallout[];
};

/** One how-to instruction: a single task the reader wants to finish. */
export type HelpTopic = {
  readonly id: string;
  readonly title: string;
  /** The situation in which the reader looks for this instruction. */
  readonly when: string;
  readonly steps: readonly HelpStep[];
  readonly screenshots?: readonly HelpScreenshot[];
  /** What the screen shows once the steps are done. */
  readonly result: string;
  readonly pitfalls?: readonly string[];
};

export type HelpChapter = {
  readonly id: string;
  readonly title: string;
  readonly topics: readonly HelpTopic[];
};

function authoringError(input: {
  readonly chapterId: string;
  readonly topicId: string;
  readonly screenshotId: string;
  readonly field: string;
}): Error {
  return new Error(
    `Некоректна довідка: розділ «${input.chapterId}», тема «${input.topicId}», ` +
      `скріншот «${input.screenshotId}», поле «${input.field}»`,
  );
}

/** Validates authored screenshot references and returns the same immutable help registry. */
export function validateHelpChapters(
  chapters: readonly HelpChapter[],
): readonly HelpChapter[] {
  for (const chapter of chapters) {
    for (const topic of chapter.topics) {
      const screenshotIds = new Set<string>();
      for (const screenshot of topic.screenshots ?? []) {
        if (screenshotIds.has(screenshot.id)) {
          throw authoringError({
            chapterId: chapter.id,
            topicId: topic.id,
            screenshotId: screenshot.id,
            field: 'id (повтор)',
          });
        }
        screenshotIds.add(screenshot.id);
        for (const callout of screenshot.callouts ?? []) {
          if (
            !Number.isInteger(callout.step) ||
            callout.step < 1 ||
            callout.step > topic.steps.length
          ) {
            throw authoringError({
              chapterId: chapter.id,
              topicId: topic.id,
              screenshotId: screenshot.id,
              field: 'callouts.step',
            });
          }
          for (const coordinate of ['x', 'y'] as const) {
            const value = callout[coordinate];
            if (!Number.isFinite(value) || value < 0 || value > 100) {
              throw authoringError({
                chapterId: chapter.id,
                topicId: topic.id,
                screenshotId: screenshot.id,
                field: `callouts.${coordinate}`,
              });
            }
          }
        }
      }
    }
  }
  return chapters;
}
