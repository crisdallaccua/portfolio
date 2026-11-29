// =====================================================================
// FUNÇÃO aviso-roteiro
// A página do roteiro chama esta função quando a marca abre o link.
// Na PRIMEIRA abertura de cada link, manda um e-mail para a Cris:
// "A marca X abriu o roteiro". Nas outras, não faz nada.
//
// Usa o mesmo segredo RESEND_API_KEY da função enviar-emails.
// A chave do servidor (service role) o próprio Supabase fornece; não fica em arquivo.
// =====================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const AVISAR = "contatocrisdallaccua@gmail.com";
const SITE = "https://crisdallaccua.com";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responde = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function chaveServidor(): string {
  const velha = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (velha) return velha;
  try {
    const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return k.default || Object.values(k)[0] || "";
  } catch { return ""; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responde({ erro: "Use POST." }, 405);

  let pedido: { roteiro?: string };
  try { pedido = await req.json(); } catch { return responde({ erro: "Pedido inválido." }, 400); }
  const id = String(pedido.roteiro || "").replace(/[^a-z0-9-]/gi, "").slice(0, 120);
  if (!id) return responde({ erro: "Falta o roteiro." }, 400);

  // Só vale para um roteiro que existe de verdade no site.
  let rot: { marca?: string; campanha?: string; titulo?: string } = {};
  try {
    const r = await fetch(`${SITE}/roteiro/r/${id}.json`, { headers: { "Cache-Control": "no-cache" } });
    if (!r.ok) return responde({ ok: false, motivo: "roteiro não existe" }, 404);
    rot = await r.json();
  } catch { return responde({ ok: false, motivo: "não consegui ler o roteiro" }, 502); }

  const banco = createClient(Deno.env.get("SUPABASE_URL")!, chaveServidor(), { auth: { persistSession: false } });

  // Uma vez só por link: se já avisou, para aqui.
  const { data: novo, error } = await banco.from("roteiro_avisos").upsert({ roteiro: id }, { onConflict: "roteiro", ignoreDuplicates: true }).select("roteiro");
  if (error) return responde({ ok: false, motivo: "banco" }, 500);
  if (!novo || !novo.length) return responde({ ok: true, avisado: false });

  const chaveResend = Deno.env.get("RESEND_API_KEY");
  if (!chaveResend) return responde({ ok: true, avisado: false, motivo: "sem chave do Resend" });
  const remetente = Deno.env.get("EMAIL_FROM") || "Painel da Cris <onboarding@resend.dev>";
  const marca = String(rot.marca || "Uma marca");
  const sobre = [rot.campanha, rot.titulo].filter(Boolean).join(" · ");
  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  const html = `<!DOCTYPE html><html><body style="margin:0;background:#ffffff">
  <div style="max-width:560px;margin:0 auto;padding:28px 22px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#2b2420">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#a9825f">Roteiros</p>
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:normal">${esc(marca)} abriu o roteiro</h1>
    <p style="margin:0 0 4px">${esc(sobre)}</p>
    <p style="margin:0 0 22px;color:#7a6e64">Primeira abertura: ${esc(quando)}</p>
    <p style="margin:0"><a href="${SITE}/admin/#roteiros" style="display:inline-block;background:#3b322b;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px">Ver no painel</a></p>
  </div></body></html>`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${chaveResend}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: remetente, to: [AVISAR], subject: `A marca ${marca} abriu o roteiro`, html }),
  });
  return responde({ ok: true, avisado: r.ok });
});
