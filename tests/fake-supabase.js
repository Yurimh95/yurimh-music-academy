// Supabase falso en memoria que IMITA las reglas RLS de supabase.sql (solo para pruebas)
(function(){
  const uid = p => p + Math.random().toString(16).slice(2,10);
  // __DB_OVERRIDE: para que una prueba continúe con el estado que dejó otra sesión (otra persona)
  const DB = window.__DB = JSON.parse(JSON.stringify(window.__DB_OVERRIDE || window.__DB_SEED));
  DB.blocked_emails = DB.blocked_emails || [];
  let me = window.__ME || new URLSearchParams(location.search).get('me') || null; // ?me=t1 en el navegador integrado
  // blocked_emails: email_norm() y la comprobación del trigger auth_users_block_trg
  const emailNorm = e => { const x=String(e||'').trim().toLowerCase(); const i=x.indexOf('@'); if(i<1) return null;
    let l=x.slice(0,i).split('+')[0], d=x.slice(i+1); if(d==='googlemail.com') d='gmail.com'; if(d==='gmail.com') l=l.replace(/\./g,''); return l+'@'+d; };
  const emailBlocked = e => { const d=String(e||'').trim().toLowerCase().split('@')[1]||'';
    return DB.blocked_emails.some(b=>(b.kind==='email'&&b.pattern===emailNorm(e))||(b.kind==='domain'&&(d===b.pattern||d.endsWith('.'+b.pattern)))); };
  const listeners = [];
  const P = () => DB.profiles.find(x => x.id === me);
  const isTeacher = () => !!P() && P().role==='teacher' && P().approved;
  const isApproved = () => !!P() && P().approved;
  const isArchived = id => { const p=DB.profiles.find(x=>x.id===id); return !!p && !!p.archived_at; }; // alumnos archivados: lo suyo no se ve
  const assigned = itemId => DB.listening_assignments.some(a=>a.item_id===itemId && a.student_id===me);
  // ---- Mensajes privados: misma lógica que dm_ok / can_dm del SQL ----
  const ageOf = iso => { if(!iso) return null; const [y,m,d]=iso.split('-').map(Number), t=new Date(); return t.getFullYear()-y-((t.getMonth()+1<m||(t.getMonth()+1===m&&t.getDate()<d))?1:0); };
  const prof = id => DB.profiles.find(x=>x.id===id);
  const dmOk = id => { const p=prof(id); return !!p && p.approved && (p.role==='teacher' || p.family_dm_ok || (ageOf(p.birth_date)!==null && ageOf(p.birth_date)>=18)); };
  const canDm = (a,b) => { const pa=prof(a), pb=prof(b); if(!pa||!pb||a===b||!pa.approved||!pb.approved) return false;
    if(pa.role==='teacher'||pb.role==='teacher') return true;
    return dmOk(a) && dmOk(b) && !DB.user_blocks.some(x=>(x.blocker_id===a&&x.blocked_id===b)||(x.blocker_id===b&&x.blocked_id===a)); };
  const dmReported = id => DB.moderation_reports.some(x=>x.target_type==='dm_message'&&x.target_id===id);
  // ---- Compañeros y quién ve a quién: misma lógica que has_public_activity / can_see_profile / can_request_classmate ----
  DB.classmates = DB.classmates || [];
  DB.stories = DB.stories || []; DB.story_views = DB.story_views || []; DB.story_reactions = DB.story_reactions || []; DB.video_plays = DB.video_plays || [];
  // Stories (2026-11-25): vivas 24 h; el profesor ve también las caducadas con denuncia sin resolver
  const openReport = (t, id) => DB.moderation_reports.some(r => r.target_type === t && r.target_id === id && !r.resolved);
  const storyAlive = r => new Date(r.expires_at) > Date.now();
  const storyVisible = r => !!r && isApproved() && !isArchived(r.author_id) && (storyAlive(r) || (isTeacher() && openReport('story', r.id)));
  const storyOf = id => DB.stories.find(s => s.id === id && storyVisible(s));
  DB.listening_answer_reactions = DB.listening_answer_reactions || [];
  DB.listening_note_reactions = DB.listening_note_reactions || [];
  DB.listening_fix_reactions = DB.listening_fix_reactions || [];
  DB.listening_streak_awards = DB.listening_streak_awards || [];
  // Racha (2026-11-27): imita listening_answers_full, listening_streak() y listening_streak_award()
  const QK = ['highlights','likes','dislikes','learned','would_use','would_never_use'];
  const answersFull = a => QK.every(k => String((a||{})[k]||'').trim().length>0);
  const dk = iso => { const d=new Date(iso); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
  const dAdd = (k,n) => { const d=new Date(k+'T12:00:00'); d.setDate(d.getDate()+n); return dk(d); };
  function streakCur(sid){
    const rows=DB.listening_assignments.filter(a=>a.student_id===sid&&a.assigned_at).map(a=>({from:dk(a.assigned_at),done:a.completed_at?dk(a.completed_at):null}));
    const today=dk(new Date()); if(!rows.length) return 0;
    let d=rows.reduce((m,r)=>r.from<m?r.from:m,today), cur=0;
    for(;d<=today;d=dAdd(d,1)){ if(rows.some(r=>r.done===d)) cur++; else if(d<today && rows.some(r=>r.from<d&&(!r.done||r.done>=d))) cur=0; }
    return cur;
  }
  // Rango (2026-11-28): imita listening_points_calc(), listening_rank_step() y listening_rank_notify()
  // v3: umbrales en % de toda la música del catálogo (listening_catalog_points)
  const RPCT=[0,1,2,4,6,8,11,14,17,21,25,29,34,39,44,50,56,62,69,77,85,90];
  const catPts = () => DB.listening_items.reduce((t,i)=>t+20+Math.floor((i.duration_sec||0)/60),0);
  const rStep = p => { const c=catPts(); let s=0; RPCT.forEach((v,i)=>{ if((i===0||c>0) && (p||0)>=Math.round(v/100*c)) s=i; }); return s; };
  const rName = s => s>=21?'Mito':['Bronce','Plata','Oro','Platino','Diamante','Maestro','Leyenda'][Math.floor(s/3)]+' '+['III','II','I'][s%3];
  // v2: listening_points_for(): (20 + minutos) × mult (×2 si al mandarla llevaba 14+ días de racha) × ½ si tarde
  function pointsCalc(r){
    const it=DB.listening_items.find(i=>i.id===r.item_id)||{};
    const lim = r.due_date ? new Date(r.due_date+'T23:59:59') : new Date(new Date(r.assigned_at).getTime()+30*86400000);
    const late = new Date(r.completed_at) > lim;
    return Math.round((20+Math.floor((it.duration_sec||0)/60))*(late?.5:1)); // v4: sin multiplicador
  }
  function rankNotify(r){
    if(!(r.points>0)) return;
    const tot=DB.listening_assignments.filter(a=>a.student_id===r.student_id).reduce((t,a)=>t+(a.points||0),0);
    const s0=rStep(tot-r.points), s1=rStep(tot);
    if(Math.min(Math.floor(s1/3),7)>Math.min(Math.floor(s0/3),7)) DB.profiles.filter(x=>x.role==='teacher'&&x.approved).forEach(tp=>{ const n={id:uid('nt'),user_id:tp.id,kind:'rank',actor_id:r.student_id,target_id:r.student_id,extra:rName(s1),created_at:new Date().toISOString(),read_at:null,pushed_at:null}; DB.notifications.push(n); emit('notifications','INSERT',n); });
  }
  DB.listening_folders = DB.listening_folders || []; DB.listening_genres = DB.listening_genres || []; DB.listening_item_genres = DB.listening_item_genres || [];
  // Carpetas: el alumno solo ve las de sus escuchas (listening_folders_select)
  const folderMine = fid => DB.listening_items.some(i=>i.folder_id===fid && assigned(i.id));
  const hasActivity = u => DB.feed_posts.some(r=>r.author_id===u) || DB.feed_comments.some(r=>r.author_id===u)
    || DB.listening_comments.some(r=>r.author_id===u) || DB.reactions.some(r=>r.user_id===u) || DB.stories.some(r=>r.author_id===u && storyAlive(r));
  const storyTouched = (u, owner) => [...DB.story_views, ...DB.story_reactions].some(v => v.user_id===u && DB.stories.some(s => s.id===v.story_id && s.author_id===owner));
  const mateBetween = (a,b) => DB.classmates.some(c=>(c.requester_id===a&&c.addressee_id===b)||(c.requester_id===b&&c.addressee_id===a));
  const dmBetween = (a,b) => DB.dm_messages.some(m=>(m.sender_id===a&&m.recipient_id===b)||(m.sender_id===b&&m.recipient_id===a));
  const blockedEither = (a,b) => DB.user_blocks.some(x=>(x.blocker_id===a&&x.blocked_id===b)||(x.blocker_id===b&&x.blocked_id===a));
  const canSeeProfile = u => { const p=prof(u); if(!p||!p.approved||!isApproved()) return false;
    return u===me || isTeacher() || p.role==='teacher' || hasActivity(u) || mateBetween(me,u) || dmBetween(me,u) || storyTouched(u, me); };
  const canRequestMate = u => { const pm=P(), pu=prof(u);
    return u!==me && !!pm && pm.approved && pm.role==='student' && !!pu && pu.approved && pu.role==='student'
      && !blockedEither(me,u) && (hasActivity(u) || dmBetween(me,u)); };
  window.__canSeeProfile = canSeeProfile; // para las pruebas
  const postVisibleToMe = post => isTeacher() || (isApproved() && ((post.audience==='all' && (post.for_members!==false || P().membership!=='member')) || DB.board_recipients.some(r=>r.post_id===post.id && r.student_id===me)));

  const canRead = {
    profiles: r => r.id===me || isTeacher(),
    listening_items: r => isTeacher() || (isApproved() && assigned(r.id)),
    listening_assignments: r => isTeacher() || (r.student_id===me && isApproved()),
    listening_folders: r => isTeacher() || (isApproved() && folderMine(r.id)),
    listening_genres: () => isApproved(),
    listening_item_genres: r => isTeacher() || (isApproved() && assigned(r.item_id)),
    board_posts: r => postVisibleToMe(r),
    board_recipients: r => isTeacher() || (r.student_id===me && isApproved()),
    board_reads: r => isTeacher() || r.student_id===me,
    feed_posts: r => isApproved() && !isArchived(r.author_id),
    feed_comments: r => isApproved() && !isArchived(r.author_id),
    listening_comments: r => !isArchived(r.author_id) && (isTeacher() || (isApproved() && assigned(r.item_id))),
    reactions: r => isApproved() && !isArchived(r.user_id) && canSee(r.target_type, r.target_id),
    moderation_reports: r => isTeacher() || r.reporter_id===me,
    dm_messages: r => r.sender_id===me || r.recipient_id===me || (isTeacher() && dmReported(r.id)),
    dm_reactions: r => (()=>{const m=DB.dm_messages.find(x=>x.id===r.message_id);return !!m&&(m.sender_id===me||m.recipient_id===me);})(),
    listening_answer_reactions: r => isTeacher() || (isApproved() && DB.listening_assignments.some(a=>a.id===r.assignment_id && a.student_id===me)),
    listening_fix_reactions: r => isTeacher() || (isApproved() && DB.listening_assignments.some(a=>a.id===r.assignment_id && a.student_id===me)),
    listening_note_reactions: r => isTeacher() || (isApproved() && DB.listening_assignments.some(a=>a.id===r.assignment_id && a.student_id===me)),
    user_blocks: r => r.blocker_id===me,
    notifications: r => r.user_id===me,
    homework_tasks: r => isTeacher() || (r.student_id===me && isApproved()),
    payments_plans: () => isTeacher(),
    payments_records: () => isTeacher(),
    lessons: r => isTeacher() || (r.student_id===me && isApproved()),
    lessons_students: () => isTeacher(),
    lessons_sync: () => isTeacher(),
    classmates: r => r.requester_id===me || r.addressee_id===me || isTeacher(),
    goals_stages: () => isApproved(),
    contact_messages: () => isTeacher(),
    goals_items: r => isTeacher() || (isApproved() && (!r.student_id || r.student_id===me)),
    goals_done: r => isTeacher() || (r.student_id===me && isApproved()),
    blocked_emails: () => isTeacher(),
    stories: r => storyVisible(r),
    story_views: r => r.user_id===me || DB.stories.some(s => s.id===r.story_id && s.author_id===me),
    story_reactions: r => r.user_id===me || DB.stories.some(s => s.id===r.story_id && s.author_id===me),
    video_plays: () => false,
    listening_streak_awards: r => isTeacher() || (r.student_id===me && isApproved())
  };
  function canSee(type,id){
    if(type==='dm_message') return DB.dm_messages.some(r=>r.id===id && r.recipient_id===me);
    if(type==='profile') return id!==me && canSeeProfile(id) && (prof(id)||{}).role==='student';
    if(type==='story') return DB.stories.some(r=>r.id===id && r.author_id!==me && storyVisible(r));
    const T={board_post:['board_posts'],feed_post:['feed_posts'],feed_comment:['feed_comments'],listening_comment:['listening_comments'],listening_item:['listening_items']}[type];
    if(!T) return false;
    return DB[T[0]].some(r=>r.id===id && canRead[T[0]](r));
  }
  const own = r => r.author_id===me && isApproved();
  const canWriteRow = { // update/delete
    profiles: (op,r) => op==='update' && (isTeacher() || r.id===me),
    listening_items: () => isTeacher(),
    listening_folders: () => isTeacher(), listening_genres: () => isTeacher(), listening_item_genres: () => isTeacher(),
    listening_assignments: (op,r) => op==='delete' ? isTeacher() : (isTeacher() || (r.student_id===me && isApproved())),
    board_posts: () => isTeacher(),
    board_recipients: () => isTeacher(),
    board_reads: () => false,
    feed_posts: (op,r) => op==='update' ? own(r) : (isTeacher() || own(r)),
    feed_comments: (op,r) => op==='delete' && (isTeacher() || own(r)),
    listening_comments: (op,r) => op==='delete' && (isTeacher() || own(r)),
    reactions: (op,r) => op==='delete' && r.user_id===me,
    moderation_reports: () => isTeacher(),
    dm_messages: (op,r) => op==='update' ? r.recipient_id===me : (r.sender_id===me || (isTeacher() && dmReported(r.id))),
    dm_reactions: (op,r) => r.user_id===me,
    listening_answer_reactions: (op,r) => isTeacher() && r.user_id===me,
    listening_fix_reactions: (op,r) => isTeacher() && r.user_id===me,
    listening_note_reactions: (op,r) => r.user_id===me && (op==='delete' || isApproved() && DB.listening_assignments.some(a=>a.id===r.assignment_id && a.student_id===me && String((a.review_notes||{})[r.note_key]||'').trim())),
    user_blocks: (op,r) => op==='delete' && r.blocker_id===me,
    notifications: (op,r) => r.user_id===me,
    homework_tasks: (op,r) => op==='delete' ? isTeacher() : (isTeacher() || (r.student_id===me && isApproved())),
    payments_plans: () => isTeacher(),
    payments_records: () => isTeacher(),
    lessons: () => false,
    lessons_students: () => isTeacher(),
    lessons_sync: () => false,
    classmates: (op,r) => op==='update' ? r.addressee_id===me : (r.requester_id===me || r.addressee_id===me),
    goals_stages: () => isTeacher(),
    contact_messages: () => isTeacher(),
    goals_items: () => isTeacher(),
    goals_done: (op,r) => op==='delete' ? isTeacher() : (isTeacher() || (r.student_id===me && isApproved())),
    blocked_emails: () => isTeacher(),
    stories: (op,r) => op==='delete' && (r.author_id===me || isTeacher()),
    story_views: () => false,
    story_reactions: (op,r) => r.user_id===me && (op==='delete' || (isApproved() && !!storyOf(r.story_id) && storyOf(r.story_id).author_id!==me)),
    video_plays: () => false,
    listening_streak_awards: (op,r) => op==='update' && r.student_id===me && isApproved()
  };
  const canInsert = {
    profiles: () => false,
    listening_items: () => isTeacher(),
    listening_folders: () => isTeacher(), listening_genres: () => isTeacher(), listening_item_genres: () => isTeacher(),
    listening_assignments: () => isTeacher(),
    board_posts: () => isTeacher(),
    board_recipients: () => isTeacher(),
    board_reads: r => r.student_id===me && isApproved() && DB.board_posts.some(p=>p.id===r.post_id && postVisibleToMe(p)),
    feed_posts: r => r.author_id===me && isApproved(),
    feed_comments: r => r.author_id===me && isApproved() && DB.feed_posts.some(p=>p.id===r.post_id),
    listening_comments: r => r.author_id===me && (isTeacher() || (isApproved() && assigned(r.item_id))),
    reactions: r => r.user_id===me && isApproved() && canSee(r.target_type,r.target_id),
    moderation_reports: r => r.reporter_id===me && isApproved() && ['feed_post','feed_comment','listening_comment','dm_message','profile','story'].includes(r.target_type) && canSee(r.target_type,r.target_id),
    dm_messages: r => r.sender_id===me && isApproved() && canDm(me, r.recipient_id) && (!r.story_id || DB.stories.some(s => s.id===r.story_id && s.author_id===r.recipient_id && storyVisible(s))), // dm_messages_story_check
    dm_reactions: r => r.user_id===me && isApproved() && (()=>{const m=DB.dm_messages.find(x=>x.id===r.message_id);return !!m&&(m.sender_id===me||m.recipient_id===me);})(),
    user_blocks: r => r.blocker_id===me && isApproved() && r.blocker_id!==r.blocked_id,
    listening_answer_reactions: r => isTeacher() && r.user_id===me,
    listening_fix_reactions: r => isTeacher() && r.user_id===me,
    listening_note_reactions: r => r.user_id===me && isApproved() && DB.listening_assignments.some(a=>a.id===r.assignment_id && a.student_id===me && String((a.review_notes||{})[r.note_key]||'').trim()),
    notifications: () => false,
    homework_tasks: () => isTeacher(),
    payments_plans: () => isTeacher(),
    payments_records: () => isTeacher(),
    lessons: () => false,
    lessons_students: () => isTeacher(),
    lessons_sync: () => false,
    classmates: r => r.requester_id===me && r.status==='pending' && !r.accepted_at && canRequestMate(r.addressee_id),
    goals_stages: () => isTeacher(),
    contact_messages: () => false, // solo por contact_send()
    goals_items: () => isTeacher(),
    goals_done: r => isTeacher() && DB.goals_items.some(g=>g.id===r.goal_id && (!g.student_id || g.student_id===r.student_id)), // goals_done_guard
    blocked_emails: () => isTeacher(),
    stories: r => r.author_id===me && isApproved(),
    story_views: r => r.user_id===me && isApproved() && !!storyOf(r.story_id) && storyOf(r.story_id).author_id!==me,
    story_reactions: r => r.user_id===me && isApproved() && !!storyOf(r.story_id) && storyOf(r.story_id).author_id!==me,
    video_plays: () => false,
    listening_streak_awards: () => false
  };
  // Fotos (photos_ok del SQL): [{k: uuid, w, h}], sin repetir, hasta maxn. Con fotos, el texto es opcional.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const photosOk = (p, maxn) => Array.isArray(p) && p.length<=maxn && new Set(p.map(x=>x&&x.k)).size===p.length
    && p.every(x=>x && typeof x==='object' && !Array.isArray(x) && Object.keys(x).length===3 && UUID_RE.test(String(x.k)) && /^[1-9][0-9]{0,4}$/.test(String(x.w)) && /^[1-9][0-9]{0,4}$/.test(String(x.h)));
  const bodyOk = (r, max) => String(r.body??'').length<=max && (String(r.body??'').length>=1 || (Array.isArray(r.photos) && r.photos.length>=1));
  // video_ok del SQL: {k, w, h, d}
  const videoOk = v => v==null || (typeof v==='object' && !Array.isArray(v) && Object.keys(v).length===4 && UUID_RE.test(String(v.k)) && /^[1-9][0-9]{0,3}$/.test(String(v.w)) && /^[1-9][0-9]{0,3}$/.test(String(v.h)) && /^[0-9]{1,2}(\.[0-9]{1,3})?$/.test(String(v.d)) && +v.d>=0.3 && +v.d<=61);
  const overlayOk = o => !!o && typeof o==='object' && !Array.isArray(o) && Object.keys(o).every(k=>k==='texts'||k==='draw'||k==='media') && (o.media===undefined || (o.media && typeof o.media==='object' && !Array.isArray(o.media))) && JSON.stringify(o).length<=60000
    && (o.texts===undefined || (Array.isArray(o.texts) && o.texts.length<=20 && o.texts.every(t=>t && typeof t==='object' && typeof t.t==='string' && t.t.length<=400)))
    && (o.draw===undefined || (Array.isArray(o.draw) && o.draw.length<=80));
  const PHOTO_MAX = { feed_posts:10, board_posts:10, dm_messages:10, feed_comments:1, listening_comments:1 };
  const checks = {
    feed_posts: r => (bodyOk(r,2000) || ((r.video || r.video_expires_at) && String(r.body??'').length<=2000)) && photosOk(r.photos??[],10) && (!r.link_url || (/^https?:\/\//i.test(r.link_url) && r.link_url.length<=500))
      && videoOk(r.video) && (!r.video || (r.video_expires_at && !(r.photos||[]).length)),
    stories: r => (!!r.video !== !!r.photo) && (!r.video || videoOk(r.video)) && (!r.photo || photosOk([r.photo],1)) && overlayOk(r.overlay), // stories_media_check + story_overlay_ok
    story_reactions: r => r.emoji && String(r.emoji).length>=1 && String(r.emoji).length<=32,
    board_posts: r => r.title && String(r.title).length<=150 && bodyOk(r,5000) && photosOk(r.photos??[],10),
    // comments_parent_check: la respuesta va a un comentario raíz (visible) de la misma publicación o escucha
    feed_comments: r => bodyOk(r,1000) && photosOk(r.photos??[],1) && (!r.parent_id || DB.feed_comments.some(c=>c.id===r.parent_id&&c.post_id===r.post_id&&!c.parent_id&&!isArchived(c.author_id))),
    listening_comments: r => bodyOk(r,1000) && photosOk(r.photos??[],1) && (!r.parent_id || DB.listening_comments.some(c=>c.id===r.parent_id&&c.item_id===r.item_id&&!c.parent_id&&!isArchived(c.author_id))),
    dm_messages: r => bodyOk(r,2000) && photosOk(r.photos??[],10) && r.sender_id!==r.recipient_id,
    goals_items: r => r.title && String(r.title).trim().length>=1 && String(r.title).length<=200 && (r.student_id || r.stage),
    goals_stages: r => r.block==null || ['guitar','composition','soundtrack','production'].includes(r.block), // goals_stages_block_check
    homework_tasks: r => r.title && String(r.title).trim().length>=1 && String(r.title).length<=200 && (!r.details || r.details.length<=1500),
    payments_records: r => /^\d{4}-\d{2}-01$/.test(r.period) && ['monthly','class','subscription'].includes(r.kind) && (r.months==null || (r.months>=1 && r.months<=12)) && (r.amount==null || (r.amount>=0 && r.amount<100000)) && (r.classes==null || (r.classes>=1 && r.classes<=30)),
    payments_plans: r => ['monthly','per_class','free','subscription'].includes(r.mode) && (r.amount==null || (r.amount>=0 && r.amount<100000)) && (r.classes_per_payment==null || (r.classes_per_payment>=1 && r.classes_per_payment<=30)),
    listening_fix_reactions: r => ['highlights','likes','dislikes','learned','would_use','would_never_use'].includes(r.question) && r.round>=1 && r.round<=100 && r.emoji && r.emoji.length<=32 && DB.listening_assignments.some(a=>a.id===r.assignment_id),
    listening_note_reactions: r => /^(_|highlights|likes|dislikes|learned|would_use|would_never_use)(@([2-9]|[1-9][0-9]))?$/.test(r.note_key) && r.emoji && r.emoji.length<=32 && DB.listening_assignments.some(a=>a.id===r.assignment_id),
    listening_answer_reactions: r => ['highlights','likes','dislikes','learned','would_use','would_never_use'].includes(r.question) && r.emoji && r.emoji.length<=32 && DB.listening_assignments.some(a=>a.id===r.assignment_id),
    listening_folders: r => r.name && String(r.name).trim().length>=1 && String(r.name).length<=60 && !DB.listening_folders.some(f=>f.id!==r.id && f.name.trim().toLowerCase()===String(r.name).trim().toLowerCase()),
    listening_genres: r => r.name && String(r.name).trim().length>=1 && String(r.name).length<=60
      && !DB.listening_genres.some(g=>g.id!==r.id && (g.parent_id||null)===(r.parent_id||null) && g.name.trim().toLowerCase()===String(r.name).trim().toLowerCase())
      && (!r.parent_id || DB.listening_genres.some(g=>g.id===r.parent_id && !g.parent_id)), // listening_genres_guard: dos niveles
    blocked_emails: r => r.kind==='email' ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.pattern||'') : /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(r.pattern||''),
    listening_items: r => r.artist==null || String(r.artist).length<=200,
    reactions: r => ['like','love','laugh','wow','sad','angry'].includes(r.emoji) && ['board_post','feed_post','feed_comment','listening_comment','listening_item'].includes(r.target_type)
  };
  const typeOf = {stories:'story',board_posts:'board_post',feed_posts:'feed_post',feed_comments:'feed_comment',listening_comments:'listening_comment',listening_items:'listening_item'};
  const pk = { story_views:['story_id','user_id'], story_reactions:['story_id','user_id'], board_reads:['post_id','student_id'], board_recipients:['post_id','student_id'], reactions:['target_type','target_id','user_id','emoji'], user_blocks:['blocker_id','blocked_id'], dm_reactions:['message_id','user_id'], listening_answer_reactions:['assignment_id','question','user_id'], listening_fix_reactions:['assignment_id','round','question','user_id'], listening_note_reactions:['assignment_id','note_key','user_id'], listening_item_genres:['item_id','genre_id'], payments_plans:['student_id'], lessons_students:['student_id'], goals_stages:['stage'] };

  // ---- Notificaciones: imitan los triggers notify_trg del SQL ----
  function notify(user, kind, actor, target, extra){
    if(!user || user===actor) return;
    if(DB.notifications.some(n=>n.user_id===user&&n.kind===kind&&(n.actor_id||null)===(actor||null)&&(n.target_id||null)===(target||null)&&!n.read_at)) return;
    const n={id:uid('nt'),user_id:user,kind,actor_id:actor||null,target_id:target||null,extra:extra==null?null:String(extra).slice(0,160),created_at:new Date().toISOString(),read_at:null,pushed_at:null};
    DB.notifications.push(n); emit('notifications','INSERT',n);
  }
  // Menciones: imitan mention_ids / mention_plain del SQL
  const mentionIds=t=>[...new Set([...String(t||'').matchAll(/<@([0-9a-z_-]+)>/g)].map(m=>m[1]))];
  const mentionPlain=t=>String(t||'').replace(/<@([0-9a-z_-]+)>/g,(m,id)=>{ const p=DB.profiles.find(x=>x.id===id); return '@'+(p?((p.nickname||'').trim()||p.display_name):'usuario'); }).replace(/<#l:[0-9a-z_-]+>/g,'#escucha').replace(/<#([a-z]+)>/g,'#$1');
  const blockedBy=(u,author)=>DB.user_blocks.some(b=>b.blocker_id===u&&b.blocked_id===author);
  function notifyFor(table,row){
    if(table==='goals_done'){ const g=DB.goals_items.find(x=>x.id===row.goal_id)||{}; notify(row.student_id,'goal',me,row.goal_id,(g.title||'').slice(0,160)); }
    const teachers=()=>DB.profiles.filter(p=>p.role==='teacher'&&p.approved).map(p=>p.id);
    const approvedIds=ids=>ids.filter(u=>DB.profiles.some(p=>p.id===u&&p.approved));
    if(table==='board_posts' && row.audience==='all') DB.profiles.filter(p=>p.role==='student'&&p.approved&&(row.for_members!==false||p.membership!=='member')).forEach(p=>notify(p.id,mentionIds(row.body).includes(p.id)?'mention_board':'board_post',row.author_id,row.id,row.title));
    if(table==='board_recipients'){ const bp=DB.board_posts.find(p=>p.id===row.post_id)||{}; notify(row.student_id,mentionIds(bp.body).includes(row.student_id)?'mention_board':'board_post',bp.author_id,bp.id,bp.title); }
    if(table==='feed_posts') approvedIds(mentionIds(row.body)).filter(u=>!blockedBy(u,row.author_id)).forEach(u=>notify(u,'mention_feed',row.author_id,row.id,mentionPlain(row.body).slice(0,120)));
    // Respuestas en hilo: 'reply_feed' / 'reply_listening' al autor del comentario raíz (si no ha bloqueado y, en escuchas, si aún la ve)
    const canSeeItem=(u,item)=>teachers().includes(u)||DB.listening_assignments.some(a=>a.item_id===item&&a.student_id===u);
    // avisa al autor del principal (parent_id) y al de la respuesta concreta (reply_to), con @ o sin ella
    const repsOf=(t,row)=>{ if(!row.parent_id) return []; return [...new Set(DB[t].filter(x=>x.id===row.parent_id||x.id===row.reply_to).map(c=>c.author_id))]
      .filter(u=>approvedIds([u]).length && !blockedBy(u,row.author_id) && (t!=='listening_comments'||canSeeItem(u,row.item_id))); };
    const reps = (table==='feed_comments'||table==='listening_comments') ? repsOf(table,row) : [];
    reps.forEach(u=>notify(u, table==='feed_comments'?'reply_feed':'reply_listening', row.author_id, row.post_id||row.item_id, mentionPlain(row.body).slice(0,80)));
    const rep = reps[0] || null;
    if(table==='feed_comments'){ const fp=DB.feed_posts.find(p=>p.id===row.post_id)||{}; approvedIds(mentionIds(row.body)).filter(u=>u!==fp.author_id&&!reps.includes(u)&&!blockedBy(u,row.author_id)).forEach(u=>notify(u,'mention_feed',row.author_id,row.post_id,mentionPlain(row.body).slice(0,120))); }
    if(table==='listening_comments') approvedIds(mentionIds(row.body)).filter(u=>!reps.includes(u)&&!blockedBy(u,row.author_id)&&canSeeItem(u,row.item_id)).forEach(u=>notify(u,'mention_listening',row.author_id,row.item_id,mentionPlain(row.body).slice(0,120)));
    if(table==='listening_assignments'){ const it=DB.listening_items.find(i=>i.id===row.item_id)||{}; notify(row.student_id,'assignment',null,row.item_id,it.title); }
    if(table==='listening_answer_reactions'||table==='listening_fix_reactions') feedbackNotify(row.assignment_id,row.user_id);
    if(table==='listening_note_reactions') noteRxNotify(row);
    if(table==='dm_messages') notify(row.recipient_id,'dm',row.sender_id,row.sender_id,null);
    if(table==='feed_comments'){ const fp=DB.feed_posts.find(p=>p.id===row.post_id)||{}; if(!reps.includes(fp.author_id)) notify(fp.author_id,'comment',row.author_id,row.post_id,mentionPlain(row.body).slice(0,80)); }
    if(table==='reactions' && row.target_type==='feed_post'){ const fp=DB.feed_posts.find(p=>p.id===row.target_id)||{}; notify(fp.author_id,'reaction',row.user_id,row.target_id,row.emoji); }
    if(table==='profiles') teachers().forEach(t=>notify(t,'signup',row.id,row.id,row.display_name));
    if(table==='moderation_reports') teachers().forEach(t=>notify(t,'report',null,row.id,null));
    if(table==='stories'){ const txt=((row.overlay&&row.overlay.texts)||[]).map(t=>t.t).join(' '); approvedIds(mentionIds(txt)).filter(u=>!blockedBy(u,row.author_id)).forEach(u=>notify(u,'mention_story',row.author_id,row.id,null)); }
    if(table==='story_reactions'){ const st=DB.stories.find(x=>x.id===row.story_id)||{}; notify(st.author_id,'story_reaction',row.user_id,row.story_id,row.emoji); }
    if(table==='homework_tasks') notify(row.student_id,'homework',row.created_by,row.id,row.title);
    if(table==='classmates') notify(row.addressee_id,'classmate_request',row.requester_id,row.requester_id,null);
    // Al bloquear, la relación de compañeros se borra (trigger user_blocks_classmates_trg)
    if(table==='user_blocks') removeRows('classmates',c=>(c.requester_id===row.blocker_id&&c.addressee_id===row.blocked_id)||(c.requester_id===row.blocked_id&&c.addressee_id===row.blocker_id));
  }

  // Imita listening_feedback_notify: un aviso por escucha mientras el alumno no lo lea
  function noteRxNotify(r){ const a=DB.listening_assignments.find(x=>x.id===r.assignment_id); if(!a) return;
    const it=DB.listening_items.find(i=>i.id===a.item_id)||{};
    DB.profiles.filter(p=>p.role==='teacher').forEach(t=>notify(t.id,'note_reaction',r.user_id,a.item_id,r.emoji+' '+(it.title||''))); }
  function feedbackNotify(aid,actor){ const a=DB.listening_assignments.find(x=>x.id===aid); if(!a) return;
    const it=DB.listening_items.find(i=>i.id===a.item_id)||{}; notify(a.student_id,'listening_feedback',actor,a.item_id,it.title); }
  // Imita listening_redo_notify (2026-11-29): aprobar, pedir revisión o comentar, cada uno con su aviso,
  // y quita los avisos sin leer de esa escucha que ya no tienen sentido
  function reviewNotify(r,wasRead,wasRedo,oldNotes){ let k=null,gone;
    if(r.redo_at && !wasRedo){ k='listening_redo'; gone=['listening_feedback','listening_note','listening_approved']; }
    else if(r.teacher_read_at && !wasRead){ k='listening_approved'; gone=['listening_feedback','listening_redo']; }
    else if(!r.teacher_read_at && wasRead) gone=['listening_approved'];
    else if(JSON.stringify(r.review_notes||{})!==oldNotes && Object.keys(r.review_notes||{}).length){ k='listening_note'; gone=['listening_feedback']; }
    else return;
    removeRows('notifications',n=>n.user_id===r.student_id&&n.target_id===r.item_id&&!n.read_at&&gone.includes(n.kind));
    if(k) notify(r.student_id,k,me,r.item_id,(DB.listening_items.find(i=>i.id===r.item_id)||{}).title); }
  // Imita listening_assignments_notify (FOR EACH STATEMENT): una sola escucha = aviso normal; varias = un aviso con los títulos
  function notifyAssignments(rows){
    const by={}; rows.forEach(r=>{ (by[r.student_id]=by[r.student_id]||[]).push(r); });
    Object.entries(by).forEach(([sid,l])=>{
      const titles=l.map(r=>(DB.listening_items.find(i=>i.id===r.item_id)||{}).title||'').sort().join(', ');
      if(l.length===1) return notify(sid,'assignment',null,l[0].item_id,titles);
      const n={id:uid('nt'),user_id:sid,kind:'assignment',actor_id:null,target_id:null,extra:titles.length>160?titles.slice(0,159)+'…':titles,read_at:null,created_at:new Date().toISOString()};
      DB.notifications.push(n); emit('notifications','INSERT',n);
    });
  }

  // ---- Tiempo real simulado: como Supabase Realtime, INSERT/UPDATE solo llegan si RLS deja leer la fila;
  //      los DELETE llegan a todos, pero solo con la clave primaria.
  const channels=[];
  function emit(table, eventType, row){
    const snap={...row};
    setTimeout(()=>{ channels.forEach(ch=>ch.handlers.filter(h=>h.table===table).forEach(h=>{
      if(!me) return;
      if(eventType!=='DELETE' && !canRead[table](DB[table].find(r=>(pk[table]||['id']).every(k=>r[k]===snap[k]))||snap)) return;
      const old={}; if(eventType==='DELETE') (pk[table]||['id']).forEach(k=>old[k]=snap[k]);
      h.cb({eventType, table, schema:'public', new: eventType==='DELETE'?{}:{...snap}, old});
    })); }, 15);
  }
  function removeRows(table, pred){ const gone=DB[table].filter(pred); DB[table]=DB[table].filter(r=>!pred(r)); gone.forEach(r=>emit(table,'DELETE',r)); return gone; }
  // Para las pruebas: simula que OTRA persona inserta/borra algo (window.__rtExternal('feed_posts', {...}))
  window.__rtExternal=(table,row)=>{ const r={created_at:new Date().toISOString(),...row}; DB[table].push(r); emit(table,'INSERT',r); notifyFor(table,r); return r; };
  window.__rtExternalUpdate=(table,id,patch)=>{ const r=DB[table].find(x=>x.id===id); Object.assign(r,patch); emit(table,'UPDATE',r); };
  window.__rtExternalDelete=(table,id)=>{ const rows=removeRows(table,r=>r.id===id); cascade(table,rows); };

  function cleanup(table, rows){
    if(!typeOf[table]) return;
    const ids=new Set(rows.map(r=>r.id));
    removeRows('reactions',x=>x.target_type===typeOf[table] && ids.has(x.target_id));
    removeRows('moderation_reports',x=>x.target_type===typeOf[table] && ids.has(x.target_id));
  }
  function cascade(table, rows){
    const ids=new Set(rows.map(r=>r.id));
    if(table==='feed_posts'){ const cs=removeRows('feed_comments',c=>ids.has(c.post_id)); cleanup('feed_comments',cs); }
    if(table==='listening_folders') DB.listening_items.filter(i=>ids.has(i.folder_id)).forEach(i=>{ i.folder_id=null; emit('listening_items','UPDATE',i); }); // on delete set null
    if(table==='listening_genres'){ const subs=removeRows('listening_genres',g=>ids.has(g.parent_id)); const all=new Set([...ids,...subs.map(g=>g.id)]); removeRows('listening_item_genres',x=>all.has(x.genre_id)); }
    if(table==='listening_items') removeRows('listening_item_genres',x=>ids.has(x.item_id));
    if(table==='listening_items'){ const cs=removeRows('listening_comments',c=>ids.has(c.item_id)); cleanup('listening_comments',cs); const as=removeRows('listening_assignments',a=>ids.has(a.item_id)); cascade('listening_assignments',as); }
    if(table==='stories'){ removeRows('story_views',v=>ids.has(v.story_id)); removeRows('story_reactions',v=>ids.has(v.story_id)); }
    if(table==='goals_items') removeRows('goals_done',d=>ids.has(d.goal_id));
    if(table==='listening_assignments') { removeRows('listening_answer_reactions',x=>ids.has(x.assignment_id)); removeRows('listening_fix_reactions',x=>ids.has(x.assignment_id)); removeRows('listening_note_reactions',x=>ids.has(x.assignment_id)); }
    if(table==='board_posts'){ removeRows('board_recipients',r=>ids.has(r.post_id)); removeRows('board_reads',r=>ids.has(r.post_id)); }
    cleanup(table,rows);
  }
  // Miembros (2026-12-01): como member_until_for / profiles_member / payments_member_sync del esquema
  const madridToday = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
  const isoAdd = (iso, months, days=0) => { const [y,m,d]=iso.split('-').map(Number); const last=new Date(y,m-1+months+1,0).getDate(); const x=new Date(y,m-1+months,Math.min(d,last)+days); return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
  function memberUntil(id, since){
    let u=null; // sin mes de prueba: solo cuentan los pagos (null = sin acceso)
    DB.payments_records.filter(r=>r.student_id===id&&r.kind==='subscription').sort((a,b)=>a.paid_on.localeCompare(b.paid_on)||(a.created_at||'').localeCompare(b.created_at||''))
      .forEach(r=>{ const from=u===null?r.paid_on:(isoAdd(u,0,1)>r.paid_on?isoAdd(u,0,1):r.paid_on); u=isoAdd(from,r.months||1,-1); });
    return u;
  }
  function memberCalc(p){
    if(p.membership==='member'){ if(!p.member_since && p.approved && !p.archived_at) p.member_since=madridToday(); p.member_until=memberUntil(p.id,p.member_since); }
    else { p.member_since=null; p.member_until=null; }
  }
  function paySync(sid){
    const p=DB.profiles.find(x=>x.id===sid); if(!p||p.membership!=='member') return;
    if(p.archived_at && p.member_since && memberUntil(sid,p.member_since)>=madridToday()){ p.archived_at=null; p.approved=true; }
    memberCalc(p); emit('profiles','UPDATE',p);
  }
  window.__memberExpiry = () => { // member_expiry() de cada mañana
    const today=madridToday();
    DB.profiles.filter(p=>p.role==='student'&&p.membership==='member'&&p.approved&&!p.archived_at).forEach(p=>{
      const teachers=DB.profiles.filter(t=>t.role==='teacher');
      if(!p.member_until||p.member_until<today){ /* sin pagos no hay acceso */ p.archived_at=new Date().toISOString(); p.approved=false; teachers.forEach(t=>notify(t.id,'member_archived',p.id,p.id,p.member_until)); }
      else if(p.member_until===today||p.member_until===isoAdd(today,0,3)){ const k=p.member_until===today?'member_last_day':'member_expiring';
        notify(p.id,k,null,p.id,p.member_until); teachers.forEach(t=>notify(t.id,k,p.id,p.id,p.member_until)); }
    });
  };
  function guard(table, old, nw){
    if (table==='profiles' && !isTeacher()) {
      if (nw.role!==old.role || nw.approved!==old.approved || nw.email!==old.email || nw.id!==old.id
          || !!nw.family_dm_ok!==!!old.family_dm_ok || (old.birth_date && nw.birth_date!==old.birth_date)
          || (nw.membership||null)!==(old.membership||null) || (nw.member_since||null)!==(old.member_since||null) || (nw.member_until||null)!==(old.member_until||null)) throw new Error('Solo el profesor puede modificar esos campos');
      if ((nw.archived_at||null)!==(old.archived_at||null)) throw new Error('Solo el profesor puede archivar cuentas');
    }
    if (table==='profiles' && nw.archived_at) nw.approved=false; // profiles_archive_guard
    if (table==='profiles') memberCalc(nw); // profiles_zmember_trg
    if (table==='goals_done' && !isTeacher() && (nw.goal_id!==old.goal_id||nw.student_id!==old.student_id||nw.done_at!==old.done_at)) throw new Error('Solo tu profesor marca los objetivos');
    if (table==='dm_messages' && ((nw.story_id||null)!==(old.story_id||null)||(nw.reply_to||null)!==(old.reply_to||null)||nw.body!==old.body||nw.sender_id!==old.sender_id||nw.recipient_id!==old.recipient_id||JSON.stringify(nw.photos||[])!==JSON.stringify(old.photos||[]))) throw new Error('Solo se puede marcar como leído');
    if (table==='notifications' && (nw.kind!==old.kind||nw.user_id!==old.user_id||nw.extra!==old.extra)) throw new Error('Solo se puede marcar como leída');
    if (table==='profiles'){
      nw.display_name=String(nw.display_name).trim(); if(nw.display_name.length<1||nw.display_name.length>60) throw new Error('El nombre debe tener entre 1 y 60 caracteres');
      nw.nickname=(nw.nickname==null||String(nw.nickname).trim()==='')?null:String(nw.nickname).trim();
      if(nw.nickname && nw.nickname.length>30) throw new Error('violates check constraint nickname');
      if(nw.avatar!=null && !(nw.avatar.length<=40000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(nw.avatar))) throw new Error('violates check constraint avatar');
    }
    if (table==='profiles' && nw.diploma_name!=null && (String(nw.diploma_name).length<1||String(nw.diploma_name).length>80)) throw new Error('violates check constraint profiles_diploma_name_check');
    if (table==='profiles' && nw.color_vision!=null && !['protan','deutan','tritan'].includes(nw.color_vision)) throw new Error('violates check constraint profiles_color_vision_check');
    if (table==='profiles' && nw.avatar_lg!=null && !(nw.avatar_lg.length<=160000 && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(nw.avatar_lg))) throw new Error('violates check constraint avatar_lg');
    if (table==='profiles' && nw.avatar_src!=null && !(nw.avatar_src.length<=120000 && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(nw.avatar_src))) throw new Error('violates check constraint avatar_src');
    if (table==='listening_assignments' && !isTeacher()) {
      nw.review_rounds = old.review_rounds; nw.approve_prev = old.approve_prev;
      if (nw.item_id!==old.item_id||nw.student_id!==old.student_id||nw.note!==old.note||nw.due_date!==old.due_date
          ||JSON.stringify(nw.review_notes||{})!==JSON.stringify(old.review_notes||{})||JSON.stringify(nw.review_kinds||{})!==JSON.stringify(old.review_kinds||{})||(nw.redo_count||0)!==(old.redo_count||0)) throw new Error('Solo el profesor puede modificar esos campos');
      // Ya devuelta alguna vez: lo enviado queda fijo; la corrección va en answer_fixes (2026-12-09)
      if ((old.redo_count||0) > 0 || old.teacher_read_at) { nw.answers = old.answers; nw.listened = old.listened; nw.listened_at = old.listened_at; }
      nw.answer_fixes = nw.answer_fixes || {};
      if (JSON.stringify(nw.answer_fixes)!==JSON.stringify(old.answer_fixes||{})) {
        const rc = String(old.redo_count||0), strip = o => JSON.stringify(Object.fromEntries(Object.entries(o||{}).filter(([k])=>k!==rc).sort()));
        const qk=['highlights','likes','dislikes','learned','would_use','would_never_use'];
        const okF = typeof nw.answer_fixes==='object' && Object.entries(nw.answer_fixes).every(([k,v])=>/^[1-9][0-9]?$/.test(k)&&v&&typeof v==='object'&&Object.entries(v).every(([q,t])=>qk.includes(q)&&typeof t==='string'&&t.length<=5000));
        if (!(old.redo_count>0) || old.teacher_read_at || !okF || strip(nw.answer_fixes)!==strip(old.answer_fixes)) throw new Error('Solo puedes escribir la corrección de ahora');
      }
      // Enviar exige las 6 respuestas (2026-12-01); las antiguas enviadas a medias se pueden seguir tocando
      if (nw.listened && !answersFull(nw.answers) && (!old.listened || answersFull(old.answers))) throw new Error('answers_incomplete');
      nw.teacher_read_at = (JSON.stringify(nw.answers)!==JSON.stringify(old.answers)||JSON.stringify(nw.answer_fixes)!==JSON.stringify(old.answer_fixes||{})) ? null : (old.teacher_read_at||null);
      // Corrección pedida: el alumno solo puede darla por enviada, y con todo hecho
      if (!old.redo_at) nw.redo_at=null;
      else if ((nw.redo_at||null)!==old.redo_at) {
        if (nw.redo_at) nw.redo_at=old.redo_at;
        else if (!(nw.listened && answersFull(nw.answers))) throw new Error('redo_incomplete');
        else if (!Object.values(nw.answer_fixes[String(old.redo_count||0)]||{}).some(v=>(v||'').trim())) throw new Error('redo_no_fix');
        else nw.teacher_read_at=null;
      }
    } else if (table==='listening_assignments') { // profesor
      nw.answer_fixes = old.answer_fixes || {}; // las correcciones son del alumno
      // listening_review_rounds: tras qué corrección va cada revisión
      { const rc=old.redo_count||0, was=old.review_rounds||{};
        nw.review_rounds=Object.fromEntries(Object.keys(nw.review_notes||{}).map(k=>[k, was[k] ?? Math.max(k in (old.review_notes||{})||old.redo_at ? rc-1 : rc, 0)])); }
      nw.review_notes = nw.review_notes||{};
      const keyOk=k=>/^(_|highlights|likes|dislikes|learned|would_use|would_never_use)(@([2-9]|[1-9][0-9]))?$/.test(k);
      if (typeof nw.review_notes!=='object'||Object.entries(nw.review_notes).some(([k,v])=>!keyOk(k)||typeof v!=='string'||v.length>2000)) throw new Error('Comentarios de revisión no válidos');
      // Tipo de cada comentario (review_kinds): uno por comentario; al aprobar, 'redo' pasa a 'fixed'
      const kd=nw.review_kinds||{};
      if (typeof kd!=='object'||Object.entries(kd).some(([k,v])=>!keyOk(k)||!['redo','note','fixed'].includes(v))) throw new Error('Comentarios de revisión no válidos');
      nw.review_kinds=Object.fromEntries(Object.keys(nw.review_notes).map(k=>[k, kd[k] || (nw.redo_at ? 'redo' : 'note')]));
      if (nw.teacher_read_at && !old.teacher_read_at) Object.keys(nw.review_kinds).forEach(k=>{ if (nw.review_kinds[k]==='redo') nw.review_kinds[k]='fixed'; });
      // listening_approve_undo: al aprobar se guarda cómo estaba; al deshacer, vuelve a estar igual (sin sumar otra vuelta)
      const undo = old.teacher_read_at && !nw.teacher_read_at && !nw.redo_at, prev = old.approve_prev;
      nw.approve_prev = nw.teacher_read_at ? (old.teacher_read_at ? prev : { redo_at: old.redo_at||null, kinds: {...(old.review_kinds||{})} }) : null;
      if (undo) { Object.keys(nw.review_kinds).forEach(k=>{ if (nw.review_kinds[k]==='fixed' && (!prev || prev.kinds[k]==='redo')) nw.review_kinds[k]='redo'; });
        nw.redo_at = prev && prev.redo_at || null; nw.redo_count=old.redo_count||0; }
      else if (nw.redo_at && !old.redo_at){ nw.teacher_read_at=null; nw.redo_count=(old.redo_count||0)+1; }
      else { if (nw.teacher_read_at && !old.teacher_read_at) nw.redo_at=null; nw.redo_count=old.redo_count||0; }
    }
    if (table==='listening_assignments' && old.redo_at && !nw.redo_at && !nw.teacher_read_at) nw.updated_at=new Date().toISOString();
    if (table==='listening_assignments' && (JSON.stringify(nw.answers)!==JSON.stringify(old.answers)||nw.listened!==old.listened||JSON.stringify(nw.answer_fixes||{})!==JSON.stringify(old.answer_fixes||{}))) nw.updated_at=new Date().toISOString();
    if (table==='listening_assignments') { nw.completed_at = old.completed_at ? old.completed_at : (nw.listened && answersFull(nw.answers) ? new Date().toISOString() : null);
      nw.mult = old.mult || 1;
      nw.points = (nw.redo_at || !nw.completed_at) ? null : (old.points != null ? old.points : pointsCalc(nw)); }
    if (table==='listening_streak_awards' && (nw.student_id!==old.student_id||nw.days!==old.days||nw.reached_at!==old.reached_at)) throw new Error('Solo se puede marcar como vista');
    if (table==='board_posts'){ nw.updated_at=new Date().toISOString(); if(!checks.board_posts(nw)) throw new Error('new row for relation "board_posts" violates check constraint'); }
    if (table==='feed_posts'){ // feed_posts_guard: solo cambian texto y enlace; edited_at lo pone la base de datos
      nw.id=old.id; nw.author_id=old.author_id; nw.created_at=old.created_at;
      nw.video_expires_at=old.video_expires_at??null; if(nw.video!=null) nw.video=old.video??null; // el vídeo solo se puede quitar
      nw.video_poster=old.video_poster??null; // la portada del vídeo caducado solo la pone media_expire
      nw.edited_at=(nw.body!==old.body||nw.link_url!==old.link_url||JSON.stringify(nw.photos||[])!==JSON.stringify(old.photos||[]))?new Date().toISOString():(old.edited_at||null);
      if(!checks.feed_posts(nw)) throw new Error('new row for relation "feed_posts" violates check constraint');
    }
    if (table==='classmates'){
      if (nw.requester_id!==old.requester_id||nw.addressee_id!==old.addressee_id||old.status!=='pending'||nw.status!=='accepted') throw new Error('Solo se puede aceptar una solicitud pendiente');
      nw.accepted_at=new Date().toISOString();
    }
    if ((table==='listening_folders'||table==='listening_genres'||table==='listening_items') && !checks[table](nw)) throw new Error('duplicate key value violates unique constraint (o check)');
    if (table==='homework_tasks' && !isTeacher() && (nw.title!==old.title||nw.details!==old.details||nw.due_date!==old.due_date||nw.student_id!==old.student_id||(nw.goal_id||null)!==(old.goal_id||null))) throw new Error('Solo puedes marcar tus deberes como practicados');
    if (table==='homework_tasks' && nw.goal_id && nw.goal_id!==old.goal_id && !DB.goals_items.some(g=>g.id===nw.goal_id&&(!g.student_id||g.student_id===nw.student_id))) throw new Error('Ese objetivo no es de este alumno');
  }
  function q(table){
    const st={op:'select',filters:[],order:null,payload:null,embed:false,single:false,maybe:false,opts:null,lim:null};
    const b={
      select(cols){ if(cols&&cols.includes('item:listening_items(*)')) st.embed=true; st.sel=true; return b; },
      eq(k,v){ st.filters.push(r=>r[k]===v); return b; },
      gte(k,v){ st.filters.push(r=>r[k]!=null && r[k]>=v); return b; },
      lte(k,v){ st.filters.push(r=>r[k]!=null && r[k]<=v); return b; },
      is(k,v){ st.filters.push(r=>(r[k]??null)===v); return b; },
      in(k,arr){ st.filters.push(r=>arr.includes(r[k])); return b; },
      order(k,o){ st.order=[k,!o||o.ascending!==false]; return b; },
      limit(n){ st.lim=n; return b; },
      range(a,z){ st.rng=[a,z]; return b; },
      update(p){ st.op='update'; st.payload=p; st.sel=false; return b; },
      insert(p){ st.op='insert'; st.payload=p; st.sel=false; return b; },
      upsert(p,o){ st.op='upsert'; st.payload=p; st.opts=o||{}; st.sel=false; return b; },
      delete(){ st.op='delete'; return b; },
      single(){ st.single=true; return b; },
      maybeSingle(){ st.maybe=true; return b; },
      then(res,rej){ return Promise.resolve().then(run).then(res,rej); }
    };
    function match(r){ return st.filters.every(f=>f(r)); }
    function finish(rows,error){
      if(error) return {data:null,error:{message:error}};
      let out=rows.map(r=>({...r}));
      if(st.embed) out=out.map(r=>({...r,item:(DB.listening_items.find(i=>i.id===r.item_id && canRead.listening_items(i))||null)}));
      if(st.single) return out.length===1?{data:out[0],error:null}:{data:null,error:{message:'JSON object requested, multiple (or no) rows returned'}};
      if(st.maybe) return {data:out[0]||null,error:null};
      return {data:out,error:null};
    }
    function run(){
      if(!me) return {data:null,error:{message:'No autenticado'}};
      if(!DB[table]) return {data:null,error:{message:`relation "public.${table}" does not exist`}};
      if(st.op==='select'){
        let rows=DB[table].filter(canRead[table]).filter(match);
        if(st.order) rows.sort((a,b)=>(a[st.order[0]]>b[st.order[0]]?1:-1)*(st.order[1]?1:-1));
        if(st.lim) rows=rows.slice(0,st.lim);
        if(st.rng) rows=rows.slice(st.rng[0],st.rng[1]+1);
        return finish(rows);
      }
      if(st.op==='update'){
        const rows=DB[table].filter(canRead[table]).filter(match).filter(r=>canWriteRow[table]('update',r));
        try{ const done=rows.map(r=>{ const nw={...r,...st.payload}; guard(table,r,nw); return [r,nw]; }); done.forEach(([r,nw])=>{ const was=r.status, oldBody=r.body, wasRead=r.teacher_read_at, wasRedo=r.redo_at||null, wasDone=r.completed_at, oldNotes=JSON.stringify(r.review_notes||{}); Object.assign(r,nw); emit(table,'UPDATE',r);
          if(table==='feed_posts' && r.body!==oldBody){ const before=mentionIds(oldBody); mentionIds(r.body).filter(u=>!before.includes(u)&&DB.profiles.some(p=>p.id===u&&p.approved)&&!blockedBy(u,r.author_id)).forEach(u=>notify(u,'mention_feed',r.author_id,r.id,mentionPlain(r.body).slice(0,120))); }
          if(table==='listening_assignments' && isTeacher()) reviewNotify(r,wasRead,wasRedo,oldNotes);
          if(table==='listening_assignments' && !nw.redo_at && wasRedo && me===r.student_id) DB.profiles.filter(p=>p.role==='teacher').forEach(t=>notify(t.id,'listening_resubmit',me,r.item_id,(DB.listening_items.find(i=>i.id===r.item_id)||{}).title));
          if(table==='listening_assignments' && r.completed_at && !wasDone) rankNotify(r);
          if(table==='classmates' && was==='pending' && r.status==='accepted') notify(r.requester_id,'classmate_accept',r.addressee_id,r.addressee_id,null);
          if(table==='payments_records') paySync(r.student_id); }); }catch(e){ return finish([],e.message); }
        return st.sel?finish(rows):{data:null,error:null};
      }
      if(st.op==='insert'||st.op==='upsert'){
        const arr=[].concat(st.payload); const made=[];
        for(const x of arr){
          const row={id:pk[table]?undefined:uid('n'),created_at:new Date().toISOString(),assigned_at:new Date().toISOString(),listened:false,answers:{},...x};
          if(table==='board_reads') row.read_at=new Date().toISOString();
          if(table==='board_posts'){ row.pinned=!!row.pinned; row.updated_at=row.created_at; }
          if(table==='moderation_reports') row.resolved=false;
          if(table==='classmates'){ row.status=row.status||'pending'; row.accepted_at=row.accepted_at||null;
            if(mateBetween(row.requester_id,row.addressee_id)) return finish([],'duplicate key value violates unique constraint "classmates_pair_uq"'); }
          if(table==='goals_stages'){ row.block=row.block||'guitar'; }
          if(table==='goals_items'){ row.student_id=row.student_id||null; row.stage=row.stage||null; row.details=row.details||null; row.sort=row.sort||0; }
          if(table==='goals_done'){ row.done_at=row.done_at||new Date().toISOString(); row.seen_at=null; if(DB.goals_done.some(e=>e.goal_id===row.goal_id&&e.student_id===row.student_id)) return finish([],'duplicate key value violates unique constraint'); }
          if(table==='homework_tasks'){ row.created_by=row.created_by||me; row.done_at=row.done_at||null; row.due_date=row.due_date||null; row.details=row.details||null; row.goal_id=row.goal_id||null;
            if(row.goal_id && !DB.goals_items.some(g=>g.id===row.goal_id&&(!g.student_id||g.student_id===row.student_id))) return finish([],'Ese objetivo no es de este alumno'); }
          if(table==='listening_assignments'){ row.completed_at=null; row.points=null; row.mult=1; }
          if(table==='payments_records'){ row.paid_on=row.paid_on||new Date().toISOString().slice(0,10); if(row.classes===undefined) row.classes=null; }
          if(table==='blocked_emails'){ row.pattern = row.kind==='email' ? emailNorm(row.pattern) : String(row.pattern||'').trim().toLowerCase().replace(/^@+/,''); // blocked_emails_norm_trg
            if(DB.blocked_emails.some(e=>e.kind===row.kind&&e.pattern===row.pattern)) return finish([],'duplicate key value violates unique constraint "blocked_emails_kind_pattern_key"'); }
          if(table==='stories'){ row.created_at=new Date().toISOString(); row.expires_at=new Date(Date.now()+86400000).toISOString(); row.video=row.video||null; row.photo=row.photo||null; row.overlay=row.overlay||{}; } // stories_ins
          if(table==='feed_posts'){ row.video_poster=null; if(!row.video){ row.video=null; row.video_expires_at=null; } else { let d=Math.round((new Date(row.video_expires_at||Date.now())-Date.now())/86400000); if(![1,3,7].includes(d)) d=1; row.video_expires_at=new Date(Date.now()+d*86400000).toISOString(); } } // feed_posts_video_ins
          if(table==='dm_messages' && row.story_id===undefined) row.story_id=null;
          if(table==='dm_messages') row.reply_to = row.reply_to && DB.dm_messages.some(m=>m.id===row.reply_to && [m.sender_id,m.recipient_id].sort().join()===[row.sender_id,row.recipient_id].sort().join()) ? row.reply_to : null; // dm_messages_reply_check
          if(PHOTO_MAX[table] && row.photos===undefined) row.photos=[]; // default '[]' de la columna
          if(pk[table]) delete row.id;
          if(table!=='listening_assignments'){ delete row.assigned_at; delete row.listened; delete row.answers; }
          if(checks[table] && !checks[table](row)) return finish([], 'new row for relation "'+table+'" violates check constraint');
          if(!canInsert[table](row)) return finish([], 'new row violates row-level security policy for table "'+table+'"');
          if(pk[table] && DB[table].some(e=>pk[table].every(k=>e[k]===row[k]))){ if(st.op==='upsert'&&st.opts.ignoreDuplicates) continue;
            if(st.op==='upsert'){ const e=DB[table].find(e=>pk[table].every(k=>e[k]===row[k])); const changed=e.emoji!==x.emoji; if(table==='story_reactions'&&!canWriteRow[table]('update',e)) return finish([],'new row violates row-level security policy'); if(table==='story_reactions'&&changed){ Object.assign(e,x); made.push(e); emit(table,'UPDATE',e); notifyFor(table,e); continue; } Object.assign(e,x); made.push(e); emit(table,'UPDATE',e); if((table==='listening_answer_reactions'||table==='listening_fix_reactions')&&changed) feedbackNotify(e.assignment_id,e.user_id); if(table==='listening_note_reactions'&&changed) noteRxNotify(e); continue; }
            return finish([],'duplicate key value violates unique constraint'); }
          if(table==='moderation_reports' && DB[table].some(e=>e.reporter_id===row.reporter_id&&e.target_type===row.target_type&&e.target_id===row.target_id)) return finish([],'duplicate key value violates unique constraint');
          if(table==='listening_assignments' && DB[table].some(e=>e.item_id===row.item_id&&e.student_id===row.student_id)) return finish([],'duplicate key value');
          DB[table].push(row); made.push(row); emit(table,'INSERT',row); if(table!=='listening_assignments') notifyFor(table,row);
          if(table==='payments_records') paySync(row.student_id);
        }
        if(table==='listening_assignments') notifyAssignments(made); // trigger por sentencia: un aviso por alumno
        return st.sel?finish(made):{data:null,error:null};
      }
      if(st.op==='delete'){
        const rows=DB[table].filter(canRead[table]).filter(match).filter(r=>canWriteRow[table]('delete',r));
        removeRows(table,r=>rows.includes(r));
        if(table==='payments_records') [...new Set(rows.map(r=>r.student_id))].forEach(paySync);
        cascade(table,rows);
        return {data:null,error:null};
      }
    }
    return b;
  }
  const rpc = (name,args) => Promise.resolve().then(()=>{
    // email_wait_seconds la puede llamar cualquiera (también sin sesión): solo devuelve un número
    if(name==='email_wait_seconds') return window.__EMAIL_WAIT===undefined?{data:0,error:null}:(window.__EMAIL_WAIT===null?{data:null,error:{message:'function public.email_wait_seconds() does not exist'}}:{data:window.__EMAIL_WAIT,error:null});
    if(name==='contact_send'){ // pública: contacto desde la presentación (sin sesión)
      if((args.p_hp||'')!=='') return {data:true,error:null};
      DB.contact_messages=DB.contact_messages||[];
      const c=String(args.p_contact||'').trim().toLowerCase();
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return {data:null,error:{message:'new row for relation "contact_messages" violates check constraint "contact_messages_contact_check"'}};
      if(DB.contact_messages.filter(m=>m.contact===c).length>=3) return {data:null,error:{message:'contact_limit'}};
      const row={id:'cm'+(DB.contact_messages.length+1),name:String(args.p_name).trim(),contact:c,body:String(args.p_body).trim(),created_at:new Date().toISOString(),handled_at:null};
      DB.contact_messages.push(row); DB.profiles.filter(x=>x.role==='teacher').forEach(x=>notify(x.id,'contact',null,row.id,row.name.slice(0,60)));
      return {data:true,error:null}; }
    if(name==='teacher_avatar'){ const t=DB.profiles.find(p=>p.role==='teacher'&&p.avatar); return {data:t?t.avatar:null,error:null}; } // pública: solo la foto del profesor
    if(!me) return {data:null,error:{message:'No autenticado'}};
    if(name==='get_my_profile'){ // tu perfil sin las copias grandes de la foto (arranque rápido, 2026-12-18)
      const pr=DB.profiles.find(p=>p.id===me); if(!pr) return {data:null,error:null};
      const {avatar_src,avatar_lg,...lite}=JSON.parse(JSON.stringify(pr)); return {data:{...lite,has_avatar_src:!!avatar_src},error:null}; }
    if(name==='listening_catalog_points') return {data: isApproved()?catPts():null, error:null};
    if(name==='get_listening_badge'){ // v4: puntos, récord y nivel de llama (0-3), nunca los días de hoy
      if(!isApproved()) return {data:[],error:null};
      if(args.p_user!==me && !isTeacher() && !canSeeProfile(args.p_user)) return {data:[],error:null};
      const as=DB.listening_assignments.filter(a=>a.student_id===args.p_user);
      const rows=as.filter(a=>a.assigned_at).map(a=>({from:dk(a.assigned_at),done:a.completed_at?dk(a.completed_at):null}));
      let best=0; if(rows.length){ const today=dk(new Date()); let d=rows.reduce((m,r)=>r.from<m?r.from:m,today),cur=0; for(;d<=today;d=dAdd(d,1)){ if(rows.some(r=>r.done===d)){cur++;best=Math.max(best,cur);} else if(d<today&&rows.some(r=>r.from<d&&(!r.done||r.done>=d))) cur=0; } }
      const cur=streakCur(args.p_user);
      return {data:[{points:as.reduce((t,a)=>t+(a.points||0),0),best_days:best,flame:cur>=30?3:cur>=14?2:cur>=7?1:0}],error:null}; }
    if(name==='get_listening_rank'){ // público: puntos y récord de racha, a quien puede ver ese perfil
      if(!isApproved()) return {data:[],error:null};
      if(args.p_user!==me && !isTeacher() && !canSeeProfile(args.p_user)) return {data:[],error:null};
      const as=DB.listening_assignments.filter(a=>a.student_id===args.p_user);
      const rows=as.filter(a=>a.assigned_at).map(a=>({from:dk(a.assigned_at),done:a.completed_at?dk(a.completed_at):null}));
      let best=0; if(rows.length){ const today=dk(new Date()); let d=rows.reduce((m,r)=>r.from<m?r.from:m,today),cur=0; for(;d<=today;d=dAdd(d,1)){ if(rows.some(r=>r.done===d)){cur++;best=Math.max(best,cur);} else if(d<today&&rows.some(r=>r.from<d&&(!r.done||r.done>=d))) cur=0; } }
      return {data:[{points:as.reduce((t,a)=>t+(a.points||0),0),best_days:best}],error:null}; }
    if(name==='get_dm_contacts') return {data: DB.profiles.filter(p=>p.approved && canDm(me,p.id) && canSeeProfile(p.id)).map(p=>p.id), error:null};
    if(name==='can_dm') return {data: (args.a===me||args.b===me) && canDm(args.a,args.b), error:null}; // solo responde a los implicados
    if(name==='presence_touch'){ // última entrada + zona horaria; marca leídos los recordatorios nudge_*
      if(!me) return {data:null,error:null}; window.__presence=window.__presence||{}; window.__presence[me]={at:new Date().toISOString(),tz:args.p_tz||'Europe/Madrid'};
      (DB.notifications||[]).forEach(n=>{ if(n.user_id===me&&/^nudge_/.test(n.kind)&&!n.read_at) n.read_at=new Date().toISOString(); });
      return {data:null,error:null}; }
    if(name==='get_push_status'){ // solo el profesor; cuántos dispositivos por persona, nunca las claves
      if(!isTeacher()) return {data:[],error:null};
      const c={}; (DB.push_subscriptions||[]).forEach(x=>{ c[x.user_id]=(c[x.user_id]||0)+1; });
      return {data:Object.keys(c).map(k=>({user_id:k,devices:c[k],last_at:null})),error:null}; }
    if(name==='video_quota'){ if(!isApproved()) return {data:null,error:null}; const lim=window.__VIDEO_BUDGET||3*1073741824; const m=new Date().toISOString().slice(0,7);
      const used=DB.video_plays.filter(x=>x.played_on.slice(0,7)===m).reduce((a,x)=>a+x.bytes,0); return {data:{used,limit:lim,paused:used>=lim},error:null}; }
    if(name==='video_play'){ if(!isApproved()) return {data:null,error:null}; const t=args.p_kind==='story'?DB.stories.find(x=>x.id===args.p_row&&(storyAlive(x)||isTeacher())):DB.feed_posts.find(x=>x.id===args.p_row&&x.video&&(new Date(x.video_expires_at)>Date.now()||isTeacher()));
      if(!t||!t.video) return {data:null,error:null}; const f=STORE[args.p_kind+'/'+t.author_id+'/'+t.id+'/'+t.video.k+'.mp4']; if(!f) return {data:null,error:null};
      const day=new Date().toISOString().slice(0,10); if(!DB.video_plays.some(x=>x.video_key===t.video.k&&x.user_id===me&&x.played_on===day)) DB.video_plays.push({video_key:t.video.k,user_id:me,played_on:day,bytes:f.size}); return {data:null,error:null}; }
    if(name==='dm_ok') return {data:null, error:{message:'permission denied for function dm_ok'}};
    if(name==='get_profile'){ const p=prof(args.p_id); if(!p||!p.approved||!isApproved()||!canSeeProfile(p.id)) return {data:[],error:null};
      return {data:[{id:p.id,public_name:(p.nickname&&p.nickname.trim())||p.display_name,avatar:p.avatar||null,role:p.role,bio:p.bio||null,instrument:p.instrument||null,level:p.level||null,favorites:p.favorites||null,learning:p.learning||null,gear:p.gear||null,can_message:canDm(me,p.id)}],error:null}; }
    if(name==='get_avatar_large'){ const p=prof(args.p_id); if(!p||!p.approved||!isApproved()||!canSeeProfile(p.id)) return {data:null,error:null};
      return {data:p.avatar_lg||p.avatar||null,error:null}; }
    if(name!=='get_directory') return {data:null,error:{message:'function public.'+name+' does not exist'}};
    const rows = isApproved()? DB.profiles.filter(p=>p.approved && canSeeProfile(p.id)).map(p=>({id:p.id,public_name:(p.nickname&&p.nickname.trim())||p.display_name,avatar:p.avatar||null,role:p.role})) : [];
    return {data:rows,error:null};
  });

  // ---- Almacén de fotos "media" (imita las políticas de storage.objects del SQL) ----
  // Ruta: <tipo>/<autor>/<fila>/<clave>(_t).jpg. En las pruebas los ids son cortos (s1, f1…), no uuid.
  const STORE = window.__STORAGE = {}; // ruta -> { blob, owner, created_at }
  const PH_RE = /^(feed|board|fcomment|lcomment|dm|story|fvideo)\/([0-9a-z_-]+)\/([0-9a-z_-]+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(_t\.jpg|\.jpg|\.mp4)$/;
  const phParse = name => { const m=String(name).match(PH_RE); if(!m) return null; return (m[1]==='story' ? ['_t.jpg','.jpg','.mp4'] : m[1]==='fvideo' ? ['_t.jpg','.mp4'] : ['_t.jpg','.jpg']).includes(m[5]) ? m : null; }; // media_parse
  const PH_T = { feed:['feed_posts','author_id'], board:['board_posts','author_id'], fcomment:['feed_comments','author_id'], lcomment:['listening_comments','author_id'], dm:['dm_messages','sender_id'] };
  function mediaVisible(name){ // media_visible: lo tuyo siempre; lo demás, si puedes ver la fila y la fila tiene esa foto
    const m=phParse(name); if(!m||!me) return false;
    if(m[2]===me) return true;
    if(m[1]==='story') return DB.stories.some(r=>r.id===m[3] && r.author_id===m[2] && storyVisible(r) && (r.video||r.photo).k===m[4]);
    if(m[1]==='fvideo') return DB.feed_posts.some(r=>r.id===m[3] && r.author_id===m[2] && canRead.feed_posts(r) && ((r.video && r.video.k===m[4] && (m[5]==='_t.jpg' || new Date(r.video_expires_at)>Date.now() || (isTeacher() && openReport('feed_post', r.id)))) || (m[5]==='_t.jpg' && r.video_poster && r.video_poster.k===m[4])));
    const [t,f]=PH_T[m[1]];
    return DB[t].some(r=>r.id===m[3] && r[f]===m[2] && canRead[t](r) && (r.photos||[]).some(p=>p.k===m[4]));
  }
  const videoUsed = () => { const m=new Date().toISOString().slice(0,7); return DB.video_plays.filter(x=>x.played_on.slice(0,7)===m).reduce((a,x)=>a+x.bytes,0); };
  const mediaCanUpload = name => { const m=phParse(name); return !!m && m[2]===me && isApproved() && (m[1]!=='board' || isTeacher()) && (m[5]!=='.mp4' || videoUsed() < (window.__VIDEO_BUDGET||3*1073741824)); };
  window.__mediaVisible = mediaVisible;
  // Para las pruebas de privacidad: ¿qué vería otra persona? (cambia la sesión solo durante fn)
  window.__asUser = (id, fn) => { const prev = me; me = id; try { return fn(); } finally { me = prev; } };
  const storage = { from(bucket){ return {
    upload: async (path, blob, opts={}) => {
      if(!me) return {data:null,error:{message:'No autenticado',statusCode:'401'}};
      if(bucket!=='media' && bucket!=='video') return {data:null,error:{message:'Bucket not found',statusCode:'404'}};
      if(!mediaCanUpload(path) || !String(path).endsWith(bucket==='video'?'.mp4':'.jpg')) return {data:null,error:{message:'new row violates row-level security policy',statusCode:'403'}};
      if(opts.contentType!==(bucket==='video'?'video/mp4':'image/jpeg')) return {data:null,error:{message:'mime type not supported',statusCode:'415'}};
      if(!blob || blob.size>(bucket==='video'?36700160:2097152)) return {data:null,error:{message:'The object exceeded the maximum allowed size',statusCode:'413'}};
      if(STORE[path] && !opts.upsert) return {data:null,error:{message:'The resource already exists',statusCode:'409'}};
      STORE[path]={blob,owner:me,bucket,created_at:new Date().toISOString(),size:blob.size};
      return {data:{path},error:null};
    },
    createSignedUrl: async (path, secs) => (STORE[path] && STORE[path].bucket===bucket && mediaVisible(path)) ? {data:{signedUrl:URL.createObjectURL(STORE[path].blob)},error:null} : {data:null,error:{message:'Object not found',statusCode:'404'}},
    download: async path => (STORE[path] && STORE[path].bucket===bucket && bucket==='media' && mediaVisible(path)) ? {data:STORE[path].blob,error:null} : {data:null,error:{message:'Object not found',statusCode:'404'}},
    remove: async paths => { // media_delete: cada cual lo suyo
      const gone=[]; (paths||[]).forEach(p=>{ if(STORE[p] && STORE[p].bucket===bucket && p.split('/')[1]===me){ delete STORE[p]; gone.push({name:p}); } });
      return {data:gone,error:null};
    }
  }; } };

  window.supabase={createClient(){ return {
    from:q, rpc, storage,
    functions:{ invoke: async (name,{body}={})=>{ // Edge Functions simuladas
      if(name!=='delete-account') return {data:null,error:{message:'Function not found'}};
      // account_delete_check
      const target=(body&&body.user_id)||me, r=DB.profiles.find(p=>p.id===target);
      const fail=m=>({data:null,error:{message:'Edge Function returned a non-2xx status code',context:{json:async()=>({error:m})}}});
      if(!me) return fail('No autorizado'); if(!r) return fail('Esa cuenta no existe');
      if(r.role!=='student') return fail('La cuenta del profesor no se borra desde la app');
      if(target!==me && !(isTeacher() && (r.archived_at || !r.approved))) return fail('Solo se puede borrar a un alumno archivado o pendiente de aprobar');
      // profiles_deleted_notify + borrado en cascada
      if(r.approved && !r.archived_at) DB.profiles.filter(p=>p.role==='teacher'&&p.approved).forEach(t=>DB.notifications.push({id:'n'+Math.random().toString(36).slice(2),user_id:t.id,kind:'account_deleted',actor_id:null,target_id:null,extra:r.display_name,created_at:new Date().toISOString(),read_at:null}));
      const F=['author_id','user_id','student_id','sender_id','recipient_id','reporter_id','blocker_id','blocked_id','requester_id','addressee_id','actor_id'];
      Object.keys(DB).forEach(t=>{ if(Array.isArray(DB[t])) DB[t]=DB[t].filter(x=>t==='profiles'?x.id!==target:!F.some(f=>x[f]===target)); });
      return {data:{ok:true},error:null};
    }},
    channel(){ const ch={handlers:[], on(type,f,cb){ ch.handlers.push({table:f.table,cb}); return ch; }, subscribe(cb){ channels.push(ch); setTimeout(()=>cb&&cb('SUBSCRIBED'),0); return ch; }}; return ch; },
    removeChannel(ch){ const i=channels.indexOf(ch); if(i>=0) channels.splice(i,1); },
    auth:{
      getSession: async()=>({data:{session: me?{user:{id:me}}:null}}),
      onAuthStateChange(cb){ listeners.push(cb); return {data:{subscription:{}}}; },
      signOut: async()=>{ me=null; listeners.forEach(cb=>cb('SIGNED_OUT',null)); return {error:null}; },
      signInWithPassword: async()=>({error:null}),
      signUp: async(x)=>(x && emailBlocked(x.email) ? {data:{user:null,session:null},error:{code:'unexpected_failure',status:500,message:'Database error saving new user'}} : window.__EMAIL_LIMITED?{data:{session:null,user:null},error:{code:'over_email_send_rate_limit',status:429,message:'email rate limit exceeded'}}:{data:{session:null},error:null}),
      updateUser: async(x)=>{ window.__lastPassword=x.password; return {error:null}; },
      resetPasswordForEmail: async()=>(window.__EMAIL_LIMITED?{data:null,error:{code:'over_email_send_rate_limit',status:429,message:'email rate limit exceeded'}}:{error:null})
    }
  };}};
})();
