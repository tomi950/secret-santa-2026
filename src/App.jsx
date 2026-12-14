import React, { useEffect, useMemo, useState } from "react";
import { configured, supabase, tokenKey } from "./supabase";

const GROUPS = [
  { slug: "friends-santa-2026-k7m4q9v2", label: "Друзья" },
  { slug: "family-santa-2026-p8w3n6x5", label: "Семья" }
];

function dateText(value) {
  if (!value) return "—";
  return new Date(`${value}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}
function ErrorLine({ children }) { return children ? <div className="notice error">{children}</div> : null; }

export default function App() {
  const [page, setPage] = useState("home");
  const [slug, setSlug] = useState(new URLSearchParams(location.search).get("group") || "");
  const [group, setGroup] = useState(null);
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [state, setState] = useState(null);
  const [date, setDate] = useState("2026-12-20");
  const [time, setTime] = useState("Вечером");
  const [place, setPlace] = useState("");
  const [note, setNote] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminGroups, setAdminGroups] = useState([]);
  const [selectedAdminGroup, setSelectedAdminGroup] = useState("");
  const [adminDetails, setAdminDetails] = useState(null);
  const [eventDate, setEventDate] = useState("2026-12-20");
  const [eventTime, setEventTime] = useState("Вечером");
  const [eventPlace, setEventPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selectedGroup = useMemo(() => GROUPS.find(g => g.slug === slug), [slug]);

  function fail(err) {
    setError(err?.message || String(err));
    setMessage("");
  }
  function ok(msg) {
    setMessage(msg);
    setError("");
  }
  async function rpc(name, args) {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw error;
    return data;
  }

  async function loadParticipant(s, t) {
    const data = await rpc("my_state", { p_slug: s, p_token: t });
    setState(data);
    setGroup(data.group);
    if (data.my_vote) {
      setDate(data.my_vote.vote_date);
      setTime(data.my_vote.time_pref);
      setPlace(data.my_vote.place);
      setNote(data.my_vote.note || "");
    }
    setPage("room");
  }

  async function openGroup(s) {
    setSlug(s);
    setError(""); setMessage(""); setState(null);
    const { data, error } = await supabase.rpc("public_group", { p_slug: s });
    if (error) return fail(error);
    if (!data) return fail(new Error("Комната не найдена."));
    setGroup(data);
    const saved = localStorage.getItem(tokenKey(s));
    if (saved) {
      setBusy(true);
      try { await loadParticipant(s, saved); }
      catch { localStorage.removeItem(tokenKey(s)); setPage("join"); }
      finally { setBusy(false); }
    } else setPage("join");
  }

  async function join() {
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await rpc("join_group", { p_slug: slug, p_name: name });
      localStorage.setItem(tokenKey(slug), data.token);
      setToken(data.token);
      await loadParticipant(slug, data.token);
      ok("Ты присоединился(лась) к комнате!");
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }

  async function saveVote() {
    setBusy(true); setError(""); setMessage("");
    try {
      const t = token || localStorage.getItem(tokenKey(slug));
      await rpc("save_vote", { p_slug: slug, p_token: t, p_date: date, p_time: time, p_place: place, p_note: note });
      await loadParticipant(slug, t);
      ok("Твой голос сохранён. Его можно изменить до закрытия голосования.");
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }

  async function refreshState() {
    try { await loadParticipant(slug, token || localStorage.getItem(tokenKey(slug))); }
    catch (e) { fail(e); }
  }

  async function adminLogin() {
    setBusy(true); setError(""); setMessage("");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: adminEmail, password: adminPassword });
      if (error) throw error;
      await loadAdminGroups();
      setPage("admin");
      ok("Вход выполнен.");
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }

  async function loadAdminGroups() {
    const data = await rpc("admin_list_groups", {});
    setAdminGroups(data || []);
    if (data?.length) {
      const id = selectedAdminGroup || data[0].id;
      setSelectedAdminGroup(id);
      await loadAdminDetails(id);
    }
  }
  async function loadAdminDetails(id) {
    const data = await rpc("admin_group_details", { p_group: id });
    setAdminDetails(data);
    if (data?.event) {
      setEventDate(data.event.event_date);
      setEventTime(data.event.time_pref);
      setEventPlace(data.event.place);
    }
  }
  async function confirmEvent() {
    setBusy(true); setError(""); setMessage("");
    try {
      await rpc("admin_confirm_event", { p_group: selectedAdminGroup, p_date: eventDate, p_time: eventTime, p_place: eventPlace });
      await loadAdminDetails(selectedAdminGroup);
      ok("Дата, время и место встречи сохранены.");
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }
  async function runDraw() {
    if (!window.confirm("Провести жеребьёвку? После этого участники увидят свои результаты. Продолжить?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const n = await rpc("admin_run_draw", { p_group: selectedAdminGroup, p_force: false });
      await loadAdminDetails(selectedAdminGroup);
      ok(`Жеребьёвка проведена для ${n} участников.`);
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }
  async function adminLogout() {
    await supabase.auth.signOut();
    setAdminDetails(null); setAdminGroups([]);
    setPage("home");
  }

  useEffect(() => {
    if (!configured) return;
    const querySlug = new URLSearchParams(location.search).get("group");
    if (querySlug) openGroup(querySlug);
  }, []);

  if (!configured) return <main className="shell"><section className="hero"><div className="eyebrow">SECRET SANTA · 2026</div><h1>Тайный Санта</h1><p>Подключение сайта ещё не настроено.</p><div className="notice">Нужно добавить в Vercel переменные VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY. Пока не публикуй сайт.</div></section></main>;

  return <main className="shell">
    <header className="top"><div className="brand">✳ Тайный Санта <span>2026</span></div><button className="link" onClick={() => { setPage("home"); setError(""); setMessage(""); }}>Главная</button></header>
    <section className="hero">
      <div className="eyebrow">A LITTLE MAGIC, A LOT OF JOY</div>
      <h1>Пусть чудеса<br/><em>будут тайными.</em></h1>
      <p>Выбираем день встречи, собираемся вместе и дарим друг другу немного новогоднего волшебства.</p>
    </section>
    <ErrorLine>{error}</ErrorLine>
    {message && <div className="notice success">{message}</div>}

    {page === "home" && <section className="panel">
      <h2>Выбери свою компанию</h2><p className="muted">У каждой компании своя отдельная комната.</p>
      <div className="group-grid">{GROUPS.map(g => <button className="group-card" key={g.slug} onClick={() => openGroup(g.slug)}><span className="card-icon">{g.label === "Друзья" ? "🎄" : "🏠"}</span><strong>{g.label}</strong><span>Открыть комнату ↗</span></button>)}</div>
      <button className="admin-link" onClick={() => { setPage("login"); setError(""); setMessage(""); }}>Вход организатора</button>
    </section>}

    {page === "join" && <section className="panel narrow">
      <button className="back" onClick={() => setPage("home")}>← Назад</button>
      <div className="eyebrow">{selectedGroup?.label || "SECRET SANTA"}</div><h2>{group?.title || "Твоя комната"}</h2>
      <p className="muted">{group?.welcome}</p><p>{group?.description}</p>
      <label>Как тебя зовут?</label><input value={name} maxLength="40" onChange={e => setName(e.target.value)} placeholder="Твоё имя"/>
      <button className="primary" disabled={busy || !name.trim()} onClick={join}>{busy ? "Подожди…" : "Войти в комнату"}</button>
      <small>Используй своё имя только один раз. Не очищай данные браузера после входа, иначе потеряешь личный доступ.</small>
    </section>}

    {page === "room" && state && <section className="panel">
      <button className="back" onClick={() => setPage("home")}>← На главную</button>
      <div className="eyebrow">ТВОЯ КОМНАТА</div><h2>{group?.title}</h2><p>Привет, {state.me?.name}!</p>
      {state.event && <div className="event"><div className="eyebrow">ВСТРЕЧА ПОДТВЕРЖДЕНА</div><h3>{dateText(state.event.event_date)}</h3><p>{state.event.time_pref} · {state.event.place}</p></div>}
      <h3>Голосование за встречу</h3>
      {group?.voting_open ? <div className="form">
        <label>Дата</label><input type="date" min="2026-12-15" max="2026-12-31" value={date} onChange={e => setDate(e.target.value)}/>
        <label>Время</label><select value={time} onChange={e => setTime(e.target.value)}><option>Утром</option><option>Днём</option><option>Вечером</option><option>Время неважно</option></select>
        <label>Предложение по месту</label><input value={place} maxLength="80" onChange={e => setPlace(e.target.value)} placeholder="Например, кафе или дом"/>
        <label>Комментарий (необязательно)</label><textarea value={note} maxLength="300" onChange={e => setNote(e.target.value)} placeholder="Пожелания или уточнения"/>
        <button className="primary" disabled={busy || !date || !place.trim()} onClick={saveVote}>{busy ? "Сохраняем…" : "Сохранить голос"}</button>
      </div> : <p className="muted">Голосование закрыто организатором.</p>}
      <div className="results"><h3>Общие ответы компании</h3><p className="muted">{state.votes?.length || 0} голосов</p>
        {(state.votes || []).map((v,i) => <div className="vote" key={i}><strong>{v.name}</strong><span>{dateText(v.date)} · {v.time}</span><span>{v.place}</span>{v.note && <small>{v.note}</small>}</div>)}
      </div>
      {state.gift_to && <div className="gift"><div className="eyebrow">ТВОЙ ТАЙНЫЙ ПОДАРОК</div><h2>🎁 {state.gift_to}</h2><p>Это имя видишь только ты. Сохрани секрет!</p></div>}
      {!state.gift_to && <p className="muted">Результат жеребьёвки появится здесь после её проведения.</p>}
      <button className="secondary" onClick={refreshState}>Обновить результаты</button>
    </section>}

    {page === "login" && <section className="panel narrow">
      <button className="back" onClick={() => setPage("home")}>← Назад</button><h2>Панель организатора</h2>
      <label>Email</label><input type="email" value={adminEmail} onChange={e => setAdminEmail(e.target.value)} placeholder="Твой email"/>
      <label>Пароль</label><input type="password" value={adminPassword} onChange={e => setAdminPassword(e.target.value)} placeholder="Пароль Supabase"/>
      <button className="primary" disabled={busy || !adminEmail || !adminPassword} onClick={adminLogin}>{busy ? "Входим…" : "Войти"}</button>
    </section>}

    {page === "admin" && <section className="panel">
      <div className="admin-head"><div><div className="eyebrow">ADMIN</div><h2>Панель организатора</h2></div><button className="link" onClick={adminLogout}>Выйти</button></div>
      <label>Комната</label><select value={selectedAdminGroup} onChange={async e => { setSelectedAdminGroup(e.target.value); await loadAdminDetails(e.target.value); }}>
        {adminGroups.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
      </select>
      {adminDetails && <>
        <div className="stats"><div><strong>{adminDetails.participants?.length || 0}</strong><span>участников</span></div><div><strong>{adminDetails.votes?.length || 0}</strong><span>голосов</span></div><div><strong>{adminDetails.draw?.done ? "Да" : "Нет"}</strong><span>жеребьёвка</span></div></div>
        <h3>Участники</h3>{(adminDetails.participants || []).map(p => <div className="vote" key={p.id}><strong>{p.name}</strong><span>{p.in_draw ? "Участвует в жеребьёвке" : "Не участвует"}</span></div>)}
        <h3>Голоса</h3>{(adminDetails.votes || []).map((v,i) => <div className="vote" key={i}><strong>{v.name}</strong><span>{dateText(v.date)} · {v.time}</span><span>{v.place}</span>{v.note && <small>{v.note}</small>}</div>)}
        <h3>Подтвердить встречу</h3><div className="form">
          <label>Дата</label><input type="date" min="2026-12-15" max="2026-12-31" value={eventDate} onChange={e => setEventDate(e.target.value)}/>
          <label>Время</label><select value={eventTime} onChange={e => setEventTime(e.target.value)}><option>Утром</option><option>Днём</option><option>Вечером</option><option>Время неважно</option></select>
          <label>Место</label><input value={eventPlace} onChange={e => setEventPlace(e.target.value)} placeholder="Место встречи"/>
          <button className="primary" disabled={busy || !eventDate || !eventPlace.trim()} onClick={confirmEvent}>Сохранить встречу</button>
        </div>
        <h3>Тайный Санта</h3><p className="muted">Для жеребьёвки нужно минимум 3 участника. Организатор не увидит распределение подарков.</p>
        <button className="primary" disabled={busy || adminDetails.draw?.done || (adminDetails.participants?.length || 0) < 3} onClick={runDraw}>{adminDetails.draw?.done ? "Жеребьёвка уже проведена" : "Провести жеребьёвку"}</button>
      </>}
    </section>}
    <footer>С теплом и новогодним настроением · 2026</footer>
  </main>;
}