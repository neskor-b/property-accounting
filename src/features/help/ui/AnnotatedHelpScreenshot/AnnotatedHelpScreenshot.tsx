import { useState } from 'react';
import { Modal } from 'antd';
import type { HelpScreenshot } from '../../model/help-topic';
import styles from './AnnotatedHelpScreenshot.module.css';

type AnnotatedHelpScreenshotProps = {
  readonly screenshot: HelpScreenshot;
};

function ScreenshotSurface({ screenshot }: AnnotatedHelpScreenshotProps) {
  return (
    <div className={styles.surface}>
      <img className={styles.image} src={screenshot.src} alt={screenshot.alt} />
      <div className={styles.calloutLayer} aria-hidden="true">
        {screenshot.callouts?.map((callout) => (
          <span
            key={`${callout.step}:${callout.x}:${callout.y}`}
            className={`${styles.callout} ${
              callout.y < 14 ? styles.calloutBelow : styles.calloutAbove
            }`}
            style={{ left: `${callout.x}%`, top: `${callout.y}%` }}
          >
            {callout.step}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Renders one help screenshot with step callouts and owns its enlarged modal view. */
export function AnnotatedHelpScreenshot({ screenshot }: AnnotatedHelpScreenshotProps) {
  const [open, setOpen] = useState(false);
  const hasCallouts = (screenshot.callouts?.length ?? 0) > 0;

  return (
    <figure className={styles.figure}>
      <button
        type="button"
        className={styles.trigger}
        aria-label={`Збільшити: ${screenshot.alt}`}
        onClick={() => setOpen(true)}
      >
        <ScreenshotSurface screenshot={screenshot} />
      </button>
      <figcaption className={styles.caption}>
        <span>{screenshot.alt}</span>
        {hasCallouts ? (
          <span className={styles.calloutExplanation}>
            Цифри на зображенні відповідають номерам кроків.
          </span>
        ) : null}
      </figcaption>
      <Modal
        open={open}
        title={screenshot.alt}
        closable={{ 'aria-label': 'Закрити' }}
        footer={null}
        width="min(1200px, calc(100vw - 48px))"
        onCancel={() => setOpen(false)}
      >
        <ScreenshotSurface screenshot={screenshot} />
      </Modal>
    </figure>
  );
}
