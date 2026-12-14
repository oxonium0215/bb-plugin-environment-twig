// Host entry: runs on the enrolled machine, next to the checkout, so the git
// commands see the same filesystem (and the same ReFS volume) as the repo.
//
// `git twig` is a third-party git subcommand (https://github.com/oxonium0215/...)
// that creates a worktree by block-cloning tracked files, which costs ~0 bytes
// on ReFS. Where it cannot (NTFS, missing binary, unsupported options) it
// delegates to stock git, and this plugin mirrors that behaviour with an
// explicit `git worktree add` fallback.
import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import { promisify } from "node:util";
import {
  experimental_defineHostEntry,
  experimental_killProcessesWithCwdUnder,
} from "@get-bb/plugin-sdk/host";
import { hostContract } from "./contract.js";

const exec = promisify(execFile);

interface GitResult {
  code: number;
  stderr: string;
}

/** Run git without a shell, returning a result instead of throwing. */
async function git(args: readonly string[]): Promise<GitResult> {
  try {
    await exec("git", [...args], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    return { code: 0, stderr: "" };
  } catch (error) {
    const failure = error as { code?: unknown; stderr?: unknown; message?: unknown };
    const code = typeof failure.code === "number" ? failure.code : 1;
    const stderr =
      typeof failure.stderr === "string" && failure.stderr.trim().length > 0
        ? failure.stderr
        : typeof failure.message === "string"
          ? failure.message
          : String(error);
    return { code, stderr: stderr.trim() };
  }
}

function firstLine(text: string): string {
  const line = text.split(/\r?\n/u).find((value) => value.trim().length > 0);
  return (line ?? text).trim().slice(0, 400);
}

/** `-b` cannot run twice; git's "already exists" answer means "reset instead". */
function resetBranchVariant(args: readonly string[]): string[] | null {
  const index = args.indexOf("-b");
  if (index === -1) return null;
  const next = [...args];
  next[index] = "-B";
  return next;
}

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    create: async ({ repoPath, targetPath, branch, base, preferTwig }) => {
      const failures: string[] = [];
      const attempts: { method: "twig" | "worktree"; args: string[] }[] = [];

      if (preferTwig) {
        attempts.push({
          method: "twig",
          args: ["-C", repoPath, "twig", "new", "-b", branch, targetPath, base],
        });
      }
      attempts.push({
        method: "worktree",
        args: ["-C", repoPath, "worktree", "add", "-b", branch, targetPath, base],
      });

      for (const attempt of attempts) {
        const result = await git(attempt.args);
        if (result.code === 0) {
          return {
            ok: true as const,
            method: attempt.method,
            message: failures.length > 0 ? failures.join(" / ") : null,
          };
        }
        failures.push(`${attempt.method}: ${firstLine(result.stderr)}`);

        const retryArgs = /already exists/iu.test(result.stderr)
          ? resetBranchVariant(attempt.args)
          : null;
        if (retryArgs === null) continue;

        const retry = await git(retryArgs);
        if (retry.code === 0) {
          return { ok: true as const, method: attempt.method, message: failures.join(" / ") };
        }
        failures.push(`${attempt.method} (-B): ${firstLine(retry.stderr)}`);
      }

      return { ok: false as const, message: failures.join(" / ") };
    },

    remove: async ({ repoPath, targetPath }) => {
      // A running dev server or editor inside the worktree would keep the
      // directory locked on Windows, so clear those processes first.
      try {
        await experimental_killProcessesWithCwdUnder({ directories: [targetPath] });
      } catch {
        // Best effort: the git calls below still fail loudly when the path is busy.
      }

      const failures: string[] = [];
      if (repoPath !== null) {
        const attempts: string[][] = [
          ["-C", repoPath, "twig", "remove", targetPath],
          ["-C", repoPath, "worktree", "remove", "--force", targetPath],
        ];
        for (const args of attempts) {
          const result = await git(args);
          if (result.code === 0) return { removed: true, message: null };
          failures.push(firstLine(result.stderr));
        }
      }

      await rm(targetPath, { recursive: true, force: true });
      if (repoPath !== null) await git(["-C", repoPath, "worktree", "prune"]);
      return { removed: true, message: failures.length > 0 ? failures.join(" / ") : null };
    },
  },
});
