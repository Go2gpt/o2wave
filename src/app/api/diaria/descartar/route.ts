import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Descarta una pieza (el usuario decide no usarla). Rueda al siguiente día.
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { id } = await request.json() as { id?: string };
  if (!id) return NextResponse.json({ error: "Falta la pieza." }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("piezas_diarias")
    .update({ estado: "descartada", updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
