// Yurimh Music Academy · Edge Function "send-push"
// La llama la base de datos (trigger notifications_push_trg) con { notification_id } cada vez que se crea
// una notificación para alguien que tiene un dispositivo suscrito. Envía el aviso a sus móviles/ordenadores.
//
// Seguridad:
//  · No lleva datos en la petición: solo el id. El texto se construye aquí, leyendo la base de datos.
//  · Cada notificación se "reclama" marcando pushed_at: aunque alguien llamara a esta URL, nunca se reenvía.
//  · Los mensajes privados NO incluyen su contenido en el aviso (solo "Nuevo mensaje de X").
//  · Secretos: VAPID_PRIVATE_KEY (Edge Function secret). SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const VAPID_PUBLIC_KEY = "BEGkt5LzuehpdU19-afE_fSxxdST6mtXx-eCa9cjNTUsJFvrW6W-WAaAvgX-S3vQTQLYmLH-e4grFZYB7Nv6-rw";
const APP_URL = "https://yurimh95.github.io/yurimh-music-academy/";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
webpush.setVapidDetails(APP_URL, VAPID_PUBLIC_KEY, Deno.env.get("VAPID_PRIVATE_KEY") ?? "");

const EMOJI: Record<string, string> = { like: "👍🏼", love: "❤️", laugh: "😂", wow: "😮", sad: "😢", angry: "😡" };

const fmtDay = (iso: string | null) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso ?? ""); };

// mine = el aviso no tiene a otra persona detrás (p. ej., el fin de acceso que le llega al propio miembro)
function texts(kind: string, actor: string, extra: string | null, target: string | null, mine = false): { title: string; body: string } {
  if (kind.startsWith("nudge_")) { // recordatorios para volver (nudges_run): extra = "cita\ncuerpo", escrito en la base de datos
    const i = (extra ?? "").indexOf("\n");
    return i > 0 ? { title: extra!.slice(0, i), body: extra!.slice(i + 1) } : { title: "Yurimh Music Academy", body: extra ?? "Te esperamos" };
  }
  switch (kind) {
    case "board_post": return { title: "📣 Nuevo aviso", body: extra ?? "Tienes un aviso nuevo" };
    case "assignment": return target // sin target = varias escuchas asignadas de golpe (extra = sus títulos)
      ? { title: "🎧 Nueva escucha", body: extra ?? "Tienes una escucha nueva" }
      : { title: "🎧 Escuchas nuevas", body: extra ?? "Tienes escuchas nuevas" };
    case "dm": return { title: `💬 ${actor}`, body: extra ? `Ha reaccionado ${extra} a tu mensaje` : "Te ha enviado un mensaje" }; // extra = emoji de la reacción
    case "comment": return { title: `${actor} ha comentado tu publicación`, body: extra || "📷 Foto" }; // sin texto = comentario con solo una foto
    case "reaction": return { title: "Yurimh Music Academy", body: `${actor} ha reaccionado ${EMOJI[extra ?? ""] ?? ""} a tu publicación` };
    case "signup": return { title: "Nuevo alumno", body: `${extra ?? "Alguien"} se ha registrado y espera tu aprobación` };
    case "contact": return { title: "Mensaje desde la web", body: `${extra ?? "Alguien"} te ha escrito desde la página de presentación` };
    case "goal": return { title: "🏆 ¡Objetivo conseguido!", body: extra ?? "Has conseguido un objetivo nuevo" };
    case "streak": return { title: `🔥 ${actor} lleva ${extra ?? ""} días seguidos`, body: "Terminando escuchas: felicítale" }; // extra = días del hito
    case "rank": return { title: `🛡️ ${actor} ha ascendido a ${extra ?? "un rango nuevo"}`, body: "En Escucha analítica: felicítale" }; // extra = nombre del rango
    case "listening_redo": return { title: `↺ ${actor} te pide que revises tus respuestas`, body: extra ?? "Mira sus comentarios en Escucha analítica" }; // extra = título de la escucha
    case "listening_resubmit": return { title: `✍️ ${actor} ha revisado sus respuestas`, body: extra ?? "Revísalas en Moderación" };
    case "note_reaction": { const x = extra ?? "", i = x.indexOf(" "); return { title: `${i > 0 ? x.slice(0, i) : "👍🏼"} ${actor} ha reaccionado a tu comentario`, body: i > 0 ? x.slice(i + 1) : "En Escucha analítica" }; } // extra = "<emoji> <título>"
    case "listening_feedback": return { title: `🎧 ${actor} ha reaccionado a tus respuestas`, body: extra ?? "Mira sus reacciones en Escucha analítica" }; // extra = título de la escucha
    case "listening_approved": return { title: `✅ ${actor} ha aprobado tus respuestas`, body: extra ?? "En Escucha analítica" }; // varias sin leer: se juntan abajo
    case "listening_note": return { title: `💬 ${actor} ha comentado tus respuestas`, body: extra ?? "Mira sus comentarios en Escucha analítica" };
    case "member_expiring": return mine // extra = último día con acceso (AAAA-MM-DD)
      ? { title: "⭐ Tu acceso de miembro acaba pronto", body: `Acaba el ${fmtDay(extra)}. Para seguir, habla con tu profesor` }
      : { title: `⭐ A ${actor} se le acaba el acceso`, body: `Su último día es el ${fmtDay(extra)}` };
    case "member_last_day": return mine
      ? { title: "⭐ Hoy es tu último día", body: "Tu acceso de miembro acaba hoy. Para seguir, habla con tu profesor" }
      : { title: `⭐ Último día de ${actor}`, body: "Hoy se le acaba el acceso de miembro" };
    case "member_archived": return { title: `${actor} se ha quedado sin acceso`, body: "Su cuenta de miembro se ha archivado sola. Si te paga, apúntalo en Pagos y vuelve" };
    case "account_deleted":return { title: "Cuenta borrada", body: `${extra ?? "Un alumno"} ha borrado su cuenta` };
    case "report": return { title: "Denuncia nueva", body: "Hay contenido denunciado para revisar" };
    case "mention_feed": return { title: `${actor} te ha mencionado`, body: extra ?? "" };
    case "mention_board": return { title: `📣 ${actor} te ha mencionado en un aviso`, body: extra ?? "" };
    case "mention_listening": return { title: `🎧 ${actor} te ha mencionado en una escucha`, body: extra ?? "" };
    case "reply_feed": return { title: `${actor} ha respondido a tu comentario`, body: extra || "📷 Foto" };
    case "reply_listening": return { title: `🎧 ${actor} ha respondido a tu comentario en una escucha`, body: extra || "📷 Foto" };
    case "lesson": return { title: "🎸 Recordatorio de clase", body: `Tienes clase ${extra ?? "hoy"}` };
    case "homework": return { title: "📝 Deberes nuevos", body: extra ?? "Tienes deberes nuevos para practicar" };
    case "classmate_request": return { title: "Solicitud de compañero", body: `${actor} te ha enviado una solicitud para ser compañeros` };
    case "mention_story": return { title: `${actor} te ha mencionado en su story`, body: "Mírala antes de que caduque (24 h)" };
    case "story_reaction": return { title: `${actor} ha reaccionado a tu story`, body: extra ?? "" }; // extra = el emoji
    case "video_quota": return extra === "100"
      ? { title: "🎬 Vídeos en pausa este mes", body: "Se ha gastado el presupuesto de vídeo del plan gratis. Se podrán subir otra vez el día 1" }
      : { title: "🎬 Vídeos: 70 % del mes gastado", body: "Este mes ya se ha usado el 70 % del presupuesto de vídeo del plan gratis" };
    case "classmate_accept": return { title: "Nuevo compañero", body: `${actor} ha aceptado tu solicitud. Ya sois compañeros` };
    default: return { title: "Yurimh Music Academy", body: "Tienes una novedad" };
  }
}

// Tipos que se juntan (copia de NOTIF_MERGE en index.html): por quién lo hace, por publicación/story o todos juntos
const MERGE: Record<string, "actor" | "target" | "all"> = {
  listening_approved: "actor", listening_feedback: "actor",
  assignment: "all", homework: "all", signup: "all", listening_resubmit: "all",
  reaction: "target", comment: "target", story_reaction: "target",
};

async function groupTexts(kind: string, items: { actor_id: string | null; extra: string | null }[]): Promise<{ title: string; body: string }> {
  const c = items.length;
  const ids = [...new Set(items.map((x) => x.actor_id).filter(Boolean))] as string[];
  const names: string[] = [];
  if (ids.length) {
    const { data } = await supa.from("profiles").select("id, display_name, nickname").in("id", ids);
    for (const id of ids) {
      const p = (data ?? []).find((x) => x.id === id);
      names.push(p ? (p.nickname && p.nickname.trim()) || p.display_name : "Alguien");
    }
  }
  const who = names.length <= 2 ? names.join(" y ") : `${names.slice(0, 2).join(", ")} y ${names.length - 2} ${names.length === 3 ? "persona" : "personas"} más`;
  const ha = names.length > 1 ? "han" : "ha";
  const ex = [...new Set(items.map((x) => x.extra).filter(Boolean))] as string[];
  const titles = ex.slice(0, 4).join(" · ") + (ex.length > 4 ? "…" : "");
  const emojis = [...new Set(ex.map((e) => (kind === "reaction" ? EMOJI[e] ?? "" : e)))].join("");
  switch (kind) {
    case "listening_approved": return { title: `✅ ${who} ${ha} aprobado ${c} escuchas`, body: titles };
    case "listening_feedback": return { title: `🎧 ${who} ${ha} reaccionado a tus respuestas de ${c} escuchas`, body: titles };
    case "assignment": return { title: "🎧 Escuchas nuevas", body: titles || "Tienes escuchas nuevas" };
    case "homework": return { title: "📝 Deberes nuevos", body: titles || "Tienes deberes nuevos para practicar" };
    case "signup": return { title: "Nuevos alumnos", body: `${ex.length > 1 ? ex.slice(0, 3).join(", ") + (ex.length > 3 ? ` y ${ex.length - 3} más` : "") : ex[0] ?? `${c} personas`} se han registrado y esperan tu aprobación` };
    case "listening_resubmit": return { title: `✍️ ${who} ${ha} revisado sus respuestas de ${c} escuchas`, body: titles || "Revísalas en Moderación" };
    case "reaction": return { title: "Yurimh Music Academy", body: `${who} ${ha} reaccionado ${emojis} a tu publicación` };
    case "comment": return { title: names.length > 1 ? `${who} han comentado tu publicación` : `${who} ha comentado ${c} veces tu publicación`, body: items[0].extra || "📷 Foto" };
    case "story_reaction": return { title: `${who} ${ha} reaccionado ${emojis} a tu story`, body: "" };
    default: return { title: "Yurimh Music Academy", body: "Tienes novedades" };
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  let id = "";
  try { id = String((await req.json()).notification_id ?? ""); } catch { /* cuerpo no válido */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Petición no válida", { status: 400 });

  // Reclamar la notificación (solo si aún no se ha enviado)
  const { data: n } = await supa.from("notifications").update({ pushed_at: new Date().toISOString() })
    .eq("id", id).is("pushed_at", null).select("*").maybeSingle();
  if (!n) return new Response("Nada que enviar", { status: 200 });

  let actor = "Alguien";
  if (n.actor_id) {
    const { data: p } = await supa.from("profiles").select("display_name, nickname").eq("id", n.actor_id).maybeSingle();
    if (p) actor = (p.nickname && p.nickname.trim()) || p.display_name;
  }
  let { title, body } = texts(n.kind, actor, n.extra, n.target_id, !n.actor_id);
  let tag = n.kind.startsWith("nudge_") ? "nudge" : `${n.kind}-${n.target_id ?? n.id}`; // un recordatorio nuevo sustituye al anterior
  const by = MERGE[n.kind];
  if (by) { // avisos parecidos sin leer: uno solo que sustituye al anterior, igual que en la campanita (Yuri, 2026-11-29)
    const key = by === "actor" ? n.actor_id : by === "target" ? n.target_id : null;
    tag = `${n.kind}-${key ?? "all"}`;
    let q = supa.from("notifications").select("actor_id, extra").eq("user_id", n.user_id).eq("kind", n.kind).is("read_at", null);
    if (by !== "all") q = key ? q.eq(by === "actor" ? "actor_id" : "target_id", key) : q.is(by === "actor" ? "actor_id" : "target_id", null);
    const { data: more } = await q.order("created_at", { ascending: false }).limit(50);
    if (more && more.length > 1) ({ title, body } = await groupTexts(n.kind, more));
  }
  const payload = JSON.stringify({ title, body, tag, url: `${APP_URL}?n=${n.id}` });

  const { data: subs } = await supa.from("push_subscriptions").select("*").eq("user_id", n.user_id);
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await supa.from("push_subscriptions").delete().eq("id", s.id); // dispositivo dado de baja
      else console.error("push error", code);
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { "Content-Type": "application/json" } });
});
