'use client';

import * as React from 'react';
import { Check, CheckCheck, Loader2, Paperclip, Play, SendHorizontal } from 'lucide-react';

import { LIMITS, SAMPLE_FRAMES, type SampleFrame } from '@/lib/demo/hub/live-samples';

/**
 * The chat the video is posted in, drawn to read as a messaging app.
 *
 * It is the input to the demo, not decoration: the visitor picks a clip the
 * way they would attach one, types a caption where a caption goes, and sends.
 * What happens next is shown beside it, and the bot's reply lands back here.
 * Everyone in the chat is invented, and the clips are drawings.
 */

interface ChatLine {
  from: string;
  text: string;
  time: string;
}

/** A few earlier lines, so the chat reads as a chat. Keyed by chat name. */
const HISTORY: Record<string, ChatLine[]> = {
  'Alder residence · build': [
    { from: 'Office', text: 'Steel delivery is booked for tomorrow morning.', time: '8:02' },
    { from: 'Site supervisor', text: 'Gate code is unchanged. Send a clip when the dig is done.', time: '8:10' },
  ],
  'Field crew': [
    { from: 'Office', text: 'Reminder: say which job in the caption, this chat covers all of them.', time: '7:45' },
    { from: 'Plumber', text: 'On my way to the second site.', time: '7:58' },
  ],
};

const MEMBERS: Record<string, number> = { 'Alder residence · build': 6, 'Field crew': 14 };

const initials = (name: string) => name.split(/[\s·]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

export type SendPhase = 'idle' | 'uploading' | 'delivered';

export interface SentMessage {
  frame: SampleFrame;
  caption: string;
}

export interface TelegramChatProps {
  frame: SampleFrame;
  caption: string;
  onCaption: (value: string) => void;
  onPickFrame: (id: string) => void;
  onSend: () => void;
  phase: SendPhase;
  sent: SentMessage | null;
  /** What the bot says back once the video is filed or handed over. */
  reply: string | null;
  busy: boolean;
}

function Clip({ frame, uploading }: { frame: SampleFrame; uploading: boolean }) {
  return (
    <span className="relative block overflow-hidden rounded-lg">
      {/* Plain img: a local SVG drawing, nothing for the optimiser to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={frame.svg} alt={`Drawing standing in for a site video: ${frame.title}`} width={800} height={450} className="aspect-video w-full object-cover" />
      <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
        <span className="flex size-10 items-center justify-center rounded-full bg-black/55 text-white">
          {uploading ? <Loader2 className="size-5 animate-spin" /> : <Play className="size-5 translate-x-px fill-current" />}
        </span>
      </span>
      <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] tabular-nums text-white">
        0:{String(frame.seconds).padStart(2, '0')} · {frame.sizeMb} MB
      </span>
    </span>
  );
}

export default function TelegramChat({ frame, caption, onCaption, onPickFrame, onSend, phase, sent, reply, busy }: TelegramChatProps) {
  const chat = sent && phase !== 'idle' ? sent.frame.chat : frame.chat;
  const sender = sent && phase !== 'idle' ? sent.frame.sender : frame.sender;
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // Keep the newest message in view, inside the chat only: the page itself
  // must not jump when a message arrives.
  React.useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [phase, reply, chat]);

  return (
    <div className="flex h-full min-h-[30rem] flex-col overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700">
      {/* Chat header */}
      <div className="flex items-center gap-3 bg-white px-4 py-2.5 dark:bg-[#17212b]">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#3390ec] text-xs font-semibold text-white">
          {initials(chat)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{chat}</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">{MEMBERS[chat] ?? 8} members, 1 bot</span>
        </span>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto bg-[#dfe8d5] px-3 py-3 dark:bg-[#0e1621]" aria-live="polite">
        {(HISTORY[chat] ?? []).map(line => (
          <div key={line.text} className="max-w-[85%] rounded-xl rounded-bl-sm bg-white px-3 py-1.5 text-sm text-gray-900 shadow-sm dark:bg-[#182533] dark:text-gray-100">
            <span className="block text-xs font-semibold text-[#3390ec]">{line.from}</span>
            {line.text}
            <span className="ml-2 float-right mt-1 text-[10px] text-gray-400">{line.time}</span>
          </div>
        ))}

        {sent && phase !== 'idle' && (
          <div className="ml-auto w-[78%] max-w-xs rounded-xl rounded-br-sm bg-[#effdde] p-1 text-sm text-gray-900 shadow-sm dark:bg-[#2b5278] dark:text-gray-100">
            <span className="block px-2 pb-1 pt-0.5 text-xs font-semibold text-emerald-700 dark:text-sky-200">{sender}</span>
            <Clip frame={sent.frame} uploading={phase === 'uploading'} />
            <span className="flex items-end gap-2 px-2 pb-0.5 pt-1">
              <span className="min-w-0 flex-1 break-words">{sent.caption || <span className="text-gray-400 dark:text-gray-300/60">No caption</span>}</span>
              <span className="flex shrink-0 items-center gap-0.5 text-[10px] text-emerald-700/80 dark:text-sky-200/80">
                8:31
                {phase === 'uploading' ? <Check className="size-3" aria-label="Sending" /> : <CheckCheck className="size-3" aria-label="Delivered" />}
              </span>
            </span>
          </div>
        )}

        {reply && (
          <div className="max-w-[85%] rounded-xl rounded-bl-sm bg-white px-3 py-1.5 text-sm text-gray-900 shadow-sm dark:bg-[#182533] dark:text-gray-100">
            <span className="block text-xs font-semibold text-[#3390ec]">Hub bot</span>
            {reply}
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-gray-200 bg-white px-3 py-2.5 dark:border-gray-700 dark:bg-[#17212b]">
        <fieldset>
          <legend className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
            <Paperclip className="size-3.5" aria-hidden="true" />
            Attach a clip
          </legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {SAMPLE_FRAMES.map(option => (
              <button
                key={option.id}
                type="button"
                onClick={() => onPickFrame(option.id)}
                aria-pressed={option.id === frame.id}
                disabled={busy}
                className={`overflow-hidden rounded-lg border text-left transition-colors disabled:opacity-60 ${
                  option.id === frame.id
                    ? 'border-[#3390ec] ring-1 ring-[#3390ec]'
                    : 'border-gray-200 hover:border-gray-400 dark:border-gray-700'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={option.svg} alt="" width={800} height={450} className="aspect-video w-full object-cover" />
                <span className="block px-1.5 py-1 text-[11px] leading-tight text-gray-600 dark:text-gray-300">{option.title}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="mt-2 flex items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Caption</span>
            <input
              type="text"
              value={caption}
              maxLength={LIMITS.caption}
              onChange={e => onCaption(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !busy) onSend(); }}
              placeholder="Add a caption… try “Birch residence, steel done”"
              className="w-full rounded-full border border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-900 placeholder:text-gray-400 dark:border-gray-700 dark:bg-[#242f3d] dark:text-gray-100"
            />
          </label>
          <button
            type="button"
            onClick={onSend}
            disabled={busy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#3390ec] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#2b7fd3] disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <SendHorizontal className="size-4" aria-hidden="true" />}
            {busy ? 'Sending…' : 'Send video'}
          </button>
        </div>
        <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
          Posting as {frame.sender} in {frame.chat}.
        </p>
      </div>
    </div>
  );
}
