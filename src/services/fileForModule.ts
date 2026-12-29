import { navigateTo } from '../stores/useNavigationStore';
import { t } from '../stores/useLanguageStore';
import { triggerRobotPulse } from '../stores/useRobotStore';
import { recogniseFiles } from '../modules/ocr/OcrView';
import { importFile } from '../modules/test/importFile';
import { addTest, getState, load, setState } from '../modules/test/store';
import { readDocumentText } from './documentText';
import { putKept } from './useAiTask';

/** Opens a file from the notch shelf in one of the modules. */
export const openFileInModule = async ({ name, bytes, module }: { name: string; bytes: Uint8Array; module: 'file_ai' | 'test_master' | 'ocr' }) => {
  const file = new File([bytes as BlobPart], name);
  navigateTo(module);
  if (module === 'ocr') return recogniseFiles([/\.pdf$/i.test(name) ? file : new File([bytes as BlobPart], name, { type: 'image/*' })]);
  try {
    if (module === 'file_ai') {
      putKept('file.doc', { name, text: await readDocumentText(file) });
      return;
    }
    await load();
    const result = await importFile(file);
    // A test in progress is not pushed aside; the new one waits in the library.
    if (getState().screen === 'run') addTest(result.title, result.questions);
    else setState({ pending: [result], importErrors: [], screen: 'preview' });
  } catch (e) {
    const code = (e as Error)?.message;
    const known = ['no-questions', 'scanned-pdf', 'unsupported', 'no-text', 'doc-desktop-only'].includes(code) ? code : 'broken';
    triggerRobotPulse('ERROR', 2000);
    if (module === 'test_master' && getState().screen !== 'run') setState({ importErrors: [{ name, code: known }], screen: 'library' });
    if (module === 'file_ai') {
      putKept('file.doc', null);
      putKept('task:file', { busy: false, output: '', error: `${name}: ${t(`test.errors.${known}`)}`, truncated: false });
    }
  }
};
