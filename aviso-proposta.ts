// =====================================================================
// FUNÇÃO aviso-proposta
// A página da proposta chama esta função:
//  - tipo "abertura": na PRIMEIRA abertura de cada link, e-mail "A marca X abriu a proposta".
//  - tipo "fechar": quando a marca clica em "Quero fechar", e-mail com o que ela escolheu.
// Usa o mesmo segredo RESEND_API_KEY das outras funções. Nenhuma chave fica em arquivo.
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
const reais = (v: number) => "R$ " + Math.round(Number(v) || 0).toLocaleString("pt-BR");

function chaveServidor(): string {
  const velha = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (velha) return velha;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return k.default || Object.values(k)[0] || ""; } catch { return ""; }
}

async function manda(assunto: string, titulo: string, linhas: string[]) {
  const chave = Deno.env.get("RESEND_API_KEY");
  if (!chave) return false;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#ffffff">
  <div style="max-width:560px;margin:0 auto;padding:28px 22px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#2b2420">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#a9825f">Propostas</p>
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:normal">${esc(titulo)}</h1>
    ${linhas.map((l) => `<p style="margin:0 0 6px">${l}</p>`).join("")}
    <p style="margin:22px 0 0"><a href="${SITE}/admin/#propostas" style="display:inline-block;background:#3b322b;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px">Ver no painel</a></p>
  </div></body></html>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("EMAIL_FROM") || "Painel da Cris <onboarding@resend.dev>", to: [AVISAR], subject: assunto, html }),
  });
  return r.ok;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responde({ erro: "Use POST." }, 405);
  let p: { tipo?: string; proposta?: string; marca?: string; itens?: { nome?: string; preco?: number }[]; total?: number; mensal?: boolean };
  try { p = await req.json(); } catch { return responde({ erro: "Pedido inválido." }, 400); }
  const id = String(p.proposta || "").replace(/[^a-z0-9-]/gi, "").slice(0, 120);
  if (!id) return responde({ erro: "Falta a proposta." }, 400);
  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  // dados da proposta (a versão geral não tem arquivo)
  let marcaArquivo = "";
  if (id !== "geral") {
    try {
      const r = await fetch(`${SITE}/proposta/p/${id}.json`, { headers: { "Cache-Control": "no-cache" } });
      if (!r.ok) return responde({ ok: false, motivo: "proposta não existe" }, 404);
      marcaArquivo = String((await r.json()).marca || "");
    } catch { return responde({ ok: false, motivo: "não consegui ler a proposta" }, 502); }
  }

  if (p.tipo === "abertura") {
    if (id === "geral") return responde({ ok: true, avisado: false });
    const banco = createClient(Deno.env.get("SUPABASE_URL")!, chaveServidor(), { auth: { persistSession: false } });
    const { data: novo, error } = await banco.from("proposta_avisos").upsert({ proposta: id }, { onConflict: "proposta", ignoreDuplicates: true }).select("proposta");
    if (error) return responde({ ok: false, motivo: "banco" }, 500);
    if (!novo || !novo.length) return responde({ ok: true, avisado: false });
    const marca = marcaArquivo || "Uma marca";
    const ok = await manda(`A marca ${marca} abriu a proposta`, `${marca} abriu a proposta`, [`Primeira abertura: ${esc(quando)}`]);
    return responde({ ok: true, avisado: ok });
  }

  if (p.tipo === "fechar") {
    // só avisa se a escolha entrou mesmo no banco há pouco (evita e-mail falso)
    const banco = createClient(Deno.env.get("SUPABASE_URL")!, chaveServidor(), { auth: { persistSession: false } });
    const desde = new Date(Date.now() - 3 * 60 * 1000).toISOString();
    const { count } = await banco.from("proposta_respostas").select("id", { count: "exact", head: true }).eq("proposta", id).gte("criado_em", desde);
    if (!count) return responde({ ok: true, avisado: false, motivo: "sem escolha recente" });
    const marca = String(marcaArquivo || p.marca || "Uma marca").slice(0, 120);
    const itens = (Array.isArray(p.itens) ? p.itens : []).slice(0, 20).map((i) => `${esc(String(i.nome || ""))} · ${reais(Number(i.preco))}`);
    const total = `${reais(Number(p.total))}${p.mensal ? " por mês" : ""}`;
    const ok = await manda(`${marca} quer fechar a proposta`, `${marca} quer fechar`, [
      ...itens.map((t) => "• " + t), `<b>Total estimado: ${esc(total)}</b>`, `Clicou em "Quero fechar" em ${esc(quando)}. O WhatsApp abriu com a mensagem pronta para ela te enviar.`,
    ]);
    return responde({ ok: true, avisado: ok });
  }
  return responde({ erro: "Tipo desconhecido." }, 400);
});
