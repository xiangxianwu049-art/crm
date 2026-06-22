import { verifySupabaseConnection } from "@/lib/supabase/client";

export async function GET() {
  try {
    await verifySupabaseConnection();
    return Response.json({ connected: true });
  } catch (error) {
    return Response.json({ connected: false, message: error instanceof Error ? error.message : "Supabase connection failed" }, { status: 503 });
  }
}
