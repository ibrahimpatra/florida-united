/** Minimal in-memory Firestore for testing the order engine. Mirrors the rules that bit us: reads before writes in transactions. */
const kind = (v: any) => (v && typeof v === 'object' ? v.constructor?.name : '');
const clone = (v: any): any => (v && typeof v === 'object' && !Array.isArray(v) && !kind(v).includes('Transform') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : Array.isArray(v) ? v.map(clone) : v);

function applyWrite(cur: any, patch: any, merge: boolean) {
  const out: any = merge ? clone(cur || {}) : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) throw new Error(`Firestore: undefined value for "${k}"`);
    const kk = kind(v);
    if (kk === 'NumericIncrementTransform') out[k] = (Number(out[k]) || 0) + (v as any).operand;
    else if (kk === 'ServerTimestampTransform') out[k] = new Date().toISOString();
    else if (kk === 'ArrayRemoveTransform') out[k] = (out[k] || []).filter((e: any) => !(v as any).elements.includes(e));
    else if (kk === 'ArrayUnionTransform') out[k] = [...(out[k] || []), ...(v as any).elements.filter((e: any) => !(out[k] || []).includes(e))];
    else if (merge && v && typeof v === 'object' && !Array.isArray(v) && kk === 'Object') out[k] = applyWrite(out[k], v, true);   // nested maps merge field by field (increments inside them too)
    else out[k] = clone(v);
  }
  return out;
}

export class FakeDb {
  data = new Map<string, Map<string, any>>();
  private col(n: string) { if (!this.data.has(n)) this.data.set(n, new Map()); return this.data.get(n)!; }
  seed(c: string, id: string, d: any) { this.col(c).set(id, clone(d)); }
  read(c: string, id: string) { return this.col(c).get(id); }
  collection(n: string) { return new FakeCol(this, n); }
  doc(path: string) { const [c, id] = path.split('/'); return new FakeRef(this, c, id); }
  async getAll(...refs: FakeRef[]) { (this as any).readCount = ((this as any).readCount || 0) + refs.length; return refs.map(r => r.snap()); }
  batch() { const ops: (() => void)[] = []; const b: any = {
    delete: (r: FakeRef) => { ops.push(() => r._delete()); return b; }, update: (r: FakeRef, d: any) => { ops.push(() => r._update(d)); return b; }, set: (r: FakeRef, d: any, o?: any) => { ops.push(() => r._set(d, o)); return b; },
    commit: async () => ops.forEach(f => f()) }; return b; }
  // Real Firestore retries a transaction whose documents changed underneath it; running them one at a time gives the same outcome.
  private txChain: Promise<unknown> = Promise.resolve();
  runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const run = this.txChain.then(() => this.runTx(fn));
    this.txChain = run.catch(() => {});
    return run;
  }
  private async runTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const writes: (() => void)[] = []; let wrote = false;
    const guard = () => { if (wrote) throw new Error('Firestore transactions require all reads to be executed before all writes.'); };
    const tx: any = {
      get: async (r: any) => { guard(); return r instanceof FakeQuery ? r.get() : r.snap(); },
      getAll: async (...refs: FakeRef[]) => { guard(); return refs.map(r => r.snap()); },
      set: (r: FakeRef, d: any, o?: any) => { wrote = true; writes.push(() => r._set(d, o)); return tx; },
      update: (r: FakeRef, d: any) => { wrote = true; writes.push(() => r._update(d)); return tx; },
      create: (r: FakeRef, d: any) => { wrote = true; writes.push(() => { if (r.snap().exists) throw new Error('ALREADY_EXISTS'); r._set(d); }); return tx; },
      delete: (r: FakeRef) => { wrote = true; writes.push(() => r._delete()); return tx; },
    };
    const res = await fn(tx); writes.forEach(f => f()); return res;
  }
}
class FakeSnap { constructor(public ref: FakeRef, private d: any) {} get exists() { return this.d !== undefined; } get id() { return this.ref.id; } data() { return this.d === undefined ? undefined : clone(this.d); } }
class FakeRef {
  constructor(private db: FakeDb, public col: string, public id: string) {}
  snap() { return new FakeSnap(this, this.db.read(this.col, this.id)); }
  async get() { (this.db as any).readCount = ((this.db as any).readCount || 0) + 1; return this.snap(); }
  async set(d: any, o?: any) { this._set(d, o); }
  async update(d: any) { this._update(d); }
  async delete() { this._delete(); }
  collection(n: string) { return new FakeCol(this.db, `${this.col}/${this.id}/${n}`); }
  _set(d: any, o?: any) { (this.db as any).col(this.col).set(this.id, applyWrite(this.db.read(this.col, this.id), d, !!o?.merge)); }
  _update(d: any) { if (!this.snap().exists) throw new Error(`NOT_FOUND: ${this.col}/${this.id}`); (this.db as any).col(this.col).set(this.id, applyWrite(this.db.read(this.col, this.id), d, true)); }
  _delete() { (this.db as any).col(this.col).delete(this.id); }
}
class FakeQuery {
  constructor(protected db: FakeDb, protected c: string, protected filters: [string, any, string][] = [], protected n = Infinity, protected ord: [string, 'asc' | 'desc'] | null = null) {}
  protected skip = 0; protected after: any = undefined;
  private copy(o: Partial<{ filters: any; n: number; ord: any; skip: number; after: any }>) { const q = new FakeQuery(this.db, this.c, o.filters ?? this.filters, o.n ?? this.n, o.ord ?? this.ord); q.skip = o.skip ?? this.skip; q.after = 'after' in o ? o.after : this.after; return q; }
  where(f: any, op: string, v: any) { if (!['==', 'array-contains', '>=', '<=', '<', '>'].includes(op)) throw new Error('fake: unsupported operator ' + op); return this.copy({ filters: [...this.filters, [typeof f === 'string' ? f : String(f), v, op]] }); }
  limit(n: number) { return this.copy({ n }); }
  offset(n: number) { return this.copy({ skip: n }); }
  startAfter(v: any) { return this.copy({ after: v }); }
  orderBy(f: any, dir: 'asc' | 'desc' = 'asc') { return this.copy({ ord: [String(f), dir] }); }
  count() { return { get: async () => { const n = (await this.get()).size; return { data: () => ({ count: n }) }; } }; }
  select(..._f: string[]) { return this; }
  async get() {
    const val = (id: string, d: any, f: string) => (f === '__name__' || f.endsWith('__name__') ? id : d[f]);
    const norm = (x: any) => (x && typeof x.toDate === 'function' ? x.toDate().toISOString() : x);
    let rows = [...(this.db as any).col(this.c).entries()].filter(([id, d]) => this.filters.every(([f, v, op]) => {
      const x = norm(val(id, d, f));
      return op === 'array-contains' ? Array.isArray(d[f]) && d[f].includes(v) : op === '==' ? x === v : x === undefined ? false : op === '>=' ? x >= v : op === '<=' ? x <= v : op === '<' ? x < v : x > v;
    }));
    if (this.ord) { const [f, dir] = this.ord; rows = rows.sort((a, b) => (val(a[0], a[1], f) > val(b[0], b[1], f) ? 1 : val(a[0], a[1], f) < val(b[0], b[1], f) ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
    if (this.after !== undefined && this.ord) { const [f, dir] = this.ord; const a = norm(this.after); rows = rows.filter(([id, d]) => (dir === 'desc' ? norm(val(id, d, f)) < a : norm(val(id, d, f)) > a)); }
    ((this as any).reads ??= []); (this.db as any).readCount = ((this.db as any).readCount || 0) + Math.min(rows.length - this.skip < 0 ? 0 : rows.length, this.skip + this.n);
    const docs = rows.slice(this.skip, this.skip + this.n)
      .map(([id]) => new FakeSnap(new FakeRef(this.db, this.c, id), this.db.read(this.c, id)));
    return { docs, empty: docs.length === 0, size: docs.length };
  }
}
class FakeCol extends FakeQuery {
  constructor(db: FakeDb, c: string) { super(db, c); }
  doc(id?: string) { return new FakeRef(this.db, this.c, id || `auto${Math.random().toString(36).slice(2, 10)}`); }
  async add(d: any) { const r = this.doc(); r._set(d); return r; }
}
