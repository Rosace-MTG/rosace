/* The data shown by the page and the way it is saved. A change shows at once and is sent in the background, one after
   the other. When one is refused, it is taken back together with those made after it: what is shown is what is saved. */

const TABLES = ['locations', 'items', 'decks', 'wishes'];

/* Applies a patch to the tables and returns the one that undoes it. */
export function applyPatch(state, patch) {
  const inverse = {};
  for (const t of TABLES) {
    if (!patch[t]) continue;
    const before = new Map(),
      note = id => before.has(id) || before.set(id, state[t].get(id));
    for (const r of patch[t].put ?? []) {
      note(r.id);
      state[t].set(r.id, r);
    }
    for (const id of patch[t].del ?? []) {
      note(id);
      state[t].delete(id);
    }
    inverse[t] = {
      put: [...before.values()].filter(Boolean),
      del: [...before].filter(([, r]) => !r).map(([id]) => id),
    };
  }
  return inverse;
}

/**
 * read:     () → { rev, locations, items, decks, wishes }, what is saved
 * write:    patch → { rev }. patch.base is the revision it was made from: it must be refused if there is a newer one
 * repair:   changes the state after it is read, if needed
 * onRefuse: called with the error once a change was refused and taken back
 */
export function createStore({ read, write, repair = () => {}, onRefuse = () => {}, history = 30 }) {
  const state = { items: new Map(), locations: new Map(), decks: new Map(), wishes: new Map(), rev: 0 };
  let undo = [],
    unsaved = [],
    chain = Promise.resolve();

  /* Reads what is saved, unless changes are on their way. */
  async function load() {
    const saved = await read();
    if (unsaved.length) return false;
    for (const t of TABLES) state[t] = new Map((saved[t] ?? []).map(r => [r.id, r]));
    state.rev = saved.rev;
    repair(state);
    return true;
  }
  async function save(change) {
    if (!unsaved.includes(change)) return; // Taken back with an earlier one
    try {
      const { rev } = await write({ ...change.patch, base: state.rev });
      state.rev = rev;
      unsaved.shift();
    } catch (e) {
      for (const { inverse } of unsaved.reverse()) applyPatch(state, inverse);
      unsaved = [];
      undo = [];
      await load().catch(() => {});
      onRefuse(e);
    }
  }
  function commit(patch) {
    const change = { patch, inverse: applyPatch(state, patch) };
    unsaved.push(change);
    chain = chain.then(() => save(change));
    return change.inverse;
  }
  return {
    state,
    load,
    get canUndo() {
      return undo.length > 0;
    },
    /* Settled once every change made so far is saved or refused. */
    saved: () => chain,
    apply(patch) {
      undo.push(commit(patch));
      if (undo.length > history) undo.shift();
    },
    /* Completes rows with data found since. It cannot be undone, and undoing an earlier change keeps it. */
    complete(rows) {
      const fields = new Map(
        rows.map(r => {
          const o = state.items.get(r.id);
          return [r.id, Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== o?.[k]))];
        }),
      );
      commit({ items: { put: rows } });
      for (const p of undo)
        if (p.items) p.items.put = p.items.put.map(r => (fields.has(r.id) ? { ...r, ...fields.get(r.id) } : r));
    },
    /* Returns false when there is nothing to undo. */
    undo() {
      const p = undo.pop();
      if (p) commit(p);
      return !!p;
    },
    /* Reads again if something else changed what is saved, for instance another device. */
    async refresh(currentRev) {
      await chain;
      if ((await currentRev()) === state.rev || !(await load())) return false;
      undo = [];
      return true;
    },
  };
}
