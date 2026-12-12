import { NextResponse } from "next/server";
import { z } from "zod";
import { PurchasingService, type PoLineItem } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("purchasing", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const purchaseOrders = db.getPurchaseOrders(auth.session.organizationId);
  return NextResponse.json({ purchaseOrders });
}

const createPoSchema = z.object({
  action: z.literal("create").optional().default("create"),
  supplierName: z.string().min(1),
  supplierCode: z.string().min(1),
  supplierEmail: z.string().email().optional(),
  expectedDeliveryDate: z.string().optional(),
  lines: z
    .array(
      z.object({
        id: z.string().optional(),
        sku: z.string(),
        title: z.string(),
        quantityOrdered: z.number().int().positive(),
        quantityReceived: z.number().int().nonnegative().default(0),
        unitCostMinor: z.number().int().nonnegative(),
        weightOz: z.number().optional(),
      })
    )
    .min(1),
  freightCostMinor: z.number().int().nonnegative().default(0),
  customsDutiesMinor: z.number().int().nonnegative().default(0),
});

const receivePoSchema = z.object({
  action: z.literal("receive"),
  poId: z.string().min(1),
  lines: z
    .array(
      z.object({
        sku: z.string().min(1),
        receivedQty: z.number().int().nonnegative(),
        targetBin: z.string().optional(),
        condition: z.enum(["passed", "damaged", "quarantine"]).default("passed"),
      })
    )
    .min(1),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("purchasing", "create");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();

    if (body.action === "receive") {
      const parsedReceive = receivePoSchema.safeParse(body);
      if (!parsedReceive.success) {
        return NextResponse.json(
          { error: "Invalid PO receiving payload", details: parsedReceive.error.format() },
          { status: 400 }
        );
      }

      const po = db.receivePurchaseOrder(orgId, parsedReceive.data.poId, parsedReceive.data.lines);
      if (!po) {
        return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
      }
      await db.flushAsync();
      return NextResponse.json({
        success: true,
        purchaseOrder: po,
        message: `Received ${parsedReceive.data.lines.reduce((s, l) => s + l.receivedQty, 0)} units against ${po.poNumber}.`,
      });
    }

    const parsed = createPoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid PO payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const {
      supplierName,
      supplierCode,
      supplierEmail,
      expectedDeliveryDate,
      lines,
      freightCostMinor,
      customsDutiesMinor,
    } = parsed.data;

    const totalLandedCostMinor = freightCostMinor + customsDutiesMinor;
    const normalizedLines: PoLineItem[] = lines.map((l, idx) => ({
      id: l.id || `line-${idx}`,
      sku: l.sku,
      title: l.title,
      quantityOrdered: l.quantityOrdered,
      quantityReceived: l.quantityReceived,
      unitCostMinor: Math.max(1, l.unitCostMinor),
      weightOz: l.weightOz,
    }));

    const landedCostAllocation = PurchasingService.allocateLandedCost(
      normalizedLines,
      totalLandedCostMinor,
      "value"
    );

    const po = db.createPurchaseOrder(orgId, {
      supplierName,
      supplierCode,
      supplierEmail,
      expectedDeliveryDate,
      freightCostMinor,
      customsDutiesMinor,
      lines: lines.map((l) => ({
        sku: l.sku,
        title: l.title,
        quantityOrdered: l.quantityOrdered,
        unitCostMinor: l.unitCostMinor,
      })),
    });
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        purchaseOrder: po,
        landedCostAllocation,
        message: `Purchase Order ${po.poNumber} generated and sent to ${supplierName}.`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Purchasing POST error:", error);
    return NextResponse.json({ error: "Failed to process Purchase Order" }, { status: 500 });
  }
}
