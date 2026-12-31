import { observeResize } from "~/lib/observeResize";
import { READ_ALOUD_SPEEDS } from "@t3tools/contracts/readAloud";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useGT } from "gt-react";
import { ArrowDownIcon, ArrowUpIcon, PauseIcon, PlayIcon, SquareIcon } from "lucide-react";
import { useFormattingLocale } from "~/i18n/I18nProvider";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { readAloudController } from "../../speech/readAloud";
import {
  readAloudAway,
  returnToReadAloud,
  subscribeReadAloudAway,
} from "../../speech/readAloudHighlight";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerBanner } from "./ComposerBanner";
import { VoiceWaveform } from "./VoiceInputPill";

/** Tucked above the composer while a reply is read: what it is doing, how loud, how fast. */
export function ReadAloudBar() {
  const view = useOwnerWindow();
  const gt = useGT();
  const speedFormat = new Intl.NumberFormat(useFormattingLocale());
  const state = useSyncExternalStore(
    readAloudController.subscribe,
    readAloudController.getSnapshot,
  );
  const { scroll } = readAloudController;
  const following = useSyncExternalStore(scroll.subscribe, scroll.isFollowing);
  const away = useSyncExternalStore(subscribeReadAloudAway, readAloudAway);
  const settings = useClientSettings((value) => value.readAloud);
  const shown =
    state.status === "loading" || state.status === "playing" || state.status === "paused";
  const [level, setLevel] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Follows the playing audio's loudness, which only the player reports.
  useEffect(() => (shown ? readAloudController.subscribeLevel(setLevel) : undefined), [shown]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Holds a document listener that pauses reading when a page video or audio starts.
  useEffect(() => {
    if (!shown) return;
    // Media events do not bubble, so only a capture listener hears every page video start.
    // The read-aloud audio is never in the document, so it does not pause itself.
    const pauseForMedia = () => readAloudController.pause();
    view.document.addEventListener("play", pauseForMedia, true);
    return () => view.document.removeEventListener("play", pauseForMedia, true);
  }, [shown, view]);
  if (!shown) return null;
  const paused = state.status === "paused";
  const toggle = paused ? gt`Resume reading` : gt`Pause reading`;
  return (
    <ComposerBanner.Attachment className="transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none">
      <ComposerBanner.Root role="toolbar" aria-label={gt`Read aloud`}>
        <NarrationBar />
        <ComposerBanner.Row>
          <ComposerBanner.Content className="gap-1.5">
            <BarButton
              label={toggle}
              onClick={() =>
                paused ? void readAloudController.resume() : readAloudController.pause()
              }
            >
              {paused ? (
                <PlayIcon className="fill-current" />
              ) : (
                <PauseIcon className="fill-current" />
              )}
            </BarButton>
            {/* Trimmed to its capitals, so centering lines the letters up with the icon, not the line box. */}
            <span className="min-w-0 truncate py-1 font-medium [text-box:trim-both_cap_alphabetic]">
              {state.status === "loading"
                ? gt`Preparing to read`
                : paused
                  ? gt`Paused`
                  : gt`Reading aloud`}
            </span>
          </ComposerBanner.Content>
          <ComposerBanner.Actions className="flex-nowrap">
            {state.status !== "loading" ? (
              <Badge
                variant="info"
                size="control"
                render={
                  <button
                    type="button"
                    aria-pressed={following}
                    onClick={following ? scroll.interrupt : returnToReadAloud}
                  />
                }
              >
                {!following && away && (away === "above" ? <ArrowUpIcon /> : <ArrowDownIcon />)}
                {following ? gt`Following` : gt`Follow along`}
              </Badge>
            ) : null}
            <div className="flex w-12 items-center">
              <VoiceWaveform level={paused ? 0 : level} />
            </div>
            {/* As wide as the widest speed, so picking one never moves the waveform. */}
            <div className="flex w-18 justify-end">
              <Select
                value={String(settings.speed)}
                onValueChange={(value) => {
                  const speed = Number(value);
                  void updateClientSettings({ readAloud: { ...settings, speed } });
                  void readAloudController.setSpeed(speed);
                }}
              >
                <SelectTrigger size="compact" variant="ghost" aria-label={gt`Read-aloud speed`}>
                  <SelectValue>{speedFormat.format(settings.speed)}×</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {READ_ALOUD_SPEEDS.map((speed) => (
                    <SelectItem key={speed} value={String(speed)}>
                      {speedFormat.format(speed)}×
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <BarButton label={gt`Stop reading`} onClick={() => readAloudController.stop()}>
              <SquareIcon className="fill-current" />
            </BarButton>
          </ComposerBanner.Actions>
        </ComposerBanner.Row>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}

function NarrationBar() {
  const gt = useGT();
  const narration = useSyncExternalStore(
    readAloudController.subscribeHighlight,
    readAloudController.getNarration,
  );
  if (!narration) return null;
  const { items, frame, settings } = narration;
  const ticker = settings.captionStyle === "ticker";
  const names = {
    automatic: gt`Automatic`,
    literal: gt`Read literally`,
    prose: gt`Read in prose`,
    findings: gt`Present findings`,
  };
  const actions = items.flatMap((item) =>
    item.available.map((mode) => ({
      id: item.index + "-" + mode,
      title: item.index + 1 + " · " + names[mode],
      index: item.index,
      mode,
      selected: mode === item.mode,
    })),
  );
  const caption = frame && (
    <div
      className={
        ticker ? "flex items-center overflow-hidden whitespace-pre" : "line-clamp-2 break-words"
      }
    >
      <span
        className={ticker ? "min-w-0 flex-1 overflow-hidden text-right" : "text-foreground"}
        style={ticker ? { direction: "rtl" } : undefined}
      >
        <bdi>{frame.before}</bdi>
      </span>
      <mark className="rounded bg-info/25 text-foreground">{frame.word}</mark>
      <span
        className={
          ticker ? "min-w-0 flex-1 overflow-hidden text-muted-foreground" : "text-muted-foreground"
        }
      >
        {frame.after}
      </span>
    </div>
  );
  return (
    <div
      className="group/narration relative flex items-center gap-2 px-2 text-sm"
      ref={measureNarrationSpace}
      data-rich-narration=""
    >
      {settings.captionPlacement !== "off" && (
        <div className="flex h-12 min-w-0 flex-1 items-center overflow-hidden">
          <div
            className={
              frame && settings.captionPlacement === "adaptive"
                ? "w-full group-[[data-side=true]]/narration:absolute group-[[data-side=true]]/narration:left-[calc(100%+1rem)] group-[[data-side=true]]/narration:w-52 group-[[data-side=true]]/narration:rounded-lg group-[[data-side=true]]/narration:bg-card group-[[data-side=true]]/narration:p-2"
                : "w-full"
            }
          >
            {caption}
          </div>
        </div>
      )}
      <div className="ml-auto">
        <Select
          value={null}
          onValueChange={(value) => {
            const a = actions.find((x) => x.id === value);
            if (a) void readAloudController.setNarrationMode(a.index, a.mode)?.catch(() => {});
          }}
        >
          <SelectTrigger size="compact" variant="ghost" aria-label={gt`Replay narration`}>
            <SelectValue>{frame ? String(frame.item + 1) : "↻"}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {actions.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.title}
                {a.selected ? " ✓" : ""}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
    </div>
  );
}
function measureNarrationSpace(el: HTMLDivElement | null) {
  if (!el) return;
  const parent = el.closest(".messages-timeline-scroll") ?? el.parentElement;
  const measure = () => {
    const rect = el.getBoundingClientRect();
    const right = rect.right + 234;
    const hit = el.ownerDocument.elementFromPoint(right - 100, rect.top + 10);
    el.dataset.side = String(
      right < el.ownerDocument.documentElement.clientWidth &&
        !!hit &&
        hit.contains(el) &&
        rect.left > 234,
    );
  };
  const unobserve = observeResize(parent ? [el, parent] : el, measure);
  window.addEventListener("resize", measure);
  measure();
  return () => {
    unobserve();
    window.removeEventListener("resize", measure);
  };
}
function BarButton(props: {
  readonly label: string;
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={props.label}
            onClick={props.onClick}
          >
            {props.children}
          </Button>
        }
      />
      <TooltipPopup>{props.label}</TooltipPopup>
    </Tooltip>
  );
}
