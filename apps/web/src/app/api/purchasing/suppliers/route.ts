import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("purchasing", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const suppliers = db.getSuppliers(auth.session.organizationId);
  return NextResponse.json({ suppliers });
}

const createSupplierSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
  contactName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().default(""),
  leadTimeDays: z.number().int().positive().default(14),
  moq: z.number().int().positive().default(50),
  paymentTerms: z.string().default("Net 30"),
  currency: z.string().default("USD"),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("purchasing", "create");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = createSupplierSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid supplier payload", details: parsed.error.format() },
        { status: 400 }
      );
    }
    const supplier = db.createSupplier(auth.session.organizationId, parsed.data);
    await db.flushAsync();
    return NextResponse.json({ success: true, supplier }, { status: 201 });
  } catch (error) {
    console.error("Create supplier error:", error);
    return NextResponse.json({ error: "Failed to create supplier" }, { status: 500 });
  }
}
