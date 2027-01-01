# Working with threads

## Start a thread

Choose **New thread** and a project. On web or desktop, Shift-click to use the current project. Mobile reuses the last project unless you turn off **Settings → General → Use last project**.

Threads in one checkout share files and a branch. Choose **New worktree** for isolation, or **New thread in this worktree** in the branch toolbar to share one. On web and desktop, Shift-click several models in a new Git thread to give each the same prompt in its own worktree.

Press `Cmd/Ctrl+Enter` to send and open another draft or, from an idle thread, advance to the next thread. Add Shift if that's already your send shortcut.

### Start without a project

Pick **No project** (`mod+alt+n` on web or desktop). **Turn into project** keeps the scratch folder in place. Use [Git actions](./source-control.md#show-git-actions) → **Initialize Git** for version control. Deleting the thread leaves its folder under `~/.t3/scratch`. Scratch threads aren't available inside a Git-managed T3 data directory.

## Move or repair a thread

Choose **Move to project…** on an idle thread. The conversation and link follow you. Files stay behind. [Moving between machines](./remote-access.md#continue-a-thread-on-another-machine) can transfer files too.

For a missing workspace, restore it and choose **Check again**, **Choose folder** for a worktree, or **Continue without project** for an empty folder. **Change project folder** affects every thread using that project folder.

## Find and organize work

- Search by title, branch, PR, project or message with `Cmd/Ctrl+K` or mobile thread search. Quote an exact phrase. Missing results? On web or desktop check **Projects → All environments** beside Search.
- **Copy reference** prefers the PR. Use **Copy link** (**Copy thread** on mobile) for the conversation or **Copy other → Thread ID** for scripts.
- On web and desktop, drag the sidebar's right edge past its minimum width to hide it. Hover the left window edge and click or drag the handle to restore it. Drop files onto a thread row to open it and attach them to its composer.
- Pin a thread from its menu. **Pinned** and **Threads** show the most recent updates first. In **Clearer list**, select the Pinned header to collapse or expand it. Scroll within Pinned to reach older conversations while keeping Threads visible.
- Choose **Regenerate title** from a thread's menu or customize **Settings → Threads → Text generation → Thread title instructions** globally or per project.

### Working section (beta)

**Settings → General → Working section** is on by default per device. Unpinned threads running or waiting on subagents, watched PRs or monitors move below Active into **Working**. They return to the top of **Active** when they finish, fail or need input. Grouped threads stay with their group.

### Thread groups (beta)

Enable **Settings → Labs → Thread groups** on each machine. Web, desktop and mobile share the setting. A group can span projects and machines. Turning the setting off hides that machine's memberships and prevents its agents from managing groups. Turning it back on restores them.

- Choose **Add to group**, **Move to group** or **Remove from group** from a thread's menu. On mobile, long-press and open **More** on iOS or **More → Organize** on Android. Choose an existing group or create one. Reopen a settled member to find a fully settled group. Reusing a hidden group's name creates a separate group.
- On web and desktop, select several threads and right-click to group them. Drag a thread onto a heading or between group members to join, or drag it out to leave. Choose **New thread in group** from the group's **⋯** menu to start a separate draft that joins when sent. Pick a destination if the group spans projects or machines.
- A thread started by another thread joins its group, creating one if necessary. Forks also join. Linked machines must both enable groups. Subagents, side chats, delegated tasks and workflow steps do not automatically join or create groups. A removed thread stays out until grouped again. Agents can organize threads and choose group icons.
- Click or tap a heading to collapse or expand it. Snoozed and Settled groups start collapsed. The open thread stays visible. Each device remembers collapsed groups. Collapsed headings show the most urgent status, with running and waiting threads taking priority over unread results.
- Open the group menu to edit or ungroup. Pin, settle, reopen, snooze and wake apply to threads under that heading. **Unpin group** unpins all pinned members across projects, including snoozed members, without waking them. A group can have a heading in several sections. **Show more** reveals additional settled members.
- Groups stay together while their threads run or finish. New members join below existing members. Joining a group whose open threads on that machine are all snoozed can snooze the new member until the latest wake time. Threads waiting on you stay awake.

Mobile cannot start threads in a group, drag threads or group multiple selections. Older servers need an update to support groups. Rename and ungroup do not reach archived threads or unloaded settled threads.

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** per device to group active threads into collapsible project folders. Pinned threads stay above, Snoozed and Settled below. This disables the Working section and manual thread ordering.

On web and desktop, drag a thread onto the composer or drop it on another project's folder to open **Move to project…** with that destination selected. Set **Settings → General → Project order** to **Manual** and drag project headings to reorder folders. Pinned projects stay above unpinned projects.

## Settle, snooze, and archive

Use the thread menu. On web and desktop, `mod+z` undoes a change while the notice is visible.

- **Snooze** until a preset time, **Custom…** or **Indefinitely**. Work continues. Input requests, errors and messages can wake it early. Expand **Snoozed** in the sidebar and choose **Wake thread**. Edit presets in **Settings → Threads → Snooze options**.
- **Settle** keeps the thread searchable. Reopen from **Settled** or send a message. Idle terminals close and [settle actions](./t3-json.md) can run. Check [worktree cleanup](./project-settings.md#storage-cleanup) before leaving uncommitted work.
- **Archive** removes it from search and blocks messages, including scheduled tasks. Restore in **Settings → Archive**.

On web and desktop, drag from **Settle**, **Un-settle** or **Wake** across several rows. Press `Esc` to cancel.

![Dragging down from one thread's Settle button selects the threads below it; releasing settles all of them and the Settled count goes up](./images/drag-to-settle.webp)

## Link a pull request

Open PRs matching the branch link automatically. Right-click a PR link on web or desktop to link or unlink it. By default, seven idle days or a merged or closed PR can settle a thread. Other open linked PRs prevent PR-based settlement. Active work and pending input block automatic settlement.

Change the rules in **Settings → Threads** or choose the thread title → **Auto-settle behavior → Never**. See [PR watching](./source-control.md#linked-pull-requests-and-watching).

## Resume after a usage limit

Choose **Resume** in an empty composer after reset. If the provider gives a reset time, choose **Resume at reset** or **Snooze until reset**. Set defaults in **Settings → Threads**. Choose **Cancel auto-resume** to stop retries.

- **Delegated work** can wait up to five minutes for a known quota reset. For longer waits, the parent receives the limit and reset time. Settling or archiving the parent prevents automatic retries of its local subagents. A **Resume at reset** choice on the child still applies. Cancel a task you’ve replaced so it stays stopped.
- **Workflow steps** follow the workflow’s retry policy. You can still choose **Resume at reset** on a specific step.

## Side chats

On web or desktop send `/side <question>` or `/btw <question>`, or select reply text and choose **Ask in side chat**. The side chat shares the parent's folder, permissions and starting context. Find it under **Side chats** in thread details or above the mobile composer. Choose **Add to chat** to bring back results. Deleting or archiving the parent also affects its side chats.

![The right panel, highlighted, open beside a thread. Its + button opens a new tab: Browser, Terminal, Files, Diff, Pull request, Linked items, Device, or Side chat](./images/right-panel.webp)

Side chats and [subagents](./subagents.md) open beside the thread. Cmd/Ctrl-click to open in the main view. Change the default in **Settings → Chat**. For a separate desktop window enable **Settings → Labs → Thread pop-out windows** and choose **Pop out into window** from the thread menu.
