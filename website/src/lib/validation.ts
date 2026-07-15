import { z } from "zod";
import { MAX_MMR, MIN_MMR } from "@/lib/mmr-limits";
import { DEFAULT_RACE_COUNT, MOGI_FORMATS } from "@/lib/mogi-format";

export const playerFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(50),
  discordId: z.string().trim().max(50).optional().or(z.literal("")),
  countryCode: z.string().trim().max(2).optional().or(z.literal("")),
  mmr: z.coerce.number().int().min(MIN_MMR).max(MAX_MMR),
});

export const playerRenameFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(50),
});

export const mmrAdjustmentFormSchema = z.object({
  amount: z.coerce
    .number()
    .int("Adjustment must be a whole number.")
    .min(-100000, "Adjustment is too low.")
    .max(100000, "Adjustment is too high.")
    .refine((value) => value !== 0, "Adjustment cannot be 0."),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

export const mogiPlayerInputSchema = z.object({
  playerId: z.string().min(1),
  penalty: z.coerce.number().int().min(0).max(100000).default(0).optional(),
  raceScores: z
    .array(z.coerce.number().int().min(0).max(999))
    .min(1, "Each player needs at least one score column")
    .max(32, "Too many score columns"),
  substitution: z
    .object({
      playerId: z.string().min(1),
      subInRace: z.coerce.number().int().min(2).max(99),
      penalty: z.coerce.number().int().min(0).max(100000).default(0),
      raceScores: z
        .array(z.coerce.number().int().min(0).max(999))
        .min(1, "Each sub needs at least one score column")
        .max(32, "Too many score columns"),
    })
    .optional(),
});

export const mogiTeamInputSchema = z.object({
  tag: z.string().trim().max(20).optional(),
  players: z.array(mogiPlayerInputSchema).min(1),
});

export const createMogiInputSchema = z.object({
  seasonId: z.string().min(1),
  format: z.enum(MOGI_FORMATS as [string, ...string[]]),
  playedAt: z.iso.datetime({ offset: true }),
  raceCount: z.coerce.number().int().min(1).max(99).default(DEFAULT_RACE_COUNT),
  roomNumber: z.coerce.number().int().optional(),
  tier: z.string().trim().max(50).optional(),
  notes: z.string().trim().max(500).optional(),
  sourceText: z.string().max(50000).optional(),
  teams: z.array(mogiTeamInputSchema).min(2),
});

export type CreateMogiInput = z.infer<typeof createMogiInputSchema>;

export const updateMogiInputSchema = z.object({
  mogiId: z.string().min(1),
  playedAt: z.iso.datetime({ offset: true }),
  raceCount: z.coerce.number().int().min(1).max(99).default(DEFAULT_RACE_COUNT),
  roomNumber: z.coerce.number().int().optional(),
  tier: z.string().trim().max(50).optional(),
  notes: z.string().trim().max(500).optional(),
  sourceText: z.string().trim().min(1, "Paste the mogi result text.").max(50000),
  penalties: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        penalty: z.coerce.number().int().min(0).max(100000).default(0),
      })
    )
    .optional(),
});

export type UpdateMogiInput = z.infer<typeof updateMogiInputSchema>;
