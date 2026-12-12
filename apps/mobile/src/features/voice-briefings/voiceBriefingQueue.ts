// Custom build: voice briefings, spoken one at a time, each optionally followed by a spoken reply.
import {
  briefingInvitesReply,
  briefingMaySendReply,
  briefingText,
  spokenAddition,
  spokenReplyIsClear,
  type Briefing,
} from "./voiceBriefings";

export interface VoiceBriefingSettings {
  /** Listen for a reply after a briefing that invites one. */
  readonly listen: boolean;
  /** Send a clear reply instead of leaving it as a draft. */
  readonly send: boolean;
}

export interface VoiceBriefingDependencies {
  readonly settings: () => VoiceBriefingSettings;
  /** Why the phone must stay quiet: a call, silent or vibrate, Do not disturb. Null when it may speak. */
  readonly blocker: () => string | null;
  /** The app's own audio is in use: talk mode, a dictation, or a reply being read aloud. */
  readonly busy: () => boolean;
  /** The thread is on screen with the app open, so the person already sees it. */
  readonly isOnScreen: (briefing: Briefing) => boolean;
  /** The thread still waits on the user for the same reason. */
  readonly stillWaiting: (briefing: Briefing) => boolean;
  /** The question a thread asks, when it has a question card. */
  readonly question: (briefing: Briefing) => Promise<string | null>;
  /**
   * Resolves true once `text` was spoken to the end. A briefing stops early if the thread comes
   * on screen; both kinds stop if the phone must go quiet while it loads or plays.
   */
  readonly speak: (
    briefing: Briefing,
    text: string,
    kind: "briefing" | "acknowledgement",
  ) => Promise<boolean>;
  /** The microphone may listen now: the app is on screen and the thread's message box is free. */
  readonly canListen: (briefing: Briefing) => Promise<boolean>;
  /** Hands-free dictation into the thread's message box; the draft before and after, or null. */
  readonly listen: (
    briefing: Briefing,
  ) => Promise<{ readonly before: string; readonly after: string } | null>;
  /** Sends the thread's draft (`text`) and empties its message box; false if it couldn't. */
  readonly send: (briefing: Briefing, text: string) => Promise<boolean>;
  readonly log: (message: string) => void;
  readonly wait: (ms: number) => Promise<void>;
}

/** How long a briefing waits for the app's own audio (talk mode, dictation, read aloud) to end. */
export const BUSY_WAIT_MS = 60_000;
const BUSY_POLL_MS = 2_000;

export class VoiceBriefingQueue {
  private readonly dependencies: VoiceBriefingDependencies;
  private queue: Briefing[] = [];
  private draining: Promise<void> | null = null;
  private generation = 0;

  constructor(dependencies: VoiceBriefingDependencies) {
    this.dependencies = dependencies;
  }

  /** Queues briefings; a newer one for a thread replaces its older one still waiting to be said. */
  add(briefings: ReadonlyArray<Briefing>): void {
    if (briefings.length === 0) return;
    const keys = new Set(briefings.map((briefing) => briefing.key));
    this.queue = [...this.queue.filter((briefing) => !keys.has(briefing.key)), ...briefings];
    this.kick();
  }

  private kick(): void {
    this.draining ??= this.drain().finally(() => {
      this.draining = null;
      // Added after the loop's last look, before this ran.
      if (this.queue.length > 0) this.kick();
    });
  }

  /** Resolves once everything queued has been said (or skipped). */
  async idle(): Promise<void> {
    while (this.draining !== null) await this.draining;
  }

  /** Drops what is still waiting to be said, as when briefings are turned off. */
  clear(): void {
    this.queue = [];
    this.generation += 1;
  }

  get pending(): number {
    return this.queue.length;
  }

  private async drain(): Promise<void> {
    for (let next = this.queue.shift(); next !== undefined; next = this.queue.shift()) {
      try {
        await this.brief(next, this.generation);
      } catch (error) {
        this.dependencies.log(`briefing failed: ${String(error)}`);
      }
    }
  }

  private async brief(briefing: Briefing, generation: number): Promise<void> {
    const deps = this.dependencies;
    const current = () => generation === this.generation;
    // Loaded first, so the checks below hold right up to the moment it speaks.
    const question = briefing.kind === "input" ? await deps.question(briefing) : null;
    if (!current()) return;
    for (let waited = 0; deps.busy(); waited += BUSY_POLL_MS) {
      if (waited >= BUSY_WAIT_MS) {
        deps.log(`skipped ${briefing.kind}: the app's audio stayed busy`);
        return;
      }
      await deps.wait(BUSY_POLL_MS);
      if (!current()) return;
    }
    if (!deps.stillWaiting(briefing)) {
      deps.log(`skipped ${briefing.kind}: no longer waiting`);
      return;
    }
    if (deps.isOnScreen(briefing)) {
      deps.log(`skipped ${briefing.kind}: on screen`);
      return;
    }
    const blocked = deps.blocker();
    if (blocked !== null) {
      deps.log(`stayed quiet for ${briefing.kind}: ${blocked}`);
      return;
    }
    const text = briefingText({ kind: briefing.kind, title: briefing.title, question });
    deps.log(`speaking ${briefing.kind}`);
    if (!(await deps.speak(briefing, text, "briefing")) || !current()) return;

    if (!deps.settings().listen || !briefingInvitesReply(briefing.kind)) return;
    if (deps.blocker() !== null || !(await deps.canListen(briefing)) || !current()) {
      deps.log("not listening: the app isn't on screen or the microphone is busy");
      return;
    }
    deps.log("listening for a reply");
    const heard = await deps.listen(briefing);
    const said = heard === null ? null : spokenAddition(heard.before, heard.after);
    if (heard === null || said === null || !current()) {
      deps.log("heard no reply");
      return;
    }
    // Read again now: the setting may have changed while it listened.
    const send =
      deps.settings().send &&
      briefingMaySendReply(briefing.kind) &&
      heard.before.trim().length === 0 &&
      spokenReplyIsClear(said) &&
      deps.stillWaiting(briefing);
    if (send && (await deps.send(briefing, heard.after.trim()))) {
      deps.log("sent the reply");
      if (current() && deps.blocker() === null) {
        await deps.speak(briefing, "Sent.", "acknowledgement");
      }
      return;
    }
    deps.log("left the reply as a draft");
    if (current() && deps.blocker() === null) {
      await deps.speak(briefing, "Left as a draft.", "acknowledgement");
    }
  }
}
