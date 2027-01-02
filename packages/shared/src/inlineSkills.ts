import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { ServerProviderSkill } from "@t3tools/contracts/server";
import { SKILL_MENTION_PATTERN } from "./composerInlineTokens.ts";

export type InlineSkill = Pick<ServerProviderSkill, "name" | "displayName">;

export function formatProviderSkillDisplayName(
  skill: Pick<ServerProviderSkill, "name"> & { readonly displayName?: string | null | undefined },
): string {
  return skill.displayName?.trim() || skill.name;
}

/** For rendered text, whose code elements the caller skips. A backtick left in it is literal. */
export function* matchInlineSkills<Skill extends InlineSkill>(
  text: string,
  skills: readonly Skill[],
) {
  const byName = new Map<string, Skill | undefined>();
  for (const match of text.matchAll(SKILL_MENTION_PATTERN)) {
    const name = match[2] ?? "";
    if (!byName.has(name)) {
      byName.set(
        name,
        skills.find((candidate) => candidate.name === name),
      );
    }
    const skill = byName.get(name);
    if (!skill) continue;
    const start = match.index + (match[1]?.length ?? 0);
    yield { start, end: match.index + match[0].length, skill, rawText: `$${name}` };
  }
}

// Only inspect inputs to read operations. Tool output and prompts often list unrelated skills.
export function skillReads(item: OrchestrationV2TurnItem | undefined): string[] {
  if (!item || item.status !== "completed") return [];
  let command = "";
  if (item.type === "command_execution") {
    if (item.exitCode || item.outputIndicatesFailure) return [];
    command = item.input;
  } else if (item.type === "dynamic_tool") {
    const args = item.input;
    if (!args || typeof args !== "object") return [];
    const tool = item.toolName?.toLowerCase();
    if (tool === "skill" || tool === "use_skill") {
      const name = "skill" in args ? args.skill : "name" in args ? args.name : null;
      return typeof name === "string" && name ? [name] : [];
    }
    if (tool === "read" || tool === "read_file" || tool === "readfile") {
      const file =
        "file_path" in args
          ? args.file_path
          : "filePath" in args
            ? args.filePath
            : "path" in args
              ? args.path
              : null;
      return typeof file === "string" && /[\\/]SKILL\.md$/i.test(file) ? [file] : [];
    }
    if (tool !== "bash" && tool !== "shell" && tool !== "exec_command" && tool !== "powershell")
      return [];
    const input = "command" in args ? args.command : "cmd" in args ? args.cmd : null;
    if (typeof input !== "string") return [];
    command = input;
  }
  if (!/skill\.md/i.test(command)) return [];
  const files: string[] = [];
  for (const part of command.split(/[;&|\n]/)) {
    const reader = /(?:^|[\s"'])(?:get-content|gc|cat|type|head|tail|sed|bat|more)\s+/i.exec(part);
    if (!reader) continue;
    const args = part.slice(reader.index + reader[0].length);
    for (const match of args.matchAll(
      /"([^"]+[\\/]SKILL\.md)"|'([^']+[\\/]SKILL\.md)'|([^\s,'"<>]+[\\/]SKILL\.md)(?=$|[\s,')"])/gi,
    )) {
      const file = match[1] ?? match[2] ?? match[3];
      if (file) files.push(file);
    }
  }
  return files;
}

const HOME_PREFIX = /^(?:~|\$(?:\{?HOME\}?|env:(?:USERPROFILE|HOME))|%USERPROFILE%)\//i;
const WINDOWS_ABSOLUTE_PATH = /^[a-z]:\//i;

function normalizeSkillPath(path: string): string {
  const normalized = path.replaceAll("\\", "/");
  return WINDOWS_ABSOLUTE_PATH.test(normalized) ? normalized.toLowerCase() : normalized;
}

export function resolveSkillReads(
  reads: readonly string[] | undefined,
  skills: readonly { name: string; path?: string | undefined }[] = [],
) {
  const found = new Map<string, { name: string; path: string; priority: number }>();
  for (const read of reads ?? []) {
    const normalized = read.replaceAll("\\", "/");
    const name = normalized.split("/").at(-2) ?? read;
    const absolute = /^(?:[a-z]:)?\//i.test(normalized);
    const hasHomePrefix = HOME_PREFIX.test(normalized);
    const suffix = hasHomePrefix ? normalized.replace(HOME_PREFIX, "/") : normalized;
    const suffixWithSlash = suffix.startsWith("/") ? suffix : `/${suffix}`;
    const normalizedKey = normalizeSkillPath(normalized);
    const suffixLower = suffixWithSlash.toLowerCase();

    const known =
      skills.find((skill) => {
        if (!skill.path) return false;
        const skillPath = skill.path.replaceAll("\\", "/");
        if (normalizeSkillPath(skillPath) === normalizedKey) return true;
        if (absolute) return false;
        if (skill.name === read) return true;
        const isWindows = WINDOWS_ABSOLUTE_PATH.test(skillPath);
        const comparableSkillPath = isWindows ? skillPath.toLowerCase() : skillPath;
        const comparableSuffix = isWindows ? suffixLower : suffixWithSlash;
        return comparableSkillPath.endsWith(comparableSuffix);
      }) ??
      (hasHomePrefix || !normalized.includes("/")
        ? skills.find((skill) => skill.path && skill.name === name)
        : undefined);

    const path = known?.path ?? (normalized.includes("/") && !hasHomePrefix ? read : undefined);
    if (!path) continue;

    const resolvedName = known?.name ?? name;
    const key = resolvedName.toLowerCase();
    const priority = known?.path ? 3 : absolute ? 2 : 1;
    const existing = found.get(key);
    if (!existing) {
      found.set(key, { name: resolvedName, path, priority });
    } else if (priority > existing.priority) {
      existing.name = resolvedName;
      existing.path = path;
      existing.priority = priority;
    }
  }
  return [...found.values()].map(({ name, path }) => ({ name, path }));
}
