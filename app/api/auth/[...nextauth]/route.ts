import { handlers } from "@/auth";
import { blockSignin } from "@/lib/server/authRoute";

export const runtime = "nodejs";
export const GET = blockSignin(handlers.GET);
export const POST = blockSignin(handlers.POST);
