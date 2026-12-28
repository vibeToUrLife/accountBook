// What the server asks of the database, over Firestore's REST interface. It signs in with the
// key of a service account, which the rules for the app's users don't apply to.
import { sign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const base64url = (data) => Buffer.from(data).toString("base64url");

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
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(10000),
  });
  const answer = await response.json().catch(() => ({}));
  if (!answer.access_token) throw new Error(`Google sign-in: ${answer.error_description ?? answer.error ?? response.status}`);
  return answer.access_token;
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

  async function ask(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    const answer = await response.json().catch(() => ({}));
    if (response.ok) return answer;
    const { status = String(response.status), message = "" } = (Array.isArray(answer) ? answer[0] : answer)?.error ?? {};
    throw Object.assign(new Error(`Firestore: ${status} ${message}`.trim()), { code: status });
  }

  return {
    /** A document, or null. */
    async get(path) {
      try {
        return document(await ask(address(path)));
      } catch (err) {
        if (err.code === "NOT_FOUND") return null;
        throw err;
      }
    },

    /** The documents of a list: all, or only the first `most`. */
    async list(path, most = Infinity) {
      const all = [];
      let page = "";
      do {
        const answer = await ask(`${address(path)}?${new URLSearchParams({ pageSize: String(Math.min(300, most)), ...(page && { pageToken: page }) })}`);
        all.push(...(answer.documents ?? []).map(document));
        page = answer.nextPageToken;
      } while (page && all.length < most);
      return all;
    },

    /** The first 100 documents of `list` in `parent` whose `field`, a text, is from `from` to `to`. */
    async between(parent, list, field, from, to) {
      const filter = (op, value) => ({ fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } } });
      const structuredQuery = {
        from: [{ collectionId: list }],
        where: { compositeFilter: { op: "AND", filters: [filter("GREATER_THAN_OR_EQUAL", from), filter("LESS_THAN_OR_EQUAL", to)] } },
        limit: 100,
      };
      const found = await ask(`${address(parent)}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery }) });
      return found.filter((row) => row.document).map((row) => document(row.document));
    },

    /**
     * Sets these fields of a document and leaves its others. `only`: { exists } or
     * { updateTime }, what it must be like for that. Returns whether it was.
     */
    async set(path, fields, only) {
      const update = { name: nameOf(path), fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, typed(value)])) };
      const writes = [{ update, updateMask: { fieldPaths: Object.keys(fields) }, ...(only && { currentDocument: only }) }];
      try {
        await ask(`${root}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
        return true;
      } catch (err) {
        if (["NOT_FOUND", "ALREADY_EXISTS", "FAILED_PRECONDITION", "ABORTED"].includes(err.code)) return false;
        throw err;
      }
    },

    remove: (path) => ask(address(path), { method: "DELETE" }),
  };
}
