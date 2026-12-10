// A fake Supabase client that records the calls made to it
export const calls = [];
export let nextRows = [];
export function setRows(rows) { nextRows = rows; }

function builder(table) {
  const record = { table, steps: [] };
  calls.push(record);
  const proxy = new Proxy({}, {
    get(_, method) {
      if (method === "then") {
        return (resolve) => resolve({ data: nextRows, error: null });
      }
      return (...args) => { record.steps.push([method, ...args]); return proxy; };
    },
  });
  return proxy;
}
export function createClient() {
  return {
    from: (table) => builder(table),
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    storage: { from: () => ({ getPublicUrl: (p, o) => ({ data: { publicUrl: "https://x.test/" + p + (o ? "?t=1" : "") } }) }) },
  };
}
