import { desktop } from './desktop';
import { answerJarvis, askJarvis, JARVIS_ASK, JARVIS_BUSY, JARVIS_LOG, JARVIS_NOTE, JarvisAsk, JarvisItem } from './jarvis';
import { stopNova, TALK, TALK_TEXT, TalkState } from './talk';
import { readKept, watchKept } from './useAiTask';

/** What the notch shows of Nova, so that the window of the app can stay closed. */
export interface NovaBar {
  active: boolean;
  at: TalkState;
  /** What the user said, and Nova's newest words or step. */
  you: string;
  text: string;
  step?: { tool: string; detail: string };
  failed?: boolean;
  ask?: JarvisAsk & { id: number };
}
export type NovaAct = { task: string } | { stop: true } | { answer: boolean; id: number };

/** A task typed in the notch is shown there as well. */
let typed = false;
let from = 0;
let askId = 0;
let lastAsk: JarvisAsk | null = null;
let sent = '';

const look = (): NovaBar => {
  const talk = readKept<TalkState>(TALK, 'off');
  const busy = readKept(JARVIS_BUSY, false);
  const ask = readKept<JarvisAsk | null>(JARVIS_ASK, null);
  if (ask !== lastAsk) {
    lastAsk = ask;
    askId += 1;
  }
  const active = talk !== 'off' || typed;
  const items = readKept<JarvisItem[]>(JARVIS_LOG, []);
  if (!active && !sent.includes('"active":true')) from = items.at(-1)?.id ?? 0;
  const mine = items.filter((i) => i.id > from);
  const user = mine.map((i) => i.kind).lastIndexOf('user');
  const now = mine.slice(user + 1).filter((i) => i.text).at(-1);
  return {
    active,
    // After a click on a button the microphone is no longer waited for.
    at: busy && !ask ? 'working' : talk,
    you: ((!busy && talk !== 'speaking' && readKept(TALK_TEXT, '').replace(/^.+(?=.{56}$)/s, '…')) || mine[user]?.text || '').slice(-300),
    text: now && now.kind !== 'step' ? now.text.slice(0, 1500) : busy ? readKept(JARVIS_NOTE, '') : '',
    ...(now?.kind === 'step' ? { step: { tool: now.tool ?? '', detail: now.text.split('\n')[0].slice(0, 200) } } : {}),
    ...(now?.kind === 'error' ? { failed: true } : {}),
    ...(ask && active ? { ask: { ...ask, id: askId } } : {}),
  };
};

export const setUpNovaBar = () => {
  const api = desktop()?.jarvis;
  if (!api) return;
  const tell = () => {
    const bar = look();
    const text = JSON.stringify(bar);
    if (text === sent) return;
    const idle = !bar.active && !sent.includes('"active":true');
    sent = text;
    if (!idle) api.bar(bar);
  };
  const offKept = watchKept(tell);
  const offAct = api.onAct((act) => {
    if ('task' in act) {
      if (readKept(JARVIS_BUSY, false)) return;
      typed = true;
      askJarvis(act.task).finally(() => {
        typed = false;
        tell();
      });
    } else if ('stop' in act) stopNova();
    // An answer counts only for the question that was on the screen.
    else if (readKept(JARVIS_ASK, null) && act.id === askId) answerJarvis(act.answer);
  });
  return () => {
    offKept();
    offAct();
  };
};
