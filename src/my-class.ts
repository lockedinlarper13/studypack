// The last course and class the student chose in "Find my class". Kept only on this phone, next to the language.
// If the browser blocks storage, it is forgotten when they leave the screen.
const KEY = 'class';
// Two ids from our own lists, such as india-cbse/class-10-science, or india-cbse/ for every class. Never a name.
const SAVED = /^([a-z0-9-]{1,64})\/([a-z0-9-]{0,64})$/;

// Empty until they choose. The lists can change, so either one may be gone from them: then show it as not chosen.
export function getMyClass(): { curriculum: string; course: string } {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* blocked */ }
  const [, curriculum = '', course = ''] = SAVED.exec(saved ?? '') ?? [];
  return { curriculum, course };
}

export function rememberMyClass(curriculum: string, course: string): void {
  const saved = `${curriculum}/${course}`;
  try {
    if (!curriculum) localStorage.removeItem(KEY);
    else if (SAVED.test(saved)) localStorage.setItem(KEY, saved);
  } catch { /* blocked or full */ }
}
