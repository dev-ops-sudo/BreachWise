import { NextRequest, NextResponse } from "next/server";
import { consumeScanAllowance } from "@/lib/scanner/rate-limit";
import { scanWebsite } from "@/lib/scanner/scan";
import { ScanTargetError } from "@/lib/scanner/target-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function clientKey(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local-client"
  );
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4_096) {
    return NextResponse.json({ error: "The scan request is too large." }, { status: 413 });
  }

  const allowance = consumeScanAllowance(clientKey(request));
  if (!allowance.allowed) {
    return NextResponse.json(
      { error: "Too many scans were requested. Please wait before starting another scan." },
      {
        status: 429,
        headers: { "Retry-After": String(allowance.retryAfter) },
      }
    );
  }

  try {
    const body = (await request.json()) as { url?: unknown; authorized?: unknown };

    if (typeof body.url !== "string") {
      return NextResponse.json({ error: "A website URL is required." }, { status: 400 });
    }

    if (body.authorized !== true) {
      return NextResponse.json(
        { error: "Confirm that you own the website or have permission to assess it." },
        { status: 400 }
      );
    }

    const report = await scanWebsite(body.url);
    return NextResponse.json(report, {
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof ScanTargetError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("BreachWise scan failed:", error);
    return NextResponse.json(
      { error: "The scan could not be completed. Check the target and try again." },
      { status: 500 }
    );
  }
}
