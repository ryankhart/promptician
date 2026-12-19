import {
  ballotDraftScript,
  ballotDraftKey,
  FILE_PREVIEW_SCROLL_SCRIPT,
  HTML_RENDER_ESCAPE_SCRIPT,
  injectHtmlRenderBootstrap,
  readFilePreviewScroll,
} from "@t3tools/shared/htmlRender";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";

import { onBallotPicks } from "../../ballot";
import { BallotResume } from "../chat/BallotResume";
import { rememberBallot, ballotMessageSent } from "../../unfinishedBallots";
import { HtmlRenderDialog } from "../chat/HtmlRenderDialog";
import { BrowserDocumentFrame, HtmlRenderDocument } from "./BrowserDocumentFrame";

const links = vi.hoisted(() => ({
  openLink: vi.fn(async () => undefined),
  openChangeRequestLink: vi.fn(() => false),
  openIssueLink: vi.fn(() => true),
}));
vi.mock("~/browser/useOpenLink", () => ({ useOpenLink: () => links.openLink }));
vi.mock("~/lib/openPullRequestLink", () => ({
  useOpenChangeRequestLink: () => links.openChangeRequestLink,
}));
vi.mock("~/lib/openIssueLink", () => ({ useOpenIssueLink: () => links.openIssueLink }));

const asset = vi.hoisted(() => vi.fn());
vi.mock("~/assets/assetUrls", () => ({ useAssetUrlState: asset }));

const sizeChanged = (height: number) => ({
  jsonrpc: "2.0",
  method: "ui/notifications/size-changed",
  params: { height },
});

describe("HtmlRenderDocument", () => {
  it("keeps unfinished ballot edits through remounts and shares them only with the same ballot", async () => {
    const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("thread"));
    const key = ballotDraftKey("local", "thread", "first");
    localStorage.removeItem(key);
    const restored = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener(
      "message",
      (event) => {
        if (event.data?.result) restored(event.data.result);
      },
      { signal: listener.signal },
    );
    const html =
      injectHtmlRenderBootstrap(`<label><input type="checkbox">Yes</label><textarea></textarea>
      <button onclick="t3Ballot.save({pick:42})">Custom</button><output></output>
      <script>addEventListener("t3-ballot-restored", e=>parent.postMessage({result:[document.querySelector('input').checked,document.querySelector('textarea').value,e.detail?.pick]},'*'))</script>`) +
      `<script>${ballotDraftScript}</script>`;
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _cleanup = {
      [Symbol.dispose]: () => {
        URL.revokeObjectURL(src);
        localStorage.removeItem(key);
      },
    };
    const view = (id: string, title: string) => (
      <HtmlRenderDocument
        key={id + title}
        src={src}
        title={title}
        attachmentId={id}
        threadRef={threadRef}
      />
    );
    await using screen = await render(view("first", "Inline"));
    const inline = page.frameLocator(screen.getByTitle("Inline"));
    await vi.waitFor(() => expect(restored).toHaveBeenCalledWith([false, "", undefined]));
    await inline.getByRole("checkbox").click();
    await inline.getByRole("button").click();
    await inline.getByRole("textbox").fill("last words");
    await screen.rerender(view("second", "Other"));
    await vi.waitFor(() => expect(restored).toHaveBeenCalledTimes(2));
    expect(restored).toHaveBeenLastCalledWith([false, "", undefined]);
    await screen.rerender(
      <>
        {view("first", "Inline")}
        {view("first", "Expanded")}
      </>,
    );
    const expanded = page.frameLocator(screen.getByTitle("Expanded"));
    await vi.waitFor(() => expect(restored).toHaveBeenCalledTimes(4));
    expect(restored).toHaveBeenLastCalledWith([true, "last words", 42]);
    await expanded.getByRole("textbox").fill("updated");
    await vi.waitFor(() => expect(restored).toHaveBeenCalledWith([true, "updated", 42]));
  });

  it("resumes at a skipped question and keeps other ballots until their answers are sent", async () => {
    const thread = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("resume-test"));
    const key = scopedThreadKey(thread);
    const first = { attachmentId: "travel", title: "Travel plans" };
    const second = { attachmentId: "menu", title: "Dinner menu" };
    const markup =
      injectHtmlRenderBootstrap(`<fieldset><input type=radio checked name=first><textarea placeholder="Optional note"></textarea></fieldset>
    <div style="height:1400px"></div><fieldset id=skip><input type=radio name=second>Skipped</fieldset>
    <div style="height:1400px"></div><button onclick="t3Compose('Travel answers');t3Compose('More details')">Done</button>
    <script>addEventListener('scroll',()=>parent.postMessage({landed:document.querySelector('#skip').getBoundingClientRect().top < innerHeight && document.querySelector('#skip').getBoundingClientRect().bottom > 0 ? 'skip':'done'},'*'))</script>`) +
      `<script>${ballotDraftScript}</script>` +
      HTML_RENDER_ESCAPE_SCRIPT;
    const url = URL.createObjectURL(new Blob([markup], { type: "text/html" }));
    asset.mockReturnValue({ _tag: "Success", url });
    const listener = new AbortController();
    const landed = vi.fn();
    window.addEventListener(
      "message",
      (e) => {
        if (e.data?.landed) landed(e.data.landed);
      },
      { signal: listener.signal },
    );
    using _cleanup = {
      [Symbol.dispose]: () => {
        listener.abort();
        URL.revokeObjectURL(url);
        asset.mockReset();
        localStorage.removeItem("t3-ballot-resume" + key);
        localStorage.removeItem(ballotDraftKey("local", "resume-test", "travel"));
      },
    };
    using _picks = { [Symbol.dispose]: onBallotPicks(() => true) };
    {
      await using inline = await render(
        <HtmlRenderDocument threadRef={thread} {...first} src={url} />,
      );
      await page
        .frameLocator(inline.getByTitle("Travel plans"))
        .getByRole("textbox")
        .fill("A note");
      await vi.waitFor(() =>
        expect(localStorage.getItem("t3-ballot-resume" + key)).toContain("travel"),
      );
    }
    rememberBallot(key, { ...second, answer: "Dinner answers" });
    await using screen = await render(
      <div style={{ paddingTop: 200, width: 350 }}>
        <BallotResume thread={thread} />
        <textarea aria-label="Message" />
      </div>,
    );
    const trigger = screen.getByRole("button", { name: /Resume/ });
    await trigger.click();
    await expect.element(page.getByRole("menu")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await trigger.click();
    await expect.element(page.getByRole("menu")).toBeVisible();
    await screen.getByRole("textbox").click();
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await trigger.click();
    await page.getByRole("menuitem", { name: "Travel plans" }).click();
    await vi.waitFor(() => expect(landed).toHaveBeenCalledWith("skip"));
    await page.frameLocator(page.getByTitle("Travel plans")).getByRole("radio").nth(1).click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    ballotMessageSent(key, "unrelated");
    await expect.element(trigger).toHaveTextContent("Resume (2)");
    ballotMessageSent(key, "notes\nDinner answers");
    await expect.element(trigger).toHaveTextContent("Resume · Travel plans");
    await trigger.click();
    await vi.waitFor(() => expect(landed).toHaveBeenCalledWith("done"));
    await page
      .frameLocator(page.getByTitle("Travel plans"))
      .getByRole("button", { name: "Done" })
      .click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(trigger).toHaveTextContent("Resume · Travel plans");
    ballotMessageSent(key, "notes\n\nTravel answers\n\nMore details");
    await expect.element(trigger).not.toBeInTheDocument();
  });
  it("focuses the fullscreen document and closes on an unhandled Escape", async () => {
    const reported = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener("message", (event) => reported(event.data), {
      signal: listener.signal,
    });
    const html =
      injectHtmlRenderBootstrap(`<!doctype html><html><body><script>
      parent.postMessage("Preview loaded", "*");
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || document.body.dataset.escaped) return;
        event.preventDefault();
        document.body.dataset.escaped = "true";
        parent.postMessage("Preview handled Escape", "*");
      });
    </script></body></html>`) + HTML_RENDER_ESCAPE_SCRIPT;
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const onClose = vi.fn();
    await using _screen = await render(
      <HtmlRenderDialog
        src={src}
        htmlRender={{ attachmentId: "report", title: "Report", height: 300 }}
        onClose={onClose}
      />,
    );

    const frame = page.getByRole("dialog").getByTitle("Report");
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Preview loaded"));
    await expect.element(frame).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Preview handled Escape"));
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("reports the page's first height and ignores messages from other windows", async () => {
    using pageUrl = (() => {
      const page = `<script>parent.postMessage(${JSON.stringify(sizeChanged(321))}, "*");</script>`;
      const url = URL.createObjectURL(new Blob([page], { type: "text/html" }));
      return { url, [Symbol.dispose]: () => URL.revokeObjectURL(url) };
    })();
    const onContentHeight = vi.fn();
    await using _screen = await render(
      <HtmlRenderDocument src={pageUrl.url} title="Report" onContentHeight={onContentHeight} />,
    );

    await vi.waitFor(() => expect(onContentHeight).toHaveBeenCalledWith(321));

    // Listeners run in registration order, so once this one sees the message the frame's has too.
    const delivered = new Promise<void>((resolve) =>
      window.addEventListener("message", () => resolve(), { once: true }),
    );
    window.postMessage(sizeChanged(999), "*");
    await delivered;
    expect(onContentHeight).toHaveBeenCalledTimes(1);
  });

  it("opens a clicked issue link beside the thread, as chat Markdown does", async () => {
    const issueUrl = "https://github.com/pingdotgg/t3code/issues/41939";
    const html = injectHtmlRenderBootstrap(
      `<!doctype html><html><body><a href="${issueUrl}">Issue #41939</a></body></html>`,
    );
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("thread"));
    await using screen = await render(
      <HtmlRenderDocument src={src} title="Links" threadRef={threadRef} />,
    );

    await page.frameLocator(screen.getByTitle("Links")).getByRole("link").click();

    // The frame tries the pull request handler first, then settles the click in the same call.
    await vi.waitFor(() => expect(links.openChangeRequestLink).toHaveBeenCalled());
    expect(links.openLink).not.toHaveBeenCalled();
    expect(links.openIssueLink).toHaveBeenCalledWith(
      expect.anything(),
      issueUrl,
      threadRef.environmentId,
    );
  });
});

const scrollIntoViewPage = injectHtmlRenderBootstrap(`<!doctype html><html><head><style>
  .fill { height: 1400px; }
  .panel { height: 200px; overflow: auto; }
  .card { height: 100px; overflow: hidden; }
  .gap { height: 600px; }
  .card .gap { height: 300px; }
</style></head><body>
  <nav id="top">Index</nav>
  <div class="fill"></div>
  <div class="panel" id="panel"><div class="gap"></div>
    <div class="card" id="card"><div class="gap"></div><p id="deep">Deep</p></div>
  </div>
<script>
  addEventListener("message", function(event) {
    if (event.data?.type !== "scroll-into-view") return;
    document.getElementById(event.data.id).scrollIntoView({ block: "nearest" });
    parent.postMessage({
      type: "scrolled",
      id: event.data.id,
      card: document.getElementById("card").scrollTop,
      panel: document.getElementById("panel").scrollTop,
      page: document.scrollingElement.scrollTop,
    }, "*");
  });
</script></body></html>`);

// Inline chat frames are fitted and contained; the expanded view keeps native scrolling, since
// its dialog scroller is how the page's own navigation reaches a section.
it.each([{ name: "a fitted inline frame", containScroll: true, fitted: true }])(
  "scrolls only what it should when a page script scrolls into view in $name",
  async (frameCase) => {
    const src = URL.createObjectURL(new Blob([scrollIntoViewPage], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const scroller = document.createElement("div");
    scroller.style.cssText = "height: 400px; overflow: auto; width: 728px;";
    const scrolled = vi.fn();
    const messages = new AbortController();
    using _messages = { [Symbol.dispose]: () => messages.abort() };
    window.addEventListener(
      "message",
      (event) => {
        if (event.data?.type === "scrolled") scrolled(event.data);
      },
      { signal: messages.signal },
    );
    const contentHeight = vi.fn((height: number) => {
      if (frameCase.fitted) scroller.style.setProperty("--content-height", `${height}px`);
    });
    await using screen = await render(
      <>
        <style>{`iframe[title="Index"] {
        display: block; width: 100%; height: var(--content-height, 300px); border: 0;
      }`}</style>
        <div style={{ height: 600 }} />
        <HtmlRenderDocument
          src={src}
          title="Index"
          containScroll={frameCase.containScroll}
          onContentHeight={contentHeight}
        />
        <div style={{ height: 100 }} />
      </>,
      { container: scroller },
    );

    const frame = screen.getByTitle("Index").element() as HTMLIFrameElement;
    await vi.waitFor(() => expect(contentHeight).toHaveBeenCalled());
    if (frameCase.fitted) {
      await vi.waitFor(() => expect(frame.getBoundingClientRect().height).toBeGreaterThan(1400));
    }
    scroller.scrollTop = scroller.scrollHeight;
    const scrollTop = scroller.scrollTop;

    frame.contentWindow?.postMessage({ type: "scroll-into-view", id: "deep" }, "*");
    await vi.waitFor(() =>
      expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ id: "deep" })),
    );
    const deep = scrolled.mock.lastCall?.[0];
    // Every scroller inside the page moves, as the browser would: the clipped card, its panel,
    // and in a capped frame the page itself.
    expect(deep.card).toBeGreaterThan(0);
    expect(deep.panel).toBeGreaterThan(0);
    if (!frameCase.fitted) expect(deep.page).toBeGreaterThan(0);
    expect(scroller.scrollTop).toBe(scrollTop);

    frame.contentWindow?.postMessage({ type: "scroll-into-view", id: "top" }, "*");
    await vi.waitFor(() =>
      expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ id: "top" })),
    );
    if (frameCase.containScroll) expect(scroller.scrollTop).toBe(scrollTop);
    else expect(scroller.scrollTop).toBeLessThan(scrollTop);
  },
);

describe("BrowserDocumentFrame", () => {
  it("opens the next revision where the reader left the page", async () => {
    // The first page scrolls itself, as a reader would; the second is served without scrolling.
    const tall = '<div style="height:5000px">report</div>';
    using pages = (() => {
      const urls = [
        `${tall}<script>addEventListener("load",()=>scrollTo(0,1200))</script>`,
        tall,
      ].map((body) =>
        URL.createObjectURL(new Blob([body + FILE_PREVIEW_SCROLL_SCRIPT], { type: "text/html" })),
      );
      return { urls, [Symbol.dispose]: () => urls.forEach((url) => URL.revokeObjectURL(url)) };
    })();
    const [first, second] = pages.urls as [string, string];
    const reports: Array<{ source: MessageEventSource | null; y: number }> = [];
    const onMessage = (event: MessageEvent) => {
      const scroll = readFilePreviewScroll(event.data);
      if (scroll !== undefined) reports.push({ source: event.source, y: scroll.y });
    };
    window.addEventListener("message", onMessage);
    using _listener = { [Symbol.dispose]: () => window.removeEventListener("message", onMessage) };
    const frame = (revision: string, src: string) => (
      <div className="flex h-75 w-100 flex-col">
        <BrowserDocumentFrame
          src={src}
          title="Report"
          pdf={false}
          documentKey={`report:${revision}`}
          documentId="report"
        />
      </div>
    );
    await using screen = await render(frame("1", first));
    const iframes = () => Array.from(screen.container.querySelectorAll("iframe"));
    await vi.waitFor(() => expect(reports.map((report) => report.y)).toContain(1200));

    await screen.rerender(frame("2", second));
    await vi.waitFor(() => expect(iframes().map((element) => element.src)).toEqual([second]));
    const shown = iframes()[0]!.contentWindow;
    expect(
      reports.filter((report) => report.source === shown).map((report) => report.y),
      "the next revision was uncovered before it took the reader's position",
    ).toContain(1200);
  });
});
