import { bagHandlers } from "@/lib/bags/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = bagHandlers.people;
export const POST = bagHandlers.changePeople;
