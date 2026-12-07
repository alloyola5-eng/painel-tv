import { h, render } from 'https://esm.sh/preact@10.24.3'
import { useState, useEffect, useCallback } from 'https://esm.sh/preact@10.24.3/hooks'
import htm from 'https://esm.sh/htm@3.1.1'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4'

const html = htm.bind(h)
const CFG = window.TV_PANEL || {}
const sb = createClient(CFG.URL, CFG.KEY)

const isOnline = t => !!t && Date.now() - new Date(t).getTime() < 120000
const fmtDate = d => (d ? new Date(d).toLocaleString('pt-BR') : '—')
const fmtDur = s => { s = Number(s) || 0; const hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return hh ? `${hh}h ${m}min` : m ? `${m}min` : `${Math.round(s)}s` }

const Notice = ({ m }) => (m ? html`<p class=${'notice ' + (m.type === 'ok' ? 'ok' : 'err')} role="status">${m.text}</p>` : null)
const Stat = ({ label, value }) => html`<div class="card stat"><small>${label}</small><b>${value}</b></div>`

function useHash() {
  const [r, setR] = useState(location.hash.slice(1) || '/')
  useEffect(() => { const f = () => setR(location.hash.slice(1) || '/'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}

// ---------- login / cadastro ----------
function AuthScreen() {
  const [mode, setMode] = useState('login')
  const [f, setF] = useState({ full_name: '', org_name: '', email: '', password: '' })
  const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  async function submit(e) {
    e.preventDefault(); setMsg(null)
    if (mode === 'signup' && f.password.length < 8) return setMsg({ type: 'err', text: 'A senha deve ter pelo menos 8 caracteres.' })
    setBusy(true)
    if (mode === 'login') {
      const { error } = await sb.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
      if (error) setMsg({ type: 'err', text: 'E-mail ou senha inválidos (ou e-mail ainda não confirmado).' })
    } else {
      const { data, error } = await sb.auth.signUp({ email: f.email.trim(), password: f.password, options: { data: { full_name: f.full_name, org_name: f.org_name } } })
      if (error) setMsg({ type: 'err', text: error.message })
      else if (!data.session) setMsg({ type: 'ok', text: 'Conta criada! Confirme o e-mail recebido e depois entre.' })
    }
    setBusy(false)
  }
  return html`<div class="center"><div class="card auth">
    <div style="text-align:center;margin-bottom:12px"><b style="color:var(--br);font-size:22px">▣ TV Indoor</b><div class="mut">${mode === 'login' ? 'Entrar no painel' : 'Criar conta'}</div></div>
    <${Notice} m=${msg} />
    <form onSubmit=${submit}>
      ${mode === 'signup' && html`<input placeholder="Seu nome" required value=${f.full_name} onInput=${set('full_name')} /><input placeholder="Nome da empresa" required value=${f.org_name} onInput=${set('org_name')} />`}
      <input type="email" placeholder="E-mail" required value=${f.email} onInput=${set('email')} />
      <input type="password" placeholder=${mode === 'signup' ? 'Senha (mín. 8 caracteres)' : 'Senha'} required value=${f.password} onInput=${set('password')} />
      <button style="width:100%" disabled=${busy}>${busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
    </form>
    <p class="mut" style="text-align:center">${mode === 'login' ? 'Sem conta? ' : 'Já tem conta? '}<button class="link" onClick=${() => { setMode(mode === 'login' ? 'signup' : 'login'); setMsg(null) }}>${mode === 'login' ? 'Criar conta' : 'Entrar'}</button></p>
  </div></div>`
}

// ---------- estrutura ----------
function Layout({ profile, route, children }) {
  const links = [['/', 'Dashboard'], ['/telas', 'Telas']]
  return html`<header><b>▣ TV Indoor</b>
    <nav>${links.map(([to, t]) => html`<a href=${'#' + to} class=${(to === '/' ? route === '/' : route.startsWith(to)) ? 'on' : ''}>${t}</a>`)}</nav>
    <span class="mut">${profile.full_name || ''} · ${profile.role} · <button class="link" onClick=${() => sb.auth.signOut()}>Sair</button></span></header>
    <main>${children}</main>`
}

// ---------- dashboard ----------
function Dashboard() {
  const [st, setSt] = useState(null); const [alerts, setAlerts] = useState([]); const [events, setEvents] = useState([]); const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const [s, off, ev] = await Promise.all([
      sb.rpc('dashboard_stats'),
      sb.from('screens').select('name, last_seen_at').not('paired_at', 'is', null),
      sb.from('play_events').select('started_at, played_seconds, media:media(name), screen:screens(name)').neq('status', 'error').order('started_at', { ascending: false }).limit(8),
    ])
    const e = s.error || off.error || ev.error; if (e) setErr(e.message)
    setSt(s.data); setEvents(ev.data || [])
    setAlerts((off.data || []).filter(x => !isOnline(x.last_seen_at)).map(x => `${x.name} está offline (última comunicação: ${fmtDate(x.last_seen_at)})`))
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  if (!st && !err) return html`<p class="mut">Carregando…</p>`
  const total = st?.screens_total ?? 0, on = st?.screens_online ?? 0
  return html`<h1>Dashboard</h1>
    ${err && html`<${Notice} m=${{ type: 'err', text: 'Erro: ' + err }} />`}
    <div class="grid g4">
      <${Stat} label="Telas" value=${total} /><${Stat} label="Online" value=${on} /><${Stat} label="Offline" value=${total - on} /><${Stat} label="Mídias" value=${st?.media_total ?? 0} />
      <${Stat} label="Campanhas em execução" value=${st?.campaigns_running ?? 0} /><${Stat} label="Reproduções" value=${st?.plays_total ?? 0} /><${Stat} label="Tempo exibido" value=${fmtDur(st?.seconds_total)} />
    </div>
    <div class="grid g2" style="margin-top:12px">
      <div class="card"><h2>Alertas de dispositivos</h2>${alerts.length ? html`<ul>${alerts.map(a => html`<li style="color:var(--er)">⚠ ${a}</li>`)}</ul>` : html`<span class="mut">Nenhum alerta.</span>`}</div>
      <div class="card"><h2>Últimas reproduções</h2>${events.length ? html`<ul>${events.map(e => html`<li>${e.media?.name} · ${e.screen?.name} · ${Math.round(e.played_seconds)}s <span class="mut">(${fmtDate(e.started_at)})</span></li>`)}</ul>` : html`<span class="mut">Sem eventos ainda. Aparecem quando um player reproduz mídias.</span>`}</div>
    </div>`
}

// ---------- telas e pareamento ----------
function Screens({ ctx }) {
  const { profile, canWrite } = ctx
  const [screens, setScreens] = useState([]); const [locs, setLocs] = useState([]); const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null); const [name, setName] = useState(''); const [locId, setLocId] = useState(''); const [newLoc, setNewLoc] = useState('')
  const [pairFor, setPairFor] = useState(null); const [code, setCode] = useState(''); const [, tick] = useState(0)

  const load = useCallback(async () => {
    const [s, l] = await Promise.all([
      sb.from('screens').select('id, name, link_code, player_version, last_seen_at, paired_at, paused, location:locations(name), schedules(active, playlist:playlists(name))').order('created_at', { ascending: false }),
      sb.from('locations').select('id, name').order('name'),
    ])
    if (s.error || l.error) setMsg({ type: 'err', text: (s.error || l.error).message })
    setScreens(s.data || []); setLocs(l.data || []); setLoading(false)
  }, [])
  useEffect(() => { load(); const t = setInterval(() => { tick(n => n + 1); load() }, 20000); return () => clearInterval(t) }, [load])

  async function addLoc(e) { e.preventDefault(); if (!newLoc.trim()) return
    const { error } = await sb.from('locations').insert({ org_id: profile.org_id, name: newLoc.trim() })
    if (error) return setMsg({ type: 'err', text: error.message }); setNewLoc(''); setMsg({ type: 'ok', text: 'Local cadastrado.' }); load() }
  async function addScreen(e) { e.preventDefault()
    if (!name.trim()) return setMsg({ type: 'err', text: 'Informe o nome da tela.' })
    const { error } = await sb.from('screens').insert({ org_id: profile.org_id, name: name.trim(), location_id: locId || null })
    if (error) return setMsg({ type: 'err', text: error.message }); setName(''); setMsg({ type: 'ok', text: 'Tela cadastrada. Agora vincule o player.' }); load() }
  async function pair(e) { e.preventDefault()
    if (!/^\d{6}$/.test(code)) return setMsg({ type: 'err', text: 'Digite o código de 6 dígitos exibido na TV.' })
    const { data, error } = await sb.rpc('claim_pairing_code', { p_code: code, p_screen_id: pairFor })
    if (error) return setMsg({ type: 'err', text: error.message })
    if (data === 'locked') return setMsg({ type: 'err', text: 'Muitas tentativas incorretas. Aguarde 10 minutos.' })
    if (data !== 'ok') return setMsg({ type: 'err', text: 'Código inválido ou expirado. Confira o código exibido na TV.' })
    setPairFor(null); setCode(''); setMsg({ type: 'ok', text: 'Código aceito! O player será vinculado em instantes.' }); load() }
  async function remove(s) {
    if (!confirm(`Excluir a tela "${s.name}"? O histórico de reproduções dela também será removido.`)) return
    const { error } = await sb.from('screens').delete().eq('id', s.id)
    setMsg(error ? { type: 'err', text: error.message } : { type: 'ok', text: 'Tela excluída.' }); load() }

  return html`<h1>Telas</h1><${Notice} m=${msg} />
    ${canWrite && html`<div class="grid g2" style="margin-bottom:16px">
      <div class="card"><h2>Novo local</h2><form class="row" onSubmit=${addLoc}><input placeholder="Ex.: Recepção Matriz" value=${newLoc} onInput=${e => setNewLoc(e.target.value)} /><button>Salvar</button></form></div>
      <div class="card"><h2>Nova tela</h2><form onSubmit=${addScreen}><input placeholder="Nome da tela" value=${name} onInput=${e => setName(e.target.value)} />
        <select value=${locId} onChange=${e => setLocId(e.target.value)}><option value="">Sem local</option>${locs.map(l => html`<option value=${l.id}>${l.name}</option>`)}</select><button style="width:100%">Cadastrar tela</button></form></div></div>`}
    ${loading ? html`<p class="mut">Carregando…</p>` : !screens.length ? html`<p class="mut">Nenhuma tela cadastrada ainda.</p>` : html`<div class="grid g2">${screens.map(s => {
      const on = isOnline(s.last_seen_at); const pl = (s.schedules || []).filter(x => x.active).map(x => x.playlist?.name).filter(Boolean).join(', ')
      return html`<div class="card"><div class="top"><div><b>${s.name}</b><div class="mut">${s.location?.name || 'Sem local'} · ID ${s.link_code}</div></div>
        <span class=${'badge ' + (!s.paired_at ? 'b-wait' : on ? 'b-on' : 'b-off')}>${!s.paired_at ? 'Aguardando vínculo' : on ? 'Online' : 'Offline'}</span></div>
        <div class="mut" style="margin-top:8px">Última comunicação: ${fmtDate(s.last_seen_at)}<br/>Playlist atual: ${pl || '—'}${s.paused ? ' (pausada)' : ''}<br/>Versão do player: ${s.player_version || '—'}</div>
        ${canWrite && html`<div style="margin-top:10px;display:flex;gap:16px">${!s.paired_at && html`<button class="link" onClick=${() => { setPairFor(s.id); setCode('') }}>Vincular player</button>`}<button class="del" onClick=${() => remove(s)}>Excluir</button></div>`}
        ${pairFor === s.id && html`<form class="row" style="margin-top:10px" onSubmit=${pair}><input inputmode="numeric" maxlength="6" placeholder="Código da TV" value=${code} onInput=${e => setCode(e.target.value.replace(/\D/g, ''))} /><button>Vincular</button></form>`}</div>`})}</div>`}`
}

// ---------- aplicação ----------
function App() {
  const [ready, setReady] = useState(false); const [session, setSession] = useState(null); const [profile, setProfile] = useState(null); const route = useHash()
  async function loadProfile(s) { if (!s) return setProfile(null); const { data } = await sb.from('profiles').select('*').eq('id', s.user.id).maybeSingle(); setProfile(data || null) }
  useEffect(() => {
    sb.auth.getSession().then(async ({ data }) => { setSession(data.session); await loadProfile(data.session); setReady(true) })
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => { setSession(s); setTimeout(() => loadProfile(s), 0) })
    return () => sub.subscription.unsubscribe()
  }, [])
  if (!ready) return html`<div class="center">Carregando…</div>`
  if (!session) return html`<${AuthScreen} />`
  if (!profile) return html`<div class="center"><div>Carregando perfil…<br/><button class="link" onClick=${() => sb.auth.signOut()}>Sair</button></div></div>`
  const ctx = { profile, canWrite: profile.role !== 'viewer' }
  const Page = route.startsWith('/telas') ? Screens : Dashboard
  return html`<${Layout} profile=${profile} route=${route}><${Page} ctx=${ctx} /><//>`
}
render(html`<${App} />`, document.getElementById('app'))
