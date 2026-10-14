import { ArrowRightOutlined } from '@ant-design/icons';
import { Image, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import type { HelpTopic } from '../../model/help-topic';
import styles from './HelpTopicView.module.css';

type HelpTopicViewProps = {
  readonly topic: HelpTopic;
};

export function HelpTopicView({ topic }: HelpTopicViewProps) {
  return (
    <article className={styles.topic}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        {topic.title}
      </Typography.Title>

      <section className={styles.section}>
        <h3 className={styles.heading}>Коли це потрібно</h3>
        <p className={styles.text}>{topic.when}</p>
      </section>

      <section className={styles.section}>
        <h3 className={styles.heading}>Кроки</h3>
        <ol className={styles.steps}>
          {topic.steps.map((step) => (
            <li key={step.text} className={styles.step}>
              <span>{step.text}</span>
              {step.open ? (
                <Link className={styles.open} {...step.open.link}>
                  {step.open.label}
                  <ArrowRightOutlined aria-hidden="true" />
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      {topic.screenshots?.map((screenshot) => (
        <figure key={screenshot.src} className={styles.figure}>
          <Image src={screenshot.src} alt={screenshot.alt} />
          <figcaption className={styles.caption}>{screenshot.alt}</figcaption>
        </figure>
      ))}

      <section className={styles.section}>
        <h3 className={styles.heading}>Що ви побачите після</h3>
        <p className={styles.text}>{topic.result}</p>
      </section>

      {topic.pitfalls ? (
        <section className={styles.section}>
          <h3 className={styles.heading}>Типові помилки</h3>
          <ul className={styles.pitfalls}>
            {topic.pitfalls.map((pitfall) => (
              <li key={pitfall}>{pitfall}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
