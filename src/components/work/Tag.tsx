import * as React from 'react';

/**
 * The one small label used across the case-study demos.
 *
 * Every tag is the same shape, size and weight, and every tag has the dot, so
 * two tags side by side never differ in outline. Meaning is carried by the
 * word and the dot's colour, not by a different coloured pill per screen, so a
 * status reads the same wherever it appears.
 */
export type TagTone = 'neutral' | 'good' | 'attention' | 'stop' | 'live';

const DOT: Record<TagTone, string> = {
  neutral: 'bg-gray-300 dark:bg-gray-600',
  good: 'bg-emerald-600 dark:bg-emerald-400',
  attention: 'bg-amber-500 dark:bg-amber-400',
  stop: 'bg-orange-600 dark:bg-orange-400',
  live: 'bg-[var(--color-brand)]',
};

/**
 * Width belongs to the set a tag is drawn from, not to its own text.
 *
 * among  every label this tag could show in its section. The tag is as wide
 *        as the longest of them, so a column of statuses lines up whichever
 *        one each row happens to hold, and no wider than that.
 * full   fills its cell, for tags laid out on an equal-column grid.
 *
 * With neither, the tag hugs its text: right for a one-off label and for
 * values that are data (a quote, a timestamp, a model name).
 */
export type TagWidth = 'full' | 'fit';

export interface TagProps {
  tone?: TagTone;
  width?: TagWidth;
  among?: readonly string[];
  children: React.ReactNode;
  className?: string;
}

export default function Tag({ tone = 'neutral', width = 'fit', among, children, className = '' }: TagProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] font-medium leading-4 text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 ${width === 'full' ? 'w-full' : ''} ${className}`}
    >
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${DOT[tone]}`} />
      {among ? (
        <span className="grid min-w-0">
          <span className="col-start-1 row-start-1 truncate">{children}</span>
          {among.map(label => (
            // The label is drawn by CSS from the attribute, so it sizes the tag
            // without putting a second copy of the words in the page's text.
            <span
              key={label}
              aria-hidden="true"
              data-label={label}
              className="invisible col-start-1 row-start-1 h-0 overflow-hidden whitespace-nowrap after:content-[attr(data-label)]"
            />
          ))}
        </span>
      ) : (
        <span className="min-w-0 truncate">{children}</span>
      )}
    </span>
  );
}
