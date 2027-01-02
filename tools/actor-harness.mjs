/**
 * Headless actor preparation for tests.
 *   const actor = await prepareActor({ type: "character", system: {...}, items: [...] });
 *   actor.system.attributes.ac.normal
 */

const clone = (v) => (v === undefined ? v : structuredClone(v));
const getProperty = (o, p) => String(p).split(".").reduce((v, k) => v?.[k], o);
function setProperty(o, p, v) {
  const parts = String(p).split(".");
  const last = parts.pop();
  let cur = o;
  for (const k of parts) cur = cur[k] ??= {};
  cur[last] = v;
  return true;
}
function expandObject(o) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) setProperty(out, k, v);
  return out;
}
function mergeObject(a, b = {}, opts = {}) {
  const out = opts.inplace === false ? clone(a) : a;
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === "object" && !Array.isArray(v)) out[k] = mergeObject(out[k] && typeof out[k] === "object" ? out[k] : {}, v);
    else out[k] = v;
  }
  return out;
}

class Stub {}
class StubDoc {
  constructor(data = {}) {
    this._source = clone(data);
    Object.assign(this, clone(data));
    this.id = data._id || "harness";
    this.flags ??= {};
  }
  prepareBaseData() {}
  getFlag(scope, key) { return getProperty(this.flags?.[scope], key); }
  getRollData() { return this.system; }
  toObject() { return clone(this._source); }
}

let ActorClass = null;
export async function loadActorClass() {
  if (ActorClass) return ActorClass;
  globalThis.Actor ??= StubDoc;
  globalThis.Item ??= StubDoc;
  globalThis.Hooks ??= { on() {}, once() {}, call() {}, callAll() {} };
  globalThis.CONFIG ??= {};
  globalThis.foundry ??= {
    utils: {
      deepClone: clone, duplicate: clone, getProperty, setProperty, expandObject, mergeObject,
      hasProperty: (o, p) => getProperty(o, p) !== undefined,
      randomID: () => Math.random().toString(36).slice(2, 18).padEnd(16, "0"),
    },
    applications: { api: { ApplicationV2: Stub, HandlebarsApplicationMixin: (c) => c, DialogV2: Stub }, sheets: { ActorSheetV2: Stub, ItemSheetV2: Stub }, apps: { FormApplication: Stub, DocumentSheet: Stub } },
    appv1: { api: { Application: Stub, FormApplication: Stub, Dialog: Stub }, sheets: { ActorSheet: Stub, ItemSheet: Stub } },
    abstract: { DataModel: Stub, TypeDataModel: Stub },
  };
  globalThis.game ??= { settings: { get() { return undefined; }, settings: new Map() }, i18n: { localize: (s) => s, format: (s) => s }, user: { isGM: true }, actors: new Map(), packs: new Map() };
  ({ CTSDND35Actor: ActorClass } = await import("../module/documents/actor.mjs"));
  return ActorClass;
}

export async function prepareActor({ type = "character", name = "Test", system = {}, items = [], flags = {} } = {}) {
  const Cls = await loadActorClass();
  const actor = new Cls({ type, name, system, flags });
  actor.items = items.map((item, i) => {
    const doc = new StubDoc({ _id: `item${i}`, ...item });
    doc.system ??= {};
    doc.parent = actor;
    doc.actor = actor;
    return doc;
  });
  actor.items.get = (id) => actor.items.find((i) => i.id === id);
  actor.items.getName = (n) => actor.items.find((i) => i.name === n);
  actor.prepareBaseData();
  actor.prepareDerivedData();
  return actor;
}

export const cls = (name, level, system = {}) => ({ name, type: "class", system: { level, ...system } });
export const feat = (name, system = {}) => ({ name, type: "feat", system });
export const feature = (name, system = {}) => ({ name, type: "feature", system });
