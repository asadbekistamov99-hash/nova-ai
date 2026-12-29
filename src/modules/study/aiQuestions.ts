import { parseText } from '../test/parser';
import { Question, uid } from '../test/types';

const str = { type: 'string', minLength: 1 };
const list = (properties: Record<string, unknown>, count: number) => ({
  type: 'object',
  required: ['items'],
  properties: {
    items: { type: 'array', minItems: count, maxItems: count, items: { type: 'object', required: Object.keys(properties), properties } },
  },
});
/** Shape forced on Ollama models, which are too small to keep to a text format. */
export const quizSchema = (count: number) =>
  list({ question: str, correct: str, wrong: { type: 'array', minItems: 3, maxItems: 3, items: str }, explanation: str }, count);
export const cardSchema = (count: number) => list({ question: str, correct: str }, count);

const same = (s: string) => s.trim().toLowerCase().replace(/[.\s]+$/, '');

const fromJson = (reply: string): Question[] | null => {
  let items: any;
  try {
    items = JSON.parse(reply)?.items;
  } catch {
    return null;
  }
  if (!Array.isArray(items)) return null;
  return items.map((q: any) => {
    const options = (Array.isArray(q?.wrong) ? q.wrong : []).map((text: unknown) => ({
      id: uid(), text: String(text).trim(), correct: false, images: [],
    }));
    options.splice(Math.floor(Math.random() * (options.length + 1)), 0, {
      id: uid(), text: String(q?.correct ?? '').trim(), correct: true, images: [],
    });
    return { id: uid(), kind: 'choice', text: String(q?.question ?? '').trim(), images: [], options, explanation: q?.explanation ? String(q.explanation) : undefined };
  });
};

/** Questions of an AI reply that can really be answered; repeats and options equal to the right one are dropped. */
export const readQuestions = (reply: string, minOptions: number): Question[] => {
  const seen = new Set<string>();
  return (fromJson(reply) ?? parseText(reply)).flatMap((q) => {
    const right = new Set(q.options.filter((o) => o.correct).map((o) => same(o.text)));
    const used = new Set<string>();
    const options = q.options.filter((o) => {
      const key = same(o.text);
      if (!key || used.has(key) || (!o.correct && right.has(key))) return false;
      used.add(key);
      return true;
    });
    const key = same(q.text);
    if (!key || seen.has(key) || !options.some((o) => o.correct) || options.length < minOptions) return [];
    seen.add(key);
    return [{ ...q, options }];
  });
};
