import { setRobotState, triggerRobotPulse } from '../stores/useRobotStore';
import { getSettings } from '../stores/useSettingsStore';
import { t } from '../stores/useLanguageStore';
import { explainError, getAccess, resolveModel } from './aiAccess';
import { sendChat } from './aiProviders';
import { putKept, readKept } from './useAiTask';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  time: number;
  error?: boolean;
}

export const CHAT_KEY = 'ask.messages';
export const CHAT_BUSY = 'ask.busy';
let conversation = 0;
let nextId = 0;

const add = (sender: ChatMessage['sender'], text: string, error = false) =>
  putKept(CHAT_KEY, [...readKept<ChatMessage[]>(CHAT_KEY, []), { id: `m${(nextId += 1)}`, sender, text, time: Date.now(), error }]);

export const clearChat = () => {
  conversation += 1;
  putKept(CHAT_KEY, []);
  putKept(CHAT_BUSY, false);
};

/** Lives outside the Ask AI screen, so an answer arrives even after leaving it. */
export const askChat = async (question: string) => {
  const text = question.trim();
  if (!text || readKept(CHAT_BUSY, false)) return;
  const messages = readKept<ChatMessage[]>(CHAT_KEY, []);
  // A failed question and its error message are not part of the conversation.
  const history = messages.filter((m, i) => !m.error && !messages[i + 1]?.error);
  const own = conversation;
  add('user', text);
  putKept(CHAT_BUSY, true);
  setRobotState('THINKING');
  try {
    const access = getAccess(getSettings());
    // Every question sends the conversation again; a long one would eat up the free tokens of the day.
    if (access.freeOnly) {
      let size = 0;
      const fits = [...history].reverse().findIndex((m) => (size += m.text.length) > 24000);
      if (fits >= 0) history.splice(0, history.length - fits);
      while (history[0]?.sender === 'assistant') history.shift();
    }
    const reply = await sendChat(access, await resolveModel(access), [
      ...history.map((m) => ({ role: m.sender, content: m.text })),
      { role: 'user' as const, content: text },
    ]);
    if (own !== conversation) return;
    add('assistant', reply.text + (reply.truncated ? `\n\n[${t('aiTools.truncated')}]` : ''));
    triggerRobotPulse('SPEAKING', 1500);
  } catch (e) {
    if (own !== conversation) return;
    add('assistant', explainError(e), true);
    triggerRobotPulse('ERROR', 2000);
  } finally {
    if (own === conversation) putKept(CHAT_BUSY, false);
  }
};
