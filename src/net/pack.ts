// 바뀐 것만 보내기. 서버는 마지막으로 보낸 모습과 지금 모습을 견줘 다른 곳만 적고, 받는 쪽은 그것을 덧입혀 같은 모습을 만든다.
// 웹소켓은 순서와 도착을 지켜 주므로 '마지막으로 보낸 것'을 기준으로 삼아도 어긋나지 않는다.

type Json = unknown;
type Obj = Record<string, Json>;
export interface Entity { id: number }

/** 소수 셋째 자리(1mm, 0.001초)까지만 보낸다. 글자 수가 절반으로 준다. */
export const round = (v: number): number => { const r = Math.round(v * 1000) / 1000; return r === 0 ? 0 : r; };

/**
 * live를 줄여 베낀다. prev와 같은 부분은 prev의 것을 그대로 돌려주므로, 바뀌었는지를 `===`로 알 수 있다.
 * 돌려준 값은 아무도 고치지 않는다.
 */
export function fresh<T>(prev: Json, live: T): T {
  if (typeof live === 'number') return round(live) as T;
  if (typeof live !== 'object' || live === null) return live;
  if (Array.isArray(live)) {
    const old = Array.isArray(prev) ? prev : null, out = new Array(live.length);
    let same = old !== null && old.length === live.length;
    for (let i = 0; i < live.length; i++) { out[i] = fresh(old?.[i], live[i]); if (same && out[i] !== old![i]) same = false; }
    return (same ? old : out) as T;
  }
  const old = typeof prev === 'object' && prev !== null && !Array.isArray(prev) ? (prev as Obj) : null, src = live as Obj;
  let out: Obj | null = old ? null : {}, n = 0;
  for (const k in src) {
    const v = src[k];
    if (v === undefined) continue; // JSON에는 없는 값이다.
    const f = fresh(old?.[k], v);
    if (!out && (f !== old![k] || !(k in old!))) { out = {}; for (const j in src) { if (j === k) break; if (src[j] !== undefined) out[j] = old![j]; } }
    if (out) out[k] = f;
    n++;
  }
  if (out) return out as T;
  let m = 0; for (const _ in old!) m++;
  if (m === n) return old as T;
  out = {}; for (const k in src) if (src[k] !== undefined) out[k] = old![k]; // 사라진 값이 있다.
  return out as T;
}

/** 물건 하나가 달라진 곳: [새 값, 안쪽만 달라진 값, 사라진 이름] */
export type Patch = [Obj, Record<string, Patch>?, string[]?];
const plain = (v: Json): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function diff(a: Obj, b: Obj): Patch | null {
  const set: Obj = {}, deep: Record<string, Patch> = {}, gone: string[] = [];
  let sets = 0, deeps = 0;
  for (const k in b) {
    const x = a[k], y = b[k];
    if (x === y) continue;
    if (plain(x) && plain(y)) { const d = diff(x, y); if (d) { deep[k] = d; deeps++; } } else if (!same(x, y)) { set[k] = y; sets++; }
  }
  for (const k in a) if (!(k in b)) gone.push(k);
  if (gone.length) return [set, deep, gone];
  return deeps ? [set, deep] : sets ? [set] : null;
}
export function same(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!plain(a) || !plain(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every(k => k in b && same(a[k], b[k]));
}
/** 덧입힌 새 물건을 돌려준다. 옛것은 고치지 않는다. */
export function patch<T>(a: T, p: Patch): T {
  const out: Obj = { ...(a as Obj), ...p[0] };
  if (p[1]) for (const k in p[1]) out[k] = patch((a as Obj)[k], p[1][k]);
  if (p[2]) for (const k of p[2]) delete out[k];
  return out as T;
}

/** 목록이 달라진 곳. 목록은 늘 id 순서다. */
export interface ListPatch { /** 새로 보이는 것 */ a?: Entity[]; /** 사라진 것 */ x?: number[]; /** 달라진 것 */ p?: [number, Patch][] }
const known = new WeakMap<object, WeakMap<object, Patch | null>>();
/** 여러 사람에게 같은 변화를 보낼 때 한 번만 센다. */
function diffOnce(a: Entity, b: Entity): Patch | null {
  let m = known.get(b);
  if (!m) known.set(b, m = new WeakMap());
  let d = m.get(a);
  if (d === undefined) m.set(a, d = diff(a as unknown as Obj, b as unknown as Obj));
  return d;
}
export function diffList(a: readonly Entity[], b: readonly Entity[]): ListPatch | null {
  if (a === b) return null;
  const out: ListPatch = {};
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    const x = a[i], y = b[j];
    if (!y || (x && x.id < y.id)) { (out.x ??= []).push(x.id); i++; }
    else if (!x || y.id < x.id) { (out.a ??= []).push(y); j++; }
    else { if (x !== y) { const d = diffOnce(x, y); if (d) (out.p ??= []).push([x.id, d]); } i++; j++; }
  }
  return out.a || out.x || out.p ? out : null;
}
export function patchList<T extends Entity>(a: readonly T[], p: ListPatch): T[] {
  const gone = p.x && new Set(p.x), changed = p.p && new Map(p.p), out: T[] = [];
  for (const e of a) { if (gone?.has(e.id)) continue; const d = changed?.get(e.id); out.push(d ? patch(e, d) : e); }
  if (p.a) { out.push(...(p.a as T[])); out.sort((x, y) => x.id - y.id); }
  return out;
}
