// Finds words written straight into a screen, instead of taken from src/text. Those would stay in English in every
// language. It reads the code, so it also finds words that few people ever see, such as a camera error.
import { parseSync } from 'vite';

export interface Leak { line: number; text: string; why: string }
type Node = { type: string; start: number; [key: string]: unknown };

// Text a person sees or a screen reader reads. In any other attribute, such as className, words are fine.
const READ = /^(aria-(label|description|roledescription|valuetext|placeholder)|alt|title|placeholder|label|content|summary)$/;
const TECHNICAL = /^(className|style|id|href|src|d|points|viewBox|transform|fill|stroke|type|name|lang|dir|role|accept|htmlFor|aria-(describedby|labelledby|controls))$/;
const BROWSER = /^(matchMedia|querySelector|querySelectorAll|getElementById|getContext|addEventListener|createElement|import)$/;
const NAMES = /^\s*Study Pack\s*$|^(Arrow|Page|Back|Caps)[A-Z][a-z]+$|^Arrow$|^Adding by making ten$/; // the same in every language: the app's name, the names of keys, and the title of the sample pack
const LETTER = /\p{L}/u;
// Looks written for people: a word with a capital, or two words.
const PROSE = /^\W*\p{Lu}\p{Ll}+|\p{L}{2,}[^\p{L}]*\s[^\p{L}]*\p{L}{2,}|…/u, BETWEEN = /\s\p{L}{2,}\s/u; // " of ", between two values
const FORMATS = new Set(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'toDateString', 'toFixed']);

export function leaksIn(code: string): Leak[] {
  const leaks: Leak[] = [], { program, errors } = parseSync('screen.tsx', code);
  if (errors.length) throw new Error(errors[0]!.message);
  const told = new Set<string>(); // so that words kept in one place and shown in two are told once
  const add = (at: Node, text: string, why: string) => {
    if (told.has(`${at.start} ${text}`)) return;
    told.add(`${at.start} ${text}`);
    leaks.push({ line: code.slice(0, at.start).split('\n').length, text: text.trim(), why });
  };
  // seen: this value goes on the screen, so any letter counts. If not, only what looks written for people.
  const words = (at: Node, text: string, seen: boolean) => { if (!NAMES.test(text) && (seen ? LETTER.test(text) : PROSE.test(text))) add(at, text, 'not from src/text'); };

  // What a name in this file stands for, so that words kept in it are found where they are shown.
  const made = new Map<string, Node>(), followed = new Set<Node>();
  (function collect(x: unknown): void {
    if (Array.isArray(x)) { x.forEach(collect); return; }
    const n = x as Node | null;
    if (!n || typeof n !== 'object') return;
    const id = (n.id as Node | undefined)?.type === 'Identifier' ? String((n.id as Node).name) : '';
    if (id && n.type === 'VariableDeclarator' && n.init) made.set(id, n.init as Node);
    if (id && n.type === 'FunctionDeclaration') made.set(id, n);
    Object.values(n).forEach(collect);
  })(program);
  function follow(name: string, called: boolean): void {
    const n = made.get(name), isFunction = /Function/.test(n?.type ?? '');
    if (!n || followed.has(n) || isFunction !== called) return;
    followed.add(n);
    if (!isFunction) { visit(n, true); return; }
    (function returns(x: unknown): void { // what it gives back
      if (Array.isArray(x)) { x.forEach(returns); return; }
      const m = x as Node | null;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'ReturnStatement') visit(m.argument, true); else if (!/Function/.test(m.type ?? '')) Object.values(m).forEach(returns);
    })((n.body as Node).type === 'BlockStatement' ? n.body : { type: 'ReturnStatement', argument: n.body });
  }

  function visit(value: unknown, seen: boolean): void {
    if (Array.isArray(value)) { for (const v of value) visit(v, seen); return; }
    if (!value || typeof (value as Node).type !== 'string') return;
    const n = value as Node, name = (x: unknown) => String((x as Node | undefined)?.name ?? '');
    const all = (skip: string[] = [], shown = false) => { for (const [key, v] of Object.entries(n)) if (!skip.includes(key)) visit(v, shown); };
    if (n.type.startsWith('TS') && !/^TS(As|Satisfies|NonNull|Enum)/.test(n.type)) return; // types
    switch (n.type) {
      case 'ImportDeclaration': case 'ImportExpression': case 'ExportAllDeclaration': return;
      case 'JSXText': words(n, String(n.value), true); return;
      case 'Literal': if (typeof n.value === 'string') words(n, n.value, seen); return;
      case 'TemplateLiteral': for (const q of n.quasis as { value: { cooked: string } }[]) if (!seen && BETWEEN.test(q.value.cooked)) add(n, q.value.cooked, 'not from src/text'); else words(n, q.value.cooked, seen); visit(n.expressions, seen); return;
      case 'JSXElement': case 'JSXFragment': {
        const attributes = ((n.openingElement as Node | undefined)?.attributes ?? []) as Node[], value = (a: string) => attributes.find((x) => name(x.name) === a);
        // The browser writes "Choose file" and "Please fill out this field" itself, in the phone's language.
        if ((value('type')?.value as Node | undefined)?.value === 'file' && !value('hidden')) add(n, 'type="file"', 'hide it, and open it from a button or a label of your own');
        if (typeof (value('lang')?.value as Node | undefined)?.value === 'string') { visit(attributes, false); return; } // a pack's own title, marked with its language
        if (value('required')) add(n, 'required', 'check it yourself, and say what is missing');
        visit((n.openingElement as Node | undefined)?.attributes, false);
        for (const child of n.children as Node[]) visit(child.type === 'JSXExpressionContainer' ? child.expression : child, true);
        return;
      }
      case 'JSXAttribute': if (!TECHNICAL.test(name(n.name))) visit(n.value, READ.test(name(n.name))); return;
      case 'JSXExpressionContainer': case 'ParenthesizedExpression': case 'TSAsExpression': case 'TSSatisfiesExpression': case 'TSNonNullExpression': visit(n.expression, seen); return;
      case 'ConditionalExpression': visit(n.test, false); visit([n.consequent, n.alternate], seen); return;
      case 'LogicalExpression':
        if (n.operator === '&&' && /^import\.meta\.env\.DEV\b/.test(code.slice((n.left as Node).start, Number((n.left as Node).end)))) return; // never in the release
        visit(n.left, n.operator !== '&&' && seen); visit(n.right, seen); return;
      case 'BinaryExpression': if (n.operator === '+') visit([n.left, n.right], seen); return; // the others compare
      case 'SwitchCase': visit(n.consequent, false); return;
      case 'CallExpression': {
        const callee = n.callee as Node;
        if (BROWSER.test(name(callee.property ?? callee))) { visit(callee, false); return; }
        if (name(callee) === 't') { visit((n.arguments as Node[]).slice(1), true); return; } // its values are shown too
        if (seen) follow(name(callee), true);
        const whole = /Error|Message/.test(name(callee)) && /^\((?:String\((e|err|error)\)|`\$\{(e|err|error)\}`|(e|err|error))\)$/.exec(code.slice(Number(callee.end), Number(n.end)));
        if (whole) add(n, whole[1] ?? whole[2] ?? whole[3]!, 'use messageFor');
        visit(callee, false); visit(n.arguments, (seen && /^(join|concat|String)$/.test(name(callee.property ?? callee))) || /^(alert|confirm|prompt)$/.test(name(callee)) || /Error|Message/.test(name(callee)));
        return;
      }
      case 'NewExpression': visit(n.callee, false); visit(n.arguments, /Error$/.test(name(n.callee))); return;
      case 'MemberExpression': {
        const property = name(n.property);
        if (!n.computed && FORMATS.has(property)) add(n, property, 'use formatSize or formatDate');
        if (!n.computed && property === 'message') add(n, property, 'use messageFor');
        visit(n.object, false); if (n.computed) visit(n.property, false);
        return;
      }
      case 'ObjectPattern': for (const p of n.properties as Node[]) if (name(p.key) === 'message') add(p, 'message', 'use messageFor'); all(); return;
      case 'Identifier':
        if (seen) follow(name(n), false);
        if (n.name === 'Intl') add(n, 'Intl', 'use formatSize or formatDate'); return;
      case 'Property': if (n.computed) visit(n.key, false); visit(n.value, seen); return;
      default: all();
    }
  }
  visit(program as unknown, false);
  return leaks;
}
