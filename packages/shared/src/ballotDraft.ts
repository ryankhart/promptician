export const BALLOT_DRAFT_PARAM = "t3-ballot-draft";

export function ballotDraftKey(environmentId: string, threadId: string, attachmentId: string) {
  return "ballot-v1:" + JSON.stringify([environmentId, threadId, attachmentId]);
}

export function readBallotDraftMessage(value: unknown): string | undefined {
  if (
    typeof value !== "object" ||
    value === null ||
    !("method" in value) ||
    value.method !== "t3/ballot-save" ||
    !("state" in value) ||
    typeof value.state !== "string" ||
    value.state.length > 262144
  )
    return undefined;
  try {
    const state: unknown = JSON.parse(value.state);
    if (state && typeof state === "object" && "fields" in state && Array.isArray(state.fields))
      return value.state;
  } catch {
    return undefined;
  }
  return undefined;
}

export function ballotRestoreMessage(saved: string | null) {
  return { method: "t3/ballot-restore", state: saved };
}

// Runs inside the sandbox. Only the host knows the attachment identity and storage key.
export const ballotDraftScript = String.raw`
(function () {
  if (window.t3Ballot) return;
  const native = window.ReactNativeWebView;
  if (!native && parent === window) return;
  const channel = native ? null : new MessageChannel();
  let custom, customPending = false, restoring = false, ready = false;
  const pending = new Map();
  const values = new Map();
  const selector = 'textarea,select,input:is([type=text],[type=checkbox],[type=radio],[type=number],:not([type]))';
  function controls() {
    return Array.from(document.querySelectorAll(selector)).filter(el =>
      !el.closest('[autocomplete=off],[data-no-autosave]') && !el.autocomplete?.includes('password') && el.autocomplete !== 'one-time-code');
  }
  function key(el, list) {
    const choice = el.type === 'checkbox' || el.type === 'radio';
    return JSON.stringify([el.type, el.id, el.name, choice ? el.value : el.placeholder,
      el.id ? null : list.indexOf(el)]);
  }
  function save() {
    if (!ready || restoring) return;
    const state = JSON.stringify({fields:Array.from(values),custom});
    const message = {method:'t3/ballot-save',state};
    if (native) native.postMessage(JSON.stringify(message));
    else channel.port1.postMessage(message);
  }
  function edit(event) {
    const el = event.target;
    if (restoring || !event.isTrusted || !el.matches?.(selector)) return;
    if (event.type === 'change' && ['textarea','text','number'].includes(el.type)) return;
    const list = controls();
    if (!list.includes(el)) return;
    for (const field of list) {
      if (field !== el && !(el.type === 'radio' && field.type === 'radio' && el.name && el.name === field.name && el.form === field.form)) continue;
      const value = ['checkbox','radio'].includes(field.type) ? field.checked :
        field.multiple ? Array.from(field.selectedOptions, o => o.value) : field.value;
      (ready ? values : pending).set(key(field,list),value);
    }
    save();
  }
  function restore(event) {
    const message = event.data;
    if (message?.method !== 't3/ballot-restore') return;
    const state = JSON.parse(message.state || '{"fields":[]}');
    restoring = true;
    try {
      values.clear();
      for (const pair of state.fields) if (Array.isArray(pair)) values.set(pair[0],pair[1]);
      for (const [k,v] of pending) values.set(k,v);
      if (!customPending) custom = state.custom;
      const list = controls();
      for (const el of list) {
        const k = key(el,list);
        if (!values.has(k) || pending.has(k)) continue;
        const v = values.get(k);
        if (typeof v === 'boolean') el.checked = v;
        else if (Array.isArray(v) && el.selectedOptions) {
          for (const o of el.options) o.selected = v.includes(o.value);
        } else if (typeof v === 'string') el.value = v;
      }
      ready = true;
      window.dispatchEvent(new CustomEvent('t3-ballot-restored',{detail:custom}));
    } finally { restoring = false; }
    if (pending.size || customPending) { pending.clear(); customPending = false; save(); }
  }
  window.t3Ballot = {
    get state() { return custom; },
    save(value) { if (!restoring) { customPending = !ready; custom = value; save(); } }
  };
  function start() {
    document.addEventListener('input',edit,true);
    document.addEventListener('change',edit,true);
    const hello = {method:'t3/ballot-ready'};
    if (native) {
      window.addEventListener('message',restore);
      native.postMessage(JSON.stringify(hello));
    } else {
      channel.port1.onmessage = restore;
      parent.postMessage(hello,'*',[channel.port2]);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();true;`;
