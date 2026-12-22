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

export interface UnfinishedBallot {
  readonly attachmentId: string;
  readonly title: string;
  readonly answer?: string;
}

const EMPTY_UNFINISHED: ReadonlyArray<UnfinishedBallot> = [];
export function parseUnfinishedBallots(raw: string | null): ReadonlyArray<UnfinishedBallot> {
  if (!raw) return EMPTY_UNFINISHED;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_UNFINISHED;
    const seen = new Set<string>();
    const list: UnfinishedBallot[] = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) continue;
      const { attachmentId, title, answer } = item as Record<string, unknown>;
      if (typeof attachmentId !== "string" || attachmentId.length === 0 || seen.has(attachmentId)) {
        continue;
      }
      seen.add(attachmentId);
      list.push({
        attachmentId,
        title: typeof title === "string" ? title : "",
        ...(typeof answer === "string" && answer.length > 0 ? { answer } : {}),
      });
    }
    return list.length > 0 ? list : EMPTY_UNFINISHED;
  } catch {
    return EMPTY_UNFINISHED;
  }
}

export function upsertUnfinishedBallot(list: readonly UnfinishedBallot[], entry: UnfinishedBallot) {
  const current = list.find((item) => item.attachmentId === entry.attachmentId);
  const title = ballotDisplayTitle(current?.title ?? "") || ballotDisplayTitle(entry.title);
  if (current && current === list[0] && current.answer === entry.answer && current.title === title)
    return list;
  return [{ ...entry, title }, ...list.filter((item) => item !== current)];
}
export function ballotDisplayTitle(title: string) {
  const text = title.trim();
  return text === "HTML" ? "" : text;
}
// Match whole lines, consuming each block once so overlapping summaries cannot clear two shortcuts.
export function remainingBallots<T extends { readonly answer?: string }>(
  items: readonly T[],
  message: string,
) {
  const clean = (s: string) => s.replaceAll("\r\n", "\n").trim();
  let rest = "\n" + clean(message) + "\n";
  const sent = new Set<T>();
  for (const item of [...items].sort((a, b) => (b.answer?.length ?? 0) - (a.answer?.length ?? 0))) {
    const answer = clean(item.answer ?? "");
    if (!answer) continue;
    const block = "\n" + answer + "\n";
    const at = rest.indexOf(block);
    if (at < 0) continue;
    sent.add(item);
    rest = rest.slice(0, at) + "\n\n" + rest.slice(at + block.length);
  }
  return sent.size ? items.filter((item) => !sent.has(item)) : items;
}

export function ballotRestoreMessage(saved: string | null, resume = false) {
  return { method: "t3/ballot-restore", state: saved, resume };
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
  let ballot, lastState;
  function save() {
    if (!ready || restoring) return;
    const state = JSON.stringify({fields:Array.from(values),custom});
    if (state === lastState) return;
    lastState = state;
    // The host bootstrap defines the bridge on every page, including non-ballot forms.
    ballot ??= Array.from(document.scripts).some(script =>
      script.previousElementSibling?.id !== 't3-theme' && script.textContent.includes('t3' + 'Compose')) ||
      Array.from(document.querySelectorAll('[onclick],[onsubmit]')).some(el => ['onclick','onsubmit'].some(name => el.getAttribute(name)?.includes('t3' + 'Compose')));
    const message = {method:'t3/ballot-save',state,ballot};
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
  function resumeBallot() {
    const fields = controls().filter(el => !el.matches(':disabled') && !el.closest('[hidden],[data-ballot-optional]'));
    const hasChoices = fields.some(el => el.matches('select,input[type=radio],input[type=checkbox]'));
    const group = el => el.closest('[data-ballot-question],fieldset,[role=group],[role=radiogroup]');
    function unanswered(el) {
      if (el.matches('[data-ballot-unanswered]')) return !el.closest('[hidden],[data-ballot-optional]');
      if (!fields.includes(el)) return false;
      if (el.type === 'radio' || el.type === 'checkbox') {
        if (el.required && el.type === 'checkbox') return !el.checked;
        return !fields.some(other => other.checked && other.type === el.type && other.form === el.form &&
          (el === other || (el.name ? other.name === el.name : group(el) && group(el) === group(other))));
      }
      if (!el.required && !el.matches('select,[data-ballot-answer]') &&
        (hasChoices || /note|comment|optional/i.test([el.name,el.id,el.placeholder].join(' ')))) return false;
      return !el.value.trim();
    }
    const first = Array.from(document.querySelectorAll(selector + ',[data-ballot-unanswered]')).find(unanswered);
    const done = document.querySelector('[data-ballot-done],#done') ||
      Array.from(document.querySelectorAll('button,input[type=submit],[role=button]')).find(el => /done|finish|add to (chat|prompt)/i.test(el.textContent || el.value));
    const target = first ? group(first) || first.closest('label') || first : done;
    if (target) {
      for (let node=target;node;node=node.parentElement) if (node.tagName==='DETAILS') node.open=true;
      target.scrollIntoView({block:'center',behavior:'instant'});
    }
  }
  function restore(event) {
    const message = event.data;
    if (message?.method !== 't3/ballot-restore') return;
    const state = JSON.parse(message.state || '{"fields":[]}');
    lastState = message.state || '{"fields":[]}';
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
    if (message.resume) requestAnimationFrame(resumeBallot);
    if (pending.size || customPending) { pending.clear(); customPending = false; save(); }
  }
  window.t3Ballot = {
    get state() { return custom; },
    save(value) { if (!restoring) { customPending = !ready; custom = value; save(); } }
  };
  function start() {
    // Saved pages can use nearly identical theme colors for idle and pressed buttons.
    const style = document.createElement('style');
    style.textContent = ':where(button,[role="button"])[aria-pressed="true"]{box-shadow:inset 0 0 0 2px currentColor}';
    document.head.appendChild(style);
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
