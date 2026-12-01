import { bagHandlers } from "@/lib/bags/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = bagHandlers.image;
export const POST = bagHandlers.saveImage;
