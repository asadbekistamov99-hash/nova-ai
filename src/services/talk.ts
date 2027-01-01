import { navigateTo } from '../stores/useNavigationStore';
import { setRobotState } from '../stores/useRobotStore';
import { getSettings } from '../stores/useSettingsStore';
import { getLanguage, t } from '../stores/useLanguageStore';
import { explainError } from './aiAccess';
import { desktop } from './desktop';
import { hasSpoken, hear, isSpeaking, onHeard, soFar, stopHearing } from './ears';
import { canHearHere, hearHere } from './localSpeech';
import { quickCommand } from './quick';
import { answerJarvis, askJarvis, JARVIS_ASK, JARVIS_BUSY, JarvisAsk, noteJarvis, onJarvisAsk, stopJarvis } from './jarvis';
import { isRecording, speechToText } from './recorder';
import { putKept, readKept } from './useAiTask';
import { STOP_WORDS, yesOrNo } from './utterance';
import { chime, greet, speak, stopSpeaking } from './voice';

/** off, or what the conversation is at. */
export type TalkState = 'off' | 'listening' | 'understanding' | 'working' | 'speaking';
export const TALK = 'talk.state';
/** What is being said, written down while it is said. */
export const TALK_TEXT = 'talk.text';

/** The name it was called by, which speech to text often hands on with the sentence. */
export const CALLED = /^\W*(?:(?:hey|hay|hei|ey|xey|hi|ok|okay|хей|хэй|эй|окей)\W+)?(?:nova|нова)(?:\s*(?:ai|ии))?(?=$|[\s,.!?:])[\s,.!?:]*/i;

let round = 0;
export const talking = () => readKept<TalkState>(TALK, 'off') !== 'off';
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const say = async (text: string) => {
  if (getSettings().novaSpeaks && text) await speak(text);
};

/** Shows the words as they come, where speech is understood on this computer. */
const writeAlong = async (own: number, sound: Promise<Blob | null>): Promise<Blob | null> => {
  let open = canHearHere();
  const writing = (async () => {
    while (open) {
      const heard = soFar();
      const text = heard && (await hearHere(heard).catch(() => null))?.text;
      if (open && text && own === round) putKept(TALK_TEXT, text.replace(CALLED, ''));
      await pause(300);
    }
  })();
  const blob = await sound;
  open = false;
  void writing;
  return blob;
};

/** One sentence as text; null when nobody spoke. called: right after the name, with music that was paused for it or without. */
const sentence = async (own: number, patience?: number, called?: 'music' | 'quiet'): Promise<string | null> => {
  putKept(TALK_TEXT, '');
  putKept(TALK, 'listening');
  setRobotState('LISTENING');
  let sound = hear(patience);
  if (called) {
    // Whoever goes straight on after the name is not interrupted. The music itself counts as sound until it has stopped.
    await pause(called === 'music' ? 700 : 450);
    if (own !== round) return null;
    if (!(called === 'music' ? isSpeaking() : hasSpoken())) {
      stopHearing(); // it must not take its own voice for the user's
      if (getSettings().novaSpeaks) await greet();
      else await chime(true);
      if (own !== round) return null;
      sound = hear(patience);
    }
  } else if (own === round) chime(true);
  const blob = await writeAlong(own, sound);
  if (own !== round || !blob) return null;
  putKept(TALK, 'understanding');
  setRobotState('THINKING');
  return speechToText(blob, getLanguage(), 'plain', (text) => {
    const quick = quickCommand(text.replace(CALLED, ''));
    return (!!quick && !quick.guess) || STOP_WORDS.test(text);
  });
};

/** "Stop Nova": ends whatever is going on, the conversation as well as the task. */
export const stopNova = () => {
  const active = talking() || readKept(JARVIS_BUSY, false);
  round += 1;
  stopSpeaking();
  stopHearing();
  if (readKept(JARVIS_BUSY, false)) stopJarvis();
  putKept(TALK, 'off');
  setRobotState('IDLE');
  if (active) chime(false);
};

const converse = async () => {
  round += 1;
  const own = round;
  putKept(TALK, 'listening');
  // Everything happens in the notch; the window comes only when there is none.
  if (!getSettings().notchEnabled) {
    desktop()?.jarvis?.show();
    navigateTo('jarvis');
  }
  const music = await desktop()?.jarvis?.quiet(true);
  let unclear = 0;
  try {
    for (let first = true; ; first = false) {
      const text = await sentence(own, 8, first ? (music ? 'music' : 'quiet') : undefined);
      if (own !== round) return;
      if (text === null) break;
      const task = text.replace(CALLED, '').trim();
      if (STOP_WORDS.test(task)) {
        // Said over music that only waits for this talk to end, it means the music.
        if (music && !/nova|нова/i.test(task)) await desktop()?.jarvis?.do('music', { do: 'pause' }, true, true);
        return stopNova();
      }
      if (!task) {
        noteJarvis(t('jarvis.notHeard'));
        if ((unclear += 1) > 1) break;
        continue;
      }
      unclear = 0;
      putKept(TALK, 'working');
      const answer = await askJarvis(task);
      if (own !== round) return;
      putKept(TALK, 'speaking');
      setRobotState('SPEAKING');
      if (!quickCommand(task)) await say(answer);
      if (own !== round) return;
      // It listens on only for an answer to its own question; for anything else it is called again.
      if (!/\?[\s)"»”]*$/.test(answer)) break;
    }
    chime(false);
  } catch (e) {
    if (own !== round) return;
    const problem = explainError(e);
    noteJarvis(problem);
    await say(problem);
  }
  if (own !== round) return;
  putKept(TALK, 'off');
  setRobotState('IDLE');
};

/** In a conversation a question is asked aloud and answered aloud. What may not be undone is only agreed to with the mouse. */
const askAloud = async (ask: JarvisAsk) => {
  if (!talking()) return;
  const own = round;
  const open = () => own === round && readKept(JARVIS_ASK, null) === ask;
  const question = t(ask.tool === 'publish' ? 'jarvis.askPublish' : { change: 'jarvis.askChange', risky: 'jarvis.askRisky', screen: 'jarvis.sayScreen', send: 'jarvis.askSend' }[ask.level]);
  putKept(TALK, 'speaking');
  await say(ask.level === 'risky' ? `${question} ${t('jarvis.sayClick')}` : `${t(`jarvis.tools.${ask.tool}`)}. ${question}`);
  for (let i = 0; i < 2 && open() && ask.level !== 'risky'; i += 1) {
    const text = await sentence(own, 10).catch(() => null);
    if (!open()) return;
    if (text !== null && STOP_WORDS.test(text.replace(CALLED, ''))) return stopNova();
    const answer = text === null ? null : yesOrNo(text.replace(CALLED, ''));
    if (answer !== null) {
      putKept(TALK, 'working');
      return answerJarvis(answer);
    }
  }
  if (open()) putKept(TALK, 'working');
};

export const setUpTalk = () => {
  onJarvisAsk(askAloud);
  onHeard((what) => {
    if (what === 'stop') return stopNova();
    if (isRecording()) return; // a meeting or dictation is being taken down
    if (readKept<TalkState>(TALK, 'off') === 'speaking') return stopSpeaking(); // enough; it listens next
    if (!talking() && !readKept(JARVIS_BUSY, false)) converse().finally(() => !talking() && desktop()?.jarvis?.quiet(false));
  });
};
