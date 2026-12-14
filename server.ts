// Twig worktree environment provider.
//
// Same shape as bb's built-in `git-worktree` provider, but the worktree is
// created with the `git twig` subcommand when it is installed. On a ReFS
// volume (Windows Dev Drive) `git twig` block-clones tracked files, so a
// worktree costs ~0 bytes instead of a full copy; everywhere else it delegates
// to stock `git worktree add` and this provider falls back the same way.
import { basename, dirname, join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { hostContract } from "./contract.js";

const PROVIDER_ID = "twig";

/** Where worktrees go when the project has not chosen a root. */
const DEFAULT_ROOT_FOLDER = ".bb-twig";

const inputsSchema = z.object({
  /** Absolute folder that holds the worktrees. Defaults to `<checkout>/../.bb-twig`. */
  root: z.string().trim().min(1).optional(),
  /** Commit-ish the new branch starts at. Defaults to the checkout's `HEAD`. */
  base: z.string().trim().min(1).optional(),
  /** Try `git twig` first, then stock git. Turn off to force a full copy. */
  preferTwig: z.boolean().default(true),
});

interface WorktreeResource {
  repoPath: string;
  targetPath: string;
  branch: string;
  method: "twig" | "worktree";
}

function readResource(value: unknown): WorktreeResource | null {
  if (value === null || typeof value !== "object") return null;
  const candidate = value as Partial<WorktreeResource>;
  if (
    typeof candidate.repoPath !== "string" ||
    typeof candidate.targetPath !== "string" ||
    typeof candidate.branch !== "string" ||
    (candidate.method !== "twig" && candidate.method !== "worktree")
  ) {
    return null;
  }
  return {
    repoPath: candidate.repoPath,
    targetPath: candidate.targetPath,
    branch: candidate.branch,
    method: candidate.method,
  };
}

export default async function plugin(bb: BbPluginApi) {
  const host = bb.hosts.experimental_client({ contract: hostContract });

  bb.experimental_environments.register({
    apiVersion: 2,
    id: PROVIDER_ID,
    displayName: "Twig worktree",
    description:
      "A Git worktree created with `git twig` (copy-on-write on ReFS), falling back to a full copy.",
    icon: "FolderGit",
    requires: { projectCheckout: true, gitCheckout: true },
    inputs: inputsSchema,
    policy: { pathKeys: "per-environment" },

    async create(context) {
      const checkout = context.projectCheckout;
      if (checkout === null) {
        return { status: "failed", message: "The Twig provider needs a project checkout." };
      }

      const { root, base, preferTwig } = context.inputs;
      const repoPath = checkout.path;
      const targetPath = join(
        root ?? join(dirname(repoPath), DEFAULT_ROOT_FOLDER),
        `${basename(repoPath)}-${context.pathKey}`,
      );
      const branch = await context.branchName();
      const baseRef = base ?? "HEAD";

      context.report.step(`Creating worktree ${targetPath}`);
      const result = await host.call(
        "create",
        { repoPath, targetPath, branch, base: baseRef, preferTwig },
        { hostId: context.host.id, signal: context.signal },
      );

      if (!result.ok) {
        return { status: "failed", message: `git could not create the worktree: ${result.message}` };
      }
      if (result.message !== null) {
        context.report.log(`git twig fell back: ${result.message}`);
      }
      if (result.method === "worktree" && preferTwig) {
        context.report.log(
          "Created with git worktree add, so the checkout was copied in full (no copy-on-write).",
        );
      }
      bb.log.info(`created ${targetPath} with ${result.method} on ${context.host.id}`);

      // Claim the folder as this environment's workspace, then let core run the
      // project's setup script there.
      await context.setup(targetPath);

      return {
        status: "created",
        path: targetPath,
        ownsPath: true,
        mergeBaseBranch: baseRef,
        resource: {
          repoPath,
          targetPath,
          branch,
          method: result.method,
        } satisfies WorktreeResource,
      };
    },

    async remove(context) {
      const resource = readResource(context.resource);
      const targetPath = context.path ?? resource?.targetPath ?? null;
      if (targetPath === null) return { status: "removed" };

      const repoPath = resource?.repoPath ?? null;
      const hostId = context.hostId ?? context.environment?.hostId ?? null;
      if (hostId === null) {
        return { status: "failed", message: "Cannot resolve the machine that holds this worktree." };
      }
      const result = await host.call(
        "remove",
        { repoPath, targetPath },
        { hostId, signal: context.signal },
      );
      if (!result.removed) {
        return { status: "failed", message: result.message ?? "The worktree could not be removed." };
      }
      return { status: "removed" };
    },
  });

  bb.log.info("twig environment provider registered");
}
