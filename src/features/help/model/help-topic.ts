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

export type HelpScreenshot = {
  readonly src: string;
  readonly alt: string;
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
