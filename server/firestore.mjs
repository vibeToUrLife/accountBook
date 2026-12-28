// What the server asks of the database, over Firestore's REST interface. It signs in with the
// key of a service account, which the rules for the app's users don't apply to.
import { sign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const MOST_BYTES = 2_000_000; // of one answer: people can store anything in their books, and those of ten phones are read at a time
const base64url = (data) => Buffer.from(data).toString("base64url");

export const retries = { left: 2, pause: 1500 }; // ms; the tests don't wait

/** Asks again if it fails for a reason that passes, which is an error with `passes`. */
async function persist(ask) {
  for (let { left } = retries; ; left--) {
    try {
      return await ask();
    } catch (err) {
      if (!err.passes || !left) throw err;
      await new Promise((resolve) => setTimeout(resolve, retries.pause));
    }
  }
}

/** Fetches JSON: { response, answer }. `who` is for the errors. */
async function fetchJson(fetch, url, options, who) {
  const parts = [];
  let response;
  let size = 0;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
    for await (const part of response.body ?? []) {
      size += part.length;
      if (size > MOST_BYTES) break;
      parts.push(part);
    }
  } catch (err) {
    throw Object.assign(new Error(`${who}: ${err.message}`), { passes: true });
  }
  if (size > MOST_BYTES) throw new Error(`${who}: the answer is too long`);
  try {
    return { response, answer: JSON.parse(Buffer.concat(parts)) };
  } catch {
    if (response.ok) throw Object.assign(new Error(`${who}: the answer broke off`), { passes: true });
    return { response, answer: {} };
  }
}
const isPassing = ({ status }) => status === 429 || status >= 500;

/** The service account from the text of its JSON file, or null if that isn't what it is. */
export function serviceAccount(text) {
  try {
    const { project_id, client_email, private_key } = JSON.parse(text);
    return project_id && client_email && private_key ? { project_id, client_email, private_key } : null;
  } catch {
    return null;
  }
}

/** Trades the key for a token that is good for an hour. */
export async function accessToken({ client_email, private_key }, fetch = globalThis.fetch, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const claims = { iss: client_email, scope: "https://www.googleapis.com/auth/datastore", aud: TOKEN_URL, iat, exp: iat + 3600 };
  const token = [{ alg: "RS256", typ: "JWT" }, claims].map((part) => base64url(JSON.stringify(part))).join(".");
  const assertion = `${token}.${base64url(sign("sha256", Buffer.from(token), private_key))}`;
  const body = new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion });
  return persist(async () => {
    const { response, answer } = await fetchJson(fetch, TOKEN_URL, { method: "POST", body }, "Google sign-in");
    if (answer.access_token) return answer.access_token;
    throw Object.assign(new Error(`Google sign-in: ${answer.error_description ?? answer.error ?? response.status}`), { passes: isPassing(response) });
  });
}

/** A value as Firestore sends it, as a plain one. Times stay text, such as "2026-10-31T01:00:00Z". */
function plain(value) {
  const [type, content] = Object.entries(value)[0] ?? [];
  if (type === "integerValue") return Number(content);
  if (type === "nullValue") return null;
  if (type === "arrayValue") return (content.values ?? []).map(plain);
  if (type === "mapValue") return plainFields(content.fields);
  return content;
}
const plainFields = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, plain(value)]));

function typed(value) {
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  return { stringValue: String(value) }; // nothing else is written here
}

const document = ({ name, fields, updateTime }) => ({ ...plainFields(fields), id: name.slice(name.lastIndexOf("/") + 1), updateTime });

/** The database: `token` gives the access token, `host` is another one than Google's in the tests. */
export function database(project, token, { fetch = globalThis.fetch, host = "https://firestore.googleapis.com" } = {}) {
  const nameOf = (path) => `projects/${project}/databases/(default)/documents/${path}`;
  const root = `${host}/v1/${nameOf("").slice(0, -1)}`;
  const address = (path) => `${root}/${path.split("/").map(encodeURIComponent).join("/")}`;

  const ask = (url, options) => persist(async () => {
    const headers = { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" };
    const { response, answer } = await fetchJson(fetch, url, { ...options, headers }, "Firestore");
    if (response.ok) return answer;
    const { status = String(response.status), message = "" } = (Array.isArray(answer) ? answer[0] : answer)?.error ?? {};
    throw Object.assign(new Error(`Firestore: ${status} ${message}`.trim()), { code: status, passes: isPassing(response) });
  });
  const maskOf = (fields) => fields.map((field) => ["mask.fieldPaths", field]);

  /** Changes one document if it is as `only` says, { exists } or { updateTime }. Returns whether it was. */
  async function write(change, only) {
    try {
      await ask(`${root}:commit`, { method: "POST", body: JSON.stringify({ writes: [{ ...change, ...(only && { currentDocument: only }) }] }) });
      return true;
    } catch (err) {
      if (["NOT_FOUND", "ALREADY_EXISTS", "FAILED_PRECONDITION", "ABORTED"].includes(err.code)) return false;
      throw err;
    }
  }

  return {
    // What is read comes with only the `fields` that are asked for.

    /** A document, or null. */
    async get(path, fields) {
      try {
        return document(await ask(`${address(path)}?${new URLSearchParams(maskOf(fields))}`));
      } catch (err) {
        if (err.code === "NOT_FOUND") return null;
        throw err;
      }
    },

    /** The documents of a list: all, or only the first `most`. */
    async list(path, fields, most = Infinity) {
      const all = [];
      let page = "";
      do {
        const answer = await ask(`${address(path)}?${new URLSearchParams([...maskOf(fields), ["pageSize", Math.min(100, most)], ...(page ? [["pageToken", page]] : [])])}`);
        all.push(...(answer.documents ?? []).map(document));
        page = answer.nextPageToken;
      } while (page && all.length < most);
      return all;
    },

    /** Of the documents of `list` in `parent` whose `field`, a text, is from `from` to `to`, the 100 last ones. */
    async between(parent, list, field, from, to, fields) {
      const filter = (op, value) => ({ fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } } });
      const structuredQuery = {
        select: { fields: fields.map((fieldPath) => ({ fieldPath })) },
        from: [{ collectionId: list }],
        where: { compositeFilter: { op: "AND", filters: [filter("GREATER_THAN_OR_EQUAL", from), filter("LESS_THAN_OR_EQUAL", to)] } },
        orderBy: [{ field: { fieldPath: field }, direction: "DESCENDING" }],
        limit: 100,
      };
      const found = await ask(`${address(parent)}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery }) });
      return found.filter((row) => row.document).map((row) => document(row.document));
    },

    /** Sets these fields of a document and leaves its others, under the condition `only`: see write(). */
    set(path, fields, only) {
      const update = { name: nameOf(path), fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, typed(value)])) };
      return write({ update, updateMask: { fieldPaths: Object.keys(fields) } }, only);
    },

    remove: (path, only) => write({ delete: nameOf(path) }, only),
  };
}
