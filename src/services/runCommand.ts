import { getActiveModule, navigateTo } from '../stores/useNavigationStore';
import { askChat } from './chat';
import { desktop } from './desktop';
import { IntentRouter } from './intentRouter';
import { askJarvis } from './jarvis';
import { putKept } from './useAiTask';

/** What stands after ":" is the material; "this" / "buni" means the clipboard. */
const material = async (command: string): Promise<string> => {
  const after = /^[^:]{3,80}:\s*([\s\S]+)$/.exec(command)?.[1];
  if (after) return after;
  if (/(^|\s)(buni|shuni|ushbu|this|it|это|этот)(\s|$)/i.test(command)) {
    return navigator.clipboard.readText().catch(() => '');
  }
  return '';
};

/** Opens the module a command belongs to and fills in what the command says. */
export const runCommand = async (command: string) => {
  // "Jarvis, ..." from anywhere, or anything said while its screen is open.
  const called = /^\s*(?:hey |ey |эй )?(?:jarvis|jarviz|djarvis|джарвис|жарвис)[\s,.!:]*([\s\S]*)$/i.exec(command);
  if (called || getActiveModule() === 'jarvis') {
    navigateTo('jarvis');
    return askJarvis(called ? called[1] : command);
  }
  // The material after ":" must not decide where the command goes.
  const head = IntentRouter.routeCommand(command.replace(/:[\s\S]*$/, ''));
  const { intent, parameters } = head.intent === 'ask_ai' ? IntentRouter.routeCommand(command) : head;
  const text = ['translate', 'rewrite'].includes(intent) ? await material(command) : '';
  const instruction = command.replace(/:[\s\S]*$/, '').trim();
  if (intent === 'translate') {
    putKept('tr.target', parameters.targetLang);
    if (text) putKept('tr.text', text);
  } else if (intent === 'rewrite') {
    putKept('rw.extra', instruction);
    if (text) putKept('rw.text', text);
  } else if (intent === 'file_ai') putKept('file.question', command);
  else if (intent === 'study_mode') {
    const topic = /:\s*(.+)$/.exec(command)?.[1] 
      ?? /^(.+?)\s+(?:bo['‘’ʻ]yicha|haqida|mavzusida)(?:\s|$)/i.exec(command)?.[1]
      ?? /\s(?:about|on|про|о|об|по)\s+(.+?)[.?!]*$/i.exec(command)?.[1];
    if (topic) putKept('study.topic', topic);
    const count = /(\d{1,3})/.exec(instruction)?.[1];
    if (count) putKept('study.count', Number(count));
  }
  if (intent === 'screenshot_ai') {
    const image = await desktop()?.captureScreen().catch(() => null);
    if (image) {
      putKept('shot.full', image);
      putKept('shot.image', image);
      putKept('shot.question', command);
    }
  }
  navigateTo(intent);
  if (intent === 'ask_ai') askChat(command);
};
