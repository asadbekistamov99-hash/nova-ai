import { desktop } from './desktop';
import { Rang, RANG, Reminder, addReminder, takeDue } from './memory';
import { isRecording } from './recorder';
import { putKept, readKept } from './useAiTask';
import { chime, speak } from './voice';
import { getSettings } from '../stores/useSettingsStore';
import { t } from '../stores/useLanguageStore';

/** True while Nova listens or speaks, when it should not talk over itself. */
let engaged: () => boolean = () => false;
let speaking: Promise<unknown> = Promise.resolve();

const ring = (r: Reminder) => {
  putKept(RANG, [...readKept<Rang[]>(RANG, []), { id: Date.now() + Math.random(), text: r.text, at: r.at }]);
  desktop()?.remind(t('jarvis.extras.reminder'), r.text);
  speaking = speaking.then(async () => {
    if (isRecording() || engaged()) return;
    await chime(true);
    if (getSettings().novaSpeaks) await speak(`${t('jarvis.extras.reminder')}: ${r.text}`);
  }).catch(() => undefined);
};

export const answerRang = (rang: Rang, later = false) => {
  putKept(RANG, readKept<Rang[]>(RANG, []).filter((r) => r.id !== rang.id));
  if (later) addReminder(rang.text, Date.now() + 10 * 60_000);
};

export const setUpReminders = (isEngaged: typeof engaged) => {
  engaged = isEngaged;
  const look = () => takeDue().forEach(ring);
  look();
  const timer = setInterval(look, 2000);
  return () => clearInterval(timer);
};
