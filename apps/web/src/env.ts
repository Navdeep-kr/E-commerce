import { z } from "zod";

const optionalUrl = z
  .string()
  .optional()
  .refine((val) => !val || /^https?:\/\/.+/.test(val), "Must be a valid http(s) URL");

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().default("https://example.supabase.co"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default("mock-anon-key"),
  AUTH_SECRET: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  ALLOW_INSECURE_DEV_SECRET: z.string().optional(),
  NEXT_PHASE: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  UPSTASH_REDIS_REST_URL: optionalUrl,
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  PLATFORM_ADMIN_EMAILS: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export interface EnvValidationResult {
  valid: boolean;
  env: ServerEnv;
  warnings: string[];
  errors: string[];
}

export function validateServerEnv(
  rawEnv: Record<string, string | undefined> = process.env
): EnvValidationResult {
  const parsed = serverEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    return {
      valid: false,
      env: {
        NODE_ENV: "development",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "mock-anon-key",
      },
      warnings: [],
      errors: parsed.error.issues.map((i) => `${i.path.join(".") || "env"}: ${i.message}`),
    };
  }

  const data = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];

  const signingSecret = data.AUTH_SECRET || data.SESSION_SECRET;
  const isBuildPhase = data.NEXT_PHASE === "phase-production-build";
  const allowInsecureFallback = data.ALLOW_INSECURE_DEV_SECRET === "true";

  if (data.NODE_ENV === "production" && !isBuildPhase && !allowInsecureFallback) {
    if (!signingSecret || signingSecret.length < 16) {
      errors.push("AUTH_SECRET or SESSION_SECRET (>= 16 characters) is required in production.");
    }
  } else if (!signingSecret || signingSecret.length < 16) {
    warnings.push("Using development fallback signing secret; set AUTH_SECRET before deploying.");
  }

  const hasRedisUrl = Boolean(data.UPSTASH_REDIS_REST_URL);
  const hasRedisToken = Boolean(data.UPSTASH_REDIS_REST_TOKEN);
  if (hasRedisUrl !== hasRedisToken) {
    errors.push(
      "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be configured together."
    );
  }

  if (data.NODE_ENV === "production" && !data.DATABASE_URL) {
    warnings.push("DATABASE_URL is not configured; using local JSON persistence fallback.");
  }

  return {
    valid: errors.length === 0,
    env: data,
    warnings,
    errors,
  };
}

const initialValidation = validateServerEnv(process.env);
if (!initialValidation.valid && process.env.NODE_ENV !== "production") {
  console.error("❌ Invalid environment configuration:", initialValidation.errors);
  throw new Error("Environment variable validation failed at boot");
}

export const env = initialValidation.env;
