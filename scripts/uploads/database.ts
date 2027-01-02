// Calls the functions in supabase/migrations/. The secret key opens everything, so this is only for the upload
// program and for our own computers. It must never be part of the website.
export type Call = (name: string, values?: object) => Promise<unknown>;

export function database(url: string, secretKey: string): Call {
  return async (name, values = {}) => {
    const reply = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: secretKey, 'content-type': 'application/json' }, body: JSON.stringify(values), signal: AbortSignal.timeout(20_000),
    }).catch(() => { throw new Error('The database did not answer.'); }); // its own message could show the key
    if (!reply.ok) throw new Error(`The database answered ${reply.status} to ${name}.`);
    const text = await reply.text();
    return text ? JSON.parse(text) : null;
  };
}

export const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
export const fromBase64 = (text: string) => Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0)); // Postgres breaks long lines
