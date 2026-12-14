// Shared runtime contract between the server factory (server.ts) and the
// enrolled-machine host entry (host.ts). Both import this file, so a change to
// a wire shape cannot drift between the two halves of the plugin.
import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

const createOutputSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      method: z.enum(["twig", "worktree"]),
      message: z.string().nullable(),
    })
    .strict(),
  z.object({ ok: z.literal(false), message: z.string() }).strict(),
]);

export const hostContract = defineRpcContract({
  /** Create a worktree through `git twig`, falling back to `git worktree`. */
  create: {
    input: z
      .object({
        repoPath: z.string().min(1),
        targetPath: z.string().min(1),
        branch: z.string().min(1),
        base: z.string().min(1),
        preferTwig: z.boolean(),
      })
      .strict(),
    output: createOutputSchema,
  },
  /** Remove a worktree created by this plugin, with a plain rm as the last resort. */
  remove: {
    input: z
      .object({
        repoPath: z.string().min(1).nullable(),
        targetPath: z.string().min(1),
      })
      .strict(),
    output: z.object({ removed: z.boolean(), message: z.string().nullable() }).strict(),
  },
});
