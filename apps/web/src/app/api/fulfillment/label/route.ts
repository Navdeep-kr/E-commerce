import { NextResponse } from "next/server";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";
import { renderCode39Svg } from "@/lib/barcode";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(request: Request) {
  const auth = await requireApiSession("fulfillment", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const orgId = auth.session.organizationId;
  const { searchParams } = new URL(request.url);
  const orderParam = searchParams.get("order") || "";
  const trackingParam = searchParams.get("tracking") || "";
  const carrierParam = searchParams.get("carrier") || "USPS";
  const serviceParam = searchParams.get("service") || "PRIORITY MAIL";
  const weightParam = searchParams.get("weight") || "2.4 lbs";

  await db.hydrateFromPostgresAsync();
  const org = db.getOrganizationById(orgId);
  const order = orderParam
    ? db.getOrders(orgId, 200).find((o) => o.order_number === orderParam || o.id === orderParam)
    : undefined;

  const addr = (order?.shipping_address || {}) as Record<string, string | undefined>;
  const recipientName = escapeHtml(addr.name || searchParams.get("toName") || "Customer");
  const street1 = escapeHtml(addr.address1 || searchParams.get("street") || "Shipping Address");
  const cityStateZip = escapeHtml(
    [addr.city || searchParams.get("city"), addr.province || searchParams.get("state")]
      .filter(Boolean)
      .join(", ") +
      (addr.postalCode || searchParams.get("zip")
        ? ` ${addr.postalCode || searchParams.get("zip")}`
        : "") || "Destination City, State"
  );
  const country = escapeHtml(addr.country || searchParams.get("country") || "US");

  const orderNumber = escapeHtml(order?.order_number || orderParam || "ORD-PACK");
  const tracking = escapeHtml(trackingParam || `TRK-${orderNumber}`);
  const carrier = escapeHtml(carrierParam);
  const service = escapeHtml(serviceParam);
  const senderName = escapeHtml(org?.name || auth.session.organizationName || "Storefront Ops DC");
  const barcodeSvg = renderCode39Svg(trackingParam || orderNumber, 64);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>4x6 Shipping Label - ${orderNumber}</title>
  <style>
    @page { size: 4in 6in; margin: 0.15in; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: "Courier New", Consolas, monospace;
      background: #f4f4f5;
      color: #000000;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .toolbar {
      display: flex;
      gap: 8px;
    }
    .btn {
      background: #000000;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      padding: 8px 14px;
      font-family: sans-serif;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .label {
      width: 4in;
      min-height: 5.7in;
      background: #ffffff;
      border: 2px solid #000000;
      padding: 14px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 3px solid #000000;
      padding-bottom: 8px;
    }
    .carrier {
      font-size: 24px;
      font-weight: 900;
      line-height: 1;
    }
    .service {
      font-size: 10px;
      font-weight: 700;
      margin-top: 3px;
    }
    .badge {
      border: 2px solid #000000;
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 900;
    }
    .section {
      padding: 10px 0;
      border-bottom: 1px solid #d4d4d8;
      font-size: 12px;
      line-height: 1.4;
    }
    .section-title {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      color: #52525b;
      margin-bottom: 2px;
    }
    .ship-to {
      font-size: 14px;
      font-weight: 700;
    }
    .barcode-box {
      padding-top: 12px;
      text-align: center;
    }
    .tracking-num {
      margin-top: 6px;
      font-size: 12px;
      font-weight: 900;
      letter-spacing: 1px;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none; }
      .label { border: 2px solid #000000; width: 100%; min-height: 5.7in; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print 4x6 Thermal Label</button>
  </div>
  <div class="label">
    <div>
      <div class="header">
        <div>
          <div class="carrier">${carrier}</div>
          <div class="service">${service}</div>
        </div>
        <div class="badge">4x6 PARCEL</div>
      </div>

      <div class="section">
        <div class="section-title">From:</div>
        <div><strong>${senderName}</strong></div>
        <div>Fulfillment Dispatch Center</div>
      </div>

      <div class="section ship-to">
        <div class="section-title">Ship To:</div>
        <div>${recipientName}</div>
        <div>${street1}</div>
        <div>${cityStateZip}</div>
        <div>${country}</div>
      </div>

      <div class="section" style="display:flex; justify-content:space-between;">
        <div><strong>ORDER:</strong> ${orderNumber}</div>
        <div><strong>WT:</strong> ${escapeHtml(weightParam)}</div>
      </div>
    </div>

    <div class="barcode-box">
      ${barcodeSvg}
      <div class="tracking-num">${tracking}</div>
    </div>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
