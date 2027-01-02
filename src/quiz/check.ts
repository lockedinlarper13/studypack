// Marks a typed answer without AI, in any language. It marks numbers, and only when it is sure. An answer in words is
// left to the student, because the same idea can be said in many ways: chat 5's test called 39 of 66 right ones wrong.
// The rule for "right": every part of what was typed must be explained. A sign, a unit, a letter or an accent that
// differs is never tidied away. The rule for "wrong": no fair teacher would accept it. All the rest is "unsure", and
// the student decides.
// Everything that marks a typed answer goes through checkAnswer, so a better way can replace it here.
import type { Pack } from '../packs/pack';

type Question = Pack['questions'][number];
export interface Marking {
  verdict: 'right' | 'wrong' | 'unsure'; // unsure: show the right answer, and let the student decide
  missed: string[]; // when unsure: important words of the right answer that the student did not use
}

// ---- Two ways to write the same thing ----

// The digits of a script are ten characters in a row, starting at a code that ends in 0 or 6.
function digit(d: string): string {
  const code = d.codePointAt(0)!, last = code & 15;
  return String(/\p{Nd}/u.test(String.fromCodePoint(code - last)) ? last : last - 6);
}

const tooLong = (text: string) => text.length > 2000;
// Only what never changes the meaning: width, digits of another script, kinds of quotation mark, minus and times,
// spaces, hidden characters, and a full stop at the end. Raised and lowered characters are marked first, because 2ⁿ is
// not 2n, 10³ is not 103, and log₂8 is not log28. The 2 in CO₂ can be typed as a plain 2.
function clean(text: string): string {
  return text.slice(0, 2000)
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\u0640]/g, '')
    .replace(/[⁰ⁱ¹²³⁴-ⁿʰ-ʸˠ-ˤᴬ-ᵡᵸᶛ-ᶿⱽ]+/g, (m) => `^${m.normalize('NFKC')}`)
    .replace(/[ₐ-ₜᵢ-ᵪⱼ₊-₎]+|(?<=\p{Nd}|log)[₀-₉]+|[₀-₉]+(?=\p{Nd})/gu, (m) => `_${m.normalize('NFKC')}`)
    .replace(/(?<=\p{Nd})(?=[¼-¾⅐-⅞])/gu, ' ')
    .normalize('NFKC')
    .replace(/\p{Nd}/gu, digit).replace(/٫/g, '.').replace(/٬/g, ',').replace(/٪/g, '%')
    .replace(/[−–—]/g, '-').replace(/⁄/g, '/').replace(/\*|(?<=\d ?)·(?= ?\d)/g, '×').replace(/[’‘]/g, "'").replace(/[“”„]/g, '"')
    .replace(/(?<=\d ?)x(?= ?\d)/gi, '×').replace(/^\s*(minus|negative|menos|meno|moins) (?=\d)/i, '-')
    .replace(/(?<![\d.,/])[1-9]\d{0,2}(?:[ ']\d{3})+(?![\d.,/])/g, (m) => m.replace(/[ ']/g, '')) // 10 000
    .replace(/\s+/g, ' ').trim()
    .replace(/(?<=[^.\s])[.。।]$/, '').replace(/^(["'«])(?=\D*\p{L})(\D*)["'»]$/u, '$2').replace(/^the /i, '').trim();
}
// Spaces count only between two letters or two digits: "3 45" is not 345, and "5 m s" is not 5 ms.
function squeeze(text: string): string {
  const both = (kind: RegExp, a: string, b: string) => kind.test(a.at(-1) ?? '') && kind.test(b[0] ?? '');
  return text.split(' ').reduce((all, part) => all + (both(/[\p{L}\p{M}]/u, all, part) || both(/\d/, all, part) ? ' ' : '') + part);
}
// Vowel marks are optional in Arabic and Hebrew, so they count only if the student typed some.
const VOWELS = /[\u0591-\u05c7\u064b-\u0652\u0670]/g;

// Capitals are forgiven only in ordinary words and in short names such as DNA. CO is not Co, 5 S is not 5 s, Mbps is not
// MBps, myName is not MyName, and AABB is not aabb. In German, Sie is not sie.
function sameText(typed: string, choice: string, language: string): boolean {
  if (typed.search(VOWELS) < 0) choice = choice.replace(VOWELS, '');
  const said = squeeze(typed), right = squeeze(choice);
  if (said === right) return true;
  const tongue = /^(tr|az)\b/.exec(language)?.[0], small = said.toLocaleLowerCase(tongue); // I and ı are one letter there
  if (small !== right.toLocaleLowerCase(tongue) || /^de\b/.test(language) || /\d/.test(right) || /^(?:(\p{L})\1)+$/iu.test(right)) return false;
  if (right.length <= 3) return right.length === 3 && said === small && /^.(\P{Lu}*|\P{Ll}*)$/u.test(right); // yes for Yes, dna for DNA
  const ordinary = (text: string) => text.split(/[^\p{L}\p{M}]+/u).every((w) => /^(?:.?\P{Lu}*|\P{Ll}*)$/u.test(w));
  return ordinary(right) && ordinary(said) && !/^\p{Lu}[bcdfghj-np-tvwxz]+$/u.test(right);
}
// An answer that is only a mark, such as ? or —, has to be that mark.
const mark = (text: string) => text.trim().normalize('NFKC').replace(/−/g, '-');
// If the question already holds the whole answer, or asks about capitals, the way it is written is the point.
const CAPITALS = /capital letters?|needs? a capital|capitali[sz]|(upper|lower) ?case|camel ?case|mayuscul|maiuscol|majuscul|minuscul|\bgerman\b|\baleman\b|\btedesco\b|\ballemand\b|\balemao\b/;
const isAboutWriting = (prompt: string, answer: string) => CAPITALS.test(loose(prompt)) || (loose(answer).split(' ').length > 2 && loose(prompt).includes(loose(answer)));

// For finding phrases and words only, never for marking: no accents, capitals or punctuation.
function loose(text: string): string {
  return text.slice(0, 2000).normalize('NFKD').replace(/[\u0300-\u036f\u0591-\u05c7\u0640\u064b-\u065f\u0670]/g, '').normalize('NFKC')
    .toLowerCase().replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/[’‘]/g, "'").replace(/["“”«»()¿¡?!;:。،؟؛、，।.,]/g, ' ').replace(/\s+/g, ' ').trim();
}
const plural = (a: string, b: string) => a === b || (/^\p{L}{3,}$/u.test(a) && /^\p{L}{3,}$/u.test(b) && (`${a}s` === b || `${b}s` === a)); // but m is not ms

// ---- Numbers ----

type Mark = '.' | ',';
// "1.000" is a thousand in Spain and one in the USA, so it needs the pack's own decimal mark. Some languages are written
// both ways: Spanish in Spain and in Mexico. So is one that the phone does not know.
function decimalMark(language: string): { decimal: Mark; both: boolean } {
  try {
    const known = Intl.NumberFormat.supportedLocalesOf(language).length > 0;
    return { decimal: known && new Intl.NumberFormat(language).format(1.5).includes(',') ? ',' : '.', both: !known || /^es$/i.test(language) };
  } catch { return { decimal: '.', both: true }; }
}
interface Reading { value: number; digits: string; decimals: number } // digits: the number written one fixed way, such as 1234.5
function toNumber(text: string, decimal: Mark): Reading | null {
  const marks = text.match(/[.,]/g) ?? [], last = marks.at(-1), grouped = /^[1-9]\d{0,2}([.,]\d{2,3})*[.,]\d{3}$/;
  const read = (whole: string, part = ''): Reading => {
    const digits = (whole.replace(/[.,]/g, '') || '0') + (part && `.${part}`);
    return { value: Number(digits), digits, decimals: part.length };
  };
  if (!last) return read(text);
  const one = marks.every((m) => m === last);
  if (one && (marks.length > 1 || last !== decimal) && grouped.test(text)) return read(text);
  const cut = text.lastIndexOf(last), whole = text.slice(0, cut);
  if (/[.,]/.test(whole) && (one || !grouped.test(whole))) return null; // such as 1.2.3
  return read(whole, text.slice(cut + 1));
}
// False if a pack's number can be read two ways: "1.500" in English, "1,500" in Spanish, or "1,5" in English, which
// may be 1 and 5. The person who wrote the pack may follow another country's habit.
function isClear(text: string, decimal: Mark, both: boolean): boolean {
  const marks = text.match(/[.,]/g) ?? [];
  if (marks.length !== 1) return true;
  return /^[1-9]\d{0,2}[.,]\d{3}$/.test(text) ? !both && marks[0] !== decimal : marks[0] === '.' || decimal === ',';
}

// ---- Units ----

// Only a real unit can be left out or written another way. In "2x", "3 fifths", "3.5 million", "6 N to the right" and
// "356 BC", what follows the number is part of the answer.
const SYMBOLS = new Set('kg g mg μg t km m cm mm μm nm L mL cL dL s ms min h N kN J kJ MJ W kW MW V mV kV A mA Hz kHz MHz GHz Pa kPa hPa K °C °F ° % Ω mol cal kcal kWh mph € day week month year dollar euro rupee cent'.split(' '));
// Names in the app's languages, with small letters and no accents.
const NAMES = new Map(Object.entries({
  kg: 'kilogram kilograms kilo kilos kilogramo kilogramos chilogrammo chilogrammi kilogramme kilogrammes quilograma quilogramas किलोग्राम', g: 'gram grams gramme grammes gramo gramos grammo grammi grama gramas ग्राम', mg: 'milligram milligrams',
  km: 'kilometre kilometres kilometer kilometers kilometro kilometros chilometro chilometri quilometro quilometros किलोमीटर', m: 'metre metres meter meters metro metros metri मीटर', cm: 'centimetre centimetres centimeter centimeters centimetro centimetros centimetri सेंटीमीटर', mm: 'millimetre millimetres millimeter millimeters milimetro milimetros millimetro millimetri',
  L: 'litre litres liter liters litro litros litri लीटर', mL: 'millilitre millilitres milliliter milliliters mililitro mililitros', s: 'sec secs second seconds segundo segundos secondo secondi seconde secondes सेकंड', min: 'mins minute minutes minuto minutos minuti मिनट', h: 'hr hrs hour hours hora horas ora ore heure heures घंटे घंटा',
  N: 'newton newtons', J: 'joule joules', W: 'watt watts', V: 'volt volts', A: 'amp amps ampere amperes', Hz: 'hertz', Pa: 'pascal pascals', 'Ω': 'ohm ohms', '°': 'degree degrees grado grados gradi degre degres grau graus', 'km/h': 'kmh kph kmph', 'N m': 'nm',
  '%': 'percent percentage porcentaje percentuale porcentagem pourcentage prozent प्रतिशत', day: 'days dia dias giorno giorni jour jours दिन', week: 'weeks semana semanas settimana settimane semaine semaines', month: 'months meses mese mesi mois', year: 'years ano anos anno anni ans annee annees साल',
  dollar: 'dollars', euro: 'euros', rupee: 'rupees', cent: 'cents',
}).flatMap(([short, long]) => long.split(' ').map((word) => [word, short] as const)));
// Units that nothing else is close to, so any capitals will do. Not mb, mw, pa, k, nm or cl.
const LAZY = new Map('N J W V L kg km cm dL mL Hz kHz kJ kW kV kPa hPa kWh kcal'.split(' ').map((u) => [u.toLowerCase(), u] as const));
const SQUARED = /^(squared|cuadrad[oa]s?|quadrat[oi]|carres?|quadrad[oa]s?)$/, CUBED = /^(cubed|cubic[oa]s?|cubi|cubes?)$/, PER = /^(per|por|par|pro|al|प्रति)$/;
const plain = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase();

// Splits text into words, with "90kg" as "90 kg" and nothing left of the punctuation. The s in 1990s is not a second.
const split = (text: string) => text.replace(/\bper cent\b/gi, '%').replace(/\bdegrees? c(elsius)?\b/gi, '°C').replace(/\ball'|(?<!\p{L})à l'/giu, 'per ').replace(/[?!,;:()"¿¡]/g, ' ').replace(/\.(?!\d)/g, ' ')
  .replace(/(?<=(?:^|[ (])-?[\d.,]*\d)(?=[\p{L}°%€])(?!(?<=[12]\d\d0)s)/gu, ' ').replace(/ ?\/ ?/g, '/').trim().split(/\s+/);
function symbol(word: string, lazy: boolean): string | undefined {
  if (SYMBOLS.has(word)) return word;
  if (word === 'l' || word === 'cl') return word === 'l' ? 'L' : 'cL';
  if (word === 'Nm') return 'N m';
  const low = plain(word), found = lazy && !(low === 'ml' && word[0] === 'M') ? LAZY.get(low) : undefined;
  return found ?? (low === 'nm' ? undefined : NAMES.get(low)); // nm is another unit
}
// Reads the longest unit that starts at a word, such as "metres per second squared" or "metros cuadrados", as m/s2 or m2.
function unitAt(words: string[], i: number, lazy = false): { unit: string; next: number; name: boolean } | null {
  const power = /^(square|sq|वर्ग)$/i.test(words[i] ?? '') ? '2' : /^(cubic|घन)$/i.test(words[i] ?? '') ? '3' : '';
  if (power) i++;
  const parts = (words[i] ?? '').split('/').map((p) => { const m = /^(.+?)\^?(-?\d)?$/.exec(p), short = m && symbol(m[1]!, lazy); return short ? short + (m[2] ?? '') : null; });
  if (parts.includes(null)) return null;
  const name = !SYMBOLS.has(words[i]!.replace(/[/^].*/, '')); // a name cannot be mistaken for a letter
  let unit = parts.join('/') + power, next = i + 1;
  const word = plain(words[next] ?? '');
  if (!/\d$/.test(unit) && (SQUARED.test(word) || CUBED.test(word))) { unit += SQUARED.test(word) ? '2' : '3'; next++; }
  const per = PER.test(plain(words[next] ?? '')), more = unitAt(words, per ? next + 1 : next, lazy);
  return more ? { unit: `${unit}${per ? '/' : ' '}${more.unit}`, next: more.next, name } : { unit, next, name };
}
const wholeUnit = (text: string, lazy: boolean) => { const words = split(text), found = text ? unitAt(words, 0, lazy) : null; return found?.next === words.length ? found.unit : null; };

// Two names for things that are counted: apple, apples and Apples. Short ones are too close to units, as cal and Cal.
function sameThing(a: string, b: string): boolean {
  return a === b || plural(a, b) || ([a, b].every((w) => /^(?=.*[aeiouy])(?!m.{0,4}$)\p{L}{4,}$/iu.test(w)) && plural(a.toLowerCase(), b.toLowerCase()));
}

// ---- Comparing numbers ----

const UNITS = new Map(Object.entries({
  kg: 'kilogram kilograms kilo kilos', g: 'gram grams gramme grammes', mg: 'milligram milligrams', km: 'kilometre kilometres kilometer kilometers', m: 'metre metres meter meters',
  cm: 'centimetre centimetres centimeter centimeters', mm: 'millimetre millimetres millimeter millimeters', L: 'litre litres liter liters', mL: 'millilitre millilitres milliliter milliliters',
  s: 'sec secs second seconds', min: 'mins minute minutes', h: 'hr hrs hour hours', N: 'newton newtons', J: 'joule joules', W: 'watt watts', V: 'volt volts', A: 'amp amps ampere amperes',
  Hz: 'hertz', Pa: 'pascal pascals', '%': 'percent percentage porcentaje percentuale porcentagem pourcentage prozent प्रतिशत', '/': 'per', '^2': 'squared', '^3': 'cubed',
}).flatMap(([short, long]) => long.split(' ').map((word) => [word, short] as const)));
// Long names become short ones. `mark` is put before each, to tell "metres" from an m that is only a letter.
function unitOf(text: string, mark = ''): string {
  return text.replace(/\bper cent\b/gi, '%').replace(/\b(?:square|sq) (\p{L}+)/giu, '$1 squared').replace(/\bcubic (\p{L}+)/giu, '$1 cubed')
    .split(' ').map((w) => { const short = UNITS.get(w.toLowerCase()); return short ? (/^\p{L}/u.test(short) ? mark : '') + short : w; }).join(' ')
    .replace(/ ?\/ ?/g, '/').replace(/ (?=\^)/g, '').replace(/(?<=\p{L})\^(?=\d)/gu, ''); // m/s², m/s^2 and m/s2
}

// Capitals can make another unit: mW and MW, s and S, Pa and pA. So only a lazy way of typing is forgiven, where
// everything is small or everything is capital, and never in a unit that starts with m.
function sameUnit(typed: string, right: string): boolean {
  if (typed === right) return true;
  if (typed.toLowerCase() === right.toLowerCase() ? /^\p{L}{4,}$/u.test(right) : plural(typed.toLowerCase(), right.toLowerCase())) return true; // Apples, apple
  const a = typed.replace(/ /g, ''), b = right.replace(/ /g, '');
  if (a.toLowerCase() !== b.toLowerCase() || (/^m/i.test(a) && (a[0] !== b[0] || a.length !== typed.length || b.length !== right.length))) return false; // 5 m s is not 5 ms
  return a === b || (/^\p{L}\d?$/u.test(a) ? /^[njwvl]/i.test(a) : a === a.toLowerCase() || a === a.toUpperCase());
}

interface Quantity extends Reading {
  other: number; // read with the other decimal mark
  clear: boolean; before: string; after: string;
  unit: string | null; // null if what follows is not a real unit
  joined: boolean; // written together, as in 5V, which may be five times V
}
const NUMBER = /(?<![\p{L}\d^_/.,])(?:(?<=^|[ =])(-))?(?:(?:(\d+) )?(\d+)\/(\d+)|(\d+(?:[.,]\d+)*|[.,]\d+))(?![\d^_/])/gu;
// Null unless there is exactly one number, so typing every choice never counts.
function quantity(text: string, { decimal, both }: ReturnType<typeof decimalMark>, typed = false): Quantity | null {
  const [m, second] = text.matchAll(NUMBER);
  if (!m || second) return null;
  const [all, minus = '', whole, top, bottom, number] = m, sign = minus ? -1 : 1;
  const start = text.slice(0, m.index).trim(), rest = text.slice(m.index + all.length), after = rest.trim();
  if (/(?<![\p{L}\d^])\d/u.test(`${start} ${after}`)) return null;
  const value = Number(whole ?? 0) + Number(top) / Number(bottom);
  const main = number ? toNumber(number, decimal) : { value, digits: '', decimals: 15 };
  if (!main || !Number.isFinite(main.value)) return null;
  const other = number ? toNumber(number, decimal === '.' ? ',' : '.')?.value ?? main.value : value;
  const joined = /^\p{L}/u.test(rest);
  return {
    value: sign * main.value, digits: main.digits && minus + main.digits, decimals: main.decimals, other: sign * other, clear: !number || isClear(number, decimal, both),
    before: start.toLowerCase().replace(/ ?= ?/g, '='), after, joined, unit: joined && !typed && after.length === 1 ? null : wholeUnit(after, typed || after.length > 1),
  };
}

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
// Close enough to be the same answer rounded another way, or worked out with another π or g.
function isClose(a: number, b: number, decimals: number, measured: boolean): boolean {
  const gap = Math.abs(a - b), exact = !measured && Number.isInteger(a) && Number.isInteger(b) && (Math.abs(b) < 1000 || b % 100 !== 0); // 1915 is not 1914
  return near(a, b) || gap <= 0.5 * 10 ** -decimals + 1e-9 || (!exact && gap <= 0.025 * Math.abs(b));
}
const ABOUT = /^(about|around|approximately|roughly|~|≈|unos|unas|aproximadamente|circa|environ|cerca de|लगभग)$/;
const HOW_MANY = /(?<!\p{L})(?:how many|cu[aá]nt[oa]s|quant[aeio]s?|combien d[e']|कितन[ेी])(?!\p{L})/giu;
// What the question asks to count: "How many pencils", "How many metres squared". Null if it asks for two things.
function askedFor(prompt: string): { unit: string | null; word: string } | null {
  const text = split(clean(prompt)).join(' '), found = [...text.matchAll(HOW_MANY)].map((m) => {
    const words = text.slice(m.index + m[0].length).trim().split(' '), unit = unitAt(words, 0)?.unit ?? null;
    return { unit, word: words[0]! };
  });
  return found.length && found.every((f) => f.unit === found[0]!.unit && (f.unit || f.word === found[0]!.word)) ? found[0]! : null;
}
const isAsked = (q: Quantity, asked: ReturnType<typeof askedFor>) => !!asked && (asked.unit ? asked.unit === q.unit : sameThing(q.after, asked.word));
// The units that the question uses: "in kg", "90 kg" or "metres", but not the m in "I'm", the cm in "9 cm²", or the
// second in "the second one".
function unitsIn(prompt: string): Set<string> {
  const words = split(clean(prompt)), units = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    const found = unitAt(words, i), before = plain(words[i - 1] ?? '');
    if (!found) continue;
    if (/\d$|^(in|en|em|to|into)$/.test(before) || (found.name && !/^(second|segundo|secondo|seconde)$/.test(plain(words[i]!))) || found.unit === '%') units.add(found.unit);
    i = found.next - 1;
  }
  return units;
}
const ASKS_UNIT = /\b(units?|unidad(es)?|unidades?|unita|unites?|einheit(en)?)\b|इकाई|وحد/;

function compareNumbers(said: Quantity, right: Quantity, others: Quantity[], prompt: string): Marking['verdict'] {
  const asked = askedFor(prompt);
  const startsLike = (q: Quantity) => said.before === q.before || (said.before === '' && (/^\p{L}=$/u.test(q.before) || ABOUT.test(q.before)));
  const unitFits = (q: Quantity) => !said.after || (said.unit && q.unit ? said.unit === q.unit : sameThing(squeeze(said.after), squeeze(q.after))) || (!q.after && isAsked(said, asked));
  if (!startsLike(right) || !unitFits(right)) return 'unsure'; // 60 seconds is 1 minute
  // Without its unit, a number may be right in another one: 60 for 1 minute, or 3/4 for 3 quarters.
  const bare = !said.after && !!right.after, units = unitsIn(prompt);
  if (bare && (ASKS_UNIT.test(loose(prompt)) || !(isAsked(right, asked) || (right.unit && !right.joined && units.has(right.unit))))) return 'unsure';
  const rival = others.some((q) => startsLike(q) && unitFits(q) && (near(said.value, q.value) || near(said.other, q.value))); // also fits a wrong choice

  // The same digits, not just the same amount, because the question may ask for one form: 0.5, 1/2 or 0.50.
  if (said.digits && said.digits === right.digits && right.clear && !rival) return 'right';
  const decimals = Math.min(said.decimals, right.decimals), close = (a: number, b: number) => isClose(a, b, decimals, right.unit !== null);
  if ([said.value, said.other].some((a) => [right.value, right.other].some((b) => close(a, b)))) return 'unsure';
  if (close(Math.abs(said.value), Math.abs(right.value))) return 'unsure'; // the question may ask for the size of a fall
  // The number may be right in another unit that the question uses: 0.72 for 72%, or 3.5 for 3500 m.
  const times = !bare ? [] : right.unit === '%' ? [100] : [...units].some((u) => u !== right.unit && u !== '%') ? [7, 10, 12, 24, 60, 100, 1000, 3600] : [];
  if (times.some((k) => close(said.value * k, right.value) || close(said.value, right.value * k))) return 'unsure';
  return rival || !ABOUT.test(right.before) ? 'wrong' : 'unsure';
}

// ---- Words ----

// One missing, extra or swapped letter, or one wrong vowel, in a word of 6 letters or more. The start of a word and
// its last letters often change the meaning, as in nitrate and nitrite, so those must be right.
function oneSlip(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 6 || long.length - short.length > 1 || a[0] !== b[0] || !/^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]+$/u.test(a + b)) return false;
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  if (long.length > short.length) return short.slice(i) === long.slice(i + 1);
  if (short[i] === long[i + 1] && short[i + 1] === long[i] && short.slice(i + 2) === long.slice(i + 2)) return true;
  return /^[aeiouy]{2}$/.test(short[i]! + long[i]!) && i < short.length - 3 && short.slice(i + 1) === long.slice(i + 1);
}
function wordsOf(text: string, language: string): string[] {
  try { return [...new Intl.Segmenter(language, { granularity: 'word' }).segment(text)].filter((w) => w.isWordLike).map((w) => w.segment); }
  catch { return text.split(/[^\p{L}\p{M}\p{N}'’]+/u).filter(Boolean); } // an older browser
}
// Common words that say little on their own, in the app's languages. Shorter ones are left out by their length.
const SMALL = new Set(('because about after also been before being both could does each every from have into just like many more most much only other over same should some such than that their them then there these they this those very were what when where which while will with would your '
  + 'como cuando desde donde entre esta este esto hacia hasta mucho otra otro también para pero porque puede sino sobre todo '
  + 'anche come della delle dello degli dalla dalle nella nelle perche piu quando quella quello questa questo sono tutti '
  + 'alors avec cette comme dans donc elle leur mais meme nous parce plus pour quand sans sont tous tout '
  + 'essa esse isso mais muito onde pela pelo quando seus também uma '
  + 'kama kwa kwamba hiyo hizo ambayo lakini sana wake yake '
  + 'क्योंकि इसमें लेकिन जिसमें उनके उसके इसके होता होती होते लिए '
  + 'aber auch dass diese dieser dieses durch eine einem einen einer eines nicht oder sich sind wenn weil werden wird '
  + '因为 所以 但是 可以 这个 那个 我们 他们 它们 '
  + 'التي الذي هذا هذه ذلك لان على الى').split(' ').map(loose));
// So little on their own that they are never worth pointing out.
const TINY = new Set(('the a an of in on to is it at by or and as be for was are out up so its has had his her '
  + 'el la los las un una de del y e en es se al lo su con por il gli le di da per tra fra ed ha si les des du et au aux ce par est os as um uma do dos das em no na ou '
  + 'der die das ein und ist zu den dem mit von में के की का है से को पर और या').split(' ').map(loose));
// L'oxygène and oxygène, الجاذبية and جاذبية, hours and h
const stem = (word: string) => { const w = loose(word).replace(/^\p{L}{1,5}'(?=\p{L}{3})/u, '').replace(/^[وبفك]?ال(?=\p{L}{3})/u, ''); return NAMES.get(plain(w)) ?? w; };
// Words of the right answer that were not used. Longer words matter most, and so do words that no wrong choice has.
function missedWords(typed: string, q: Question, language: string): string[] {
  const used = wordsOf(typed.slice(0, 2000), language).map(stem), others = new Set(q.choices.flatMap((c, i) => i === q.answer ? [] : wordsOf(c, language).map(stem)));
  const words = wordsOf(q.choices[q.answer]!, language).map((w) => w.replace(/^\p{L}{1,5}['’](?=\p{L}{3})/u, ''))
    .filter((w, i, all) => all.findIndex((other) => stem(other) === stem(w)) === i && !/\p{N}/u.test(w) && !SMALL.has(loose(w)) && !TINY.has(loose(w)) && !used.some((u) => plural(u, stem(w)) || oneSlip(u, stem(w))));
  const wide = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u, long = words.filter((w) => loose(w).length >= (wide.test(w) ? 2 : 4));
  const some = long.length ? long : words.filter((w) => loose(w).length > 1), special = some.filter((w) => !others.has(stem(w))); // Not soluble, DNA
  return (special.length ? special : some).slice(0, 5);
}

// ---- The one function that marks a typed answer ----

export function checkAnswer(typed: string, q: Question, language: string): Marking {
  const sure = (right: boolean): Marking => ({ verdict: right ? 'right' : 'wrong', missed: [] });
  const answer = q.choices[q.answer]!;
  if (typed === answer) return sure(true); // they tapped a choice
  if (q.choices.includes(typed)) return sure(false);
  const said = clean(typed), choices = q.choices.map(clean);
  const format = decimalMark(language), right = quantity(choices[q.answer]!, format);
  const isNumber = right && /^$|^\p{L}=$/u.test(right.before.replace(ABOUT, '')) && (right.unit || !right.after.includes(' '));
  const unsure: Marking = { verdict: 'unsure', missed: isNumber ? [] : missedWords(typed, q, language) };
  if (tooLong(typed)) return unsure;

  const exact = isAboutWriting(q.prompt, answer), same = q.choices.map((c, i) => said !== '' && (exact ? typed.trim() === c.trim() : /[\p{L}\p{N}]/u.test(c) ? sameText(said, choices[i]!, language) : mark(typed) === mark(c)));
  if (same.filter(Boolean).length === 1) return sure(same[q.answer]!);
  if (/^[?.\s]*$/.test(said)) return sure(false); // empty means "I don't know"
  const number = right && quantity(said, format, true);
  if (!number || same.includes(true)) return unsure;
  const verdict = compareNumbers(number, right, choices.filter((_, i) => i !== q.answer).flatMap((c) => quantity(c, format) ?? []), q.prompt);
  return verdict === 'unsure' ? unsure : sure(verdict === 'right');
}

// ---- Questions to leave out ----

// Written for loose text: small letters and no accents.
const POINTS_AT_CHOICES = new RegExp([
  /\bwhich (one |ones |two )?of\b|\bfollowing\b|\b(below|above)$|\b(choose|select|pick) (the|one|two|all)\b/, /\bwhich( one)? (is|are|was|were) (an?|the|not|true|false|right|correct|best)\b/,
  /\bwhich (statement|sentence|option|answer|example|plan|picture|diagram|graph|list|pair|reason)s?\b/,
  /\bcual(es)? de\b|\bsiguientes?\b/, /\b(les?|la)quel(le)?s?\b|\bparmi\b|\bsuivante?s?\b/, /\bqual[ei] (di|de[il]|degli|delle|tra|fra)\b|\bseguenti?\b/, /\bqua(l|is) (d[ae]s?|dos|dest[ae]s?|dess[ae]s?)\b|\bseguintes?\b/,
  /\bwelche[rsnm]? (der|dieser|von|unter)\b|\bfolgende/, /निम्न|इन ?में से/, /(^| )اي (من|مما) |التالي/, /下列|以下|下面|哪一?(个是|项)/,
].map((r) => r.source).join('|'));
const POINTS_AT_OTHERS = /^(all|none|both|neither|either) (of )?(the )?(above|these|those|them)( \w+)?$|\b[a-d] (and|&) [a-d]\b|\banteriores\b|\bningun[ao]? de\b|\bci-dessus\b|\baucune? de ces\b|\btoutes ces\b|\bprecedenti\b|\bnessun[ao]? (di|delle)\b|\bacima\b|\bnenhuma? d|\boben\b|\bkeine der\b|उपरोक्त|इन ?में से|ما سبق|以上/;

// "Which of these floats?" means nothing without its choices. A question with two choices, such as true or false,
// is a guess between them in any language. A phrase in a language not listed here gets through, so a screen must
// always offer to show the choices.
export function needsChoices(q: Question): boolean {
  return q.choices.length === 2 || POINTS_AT_CHOICES.test(loose(q.prompt)) || q.choices.some((c) => POINTS_AT_OTHERS.test(loose(c)));
}
