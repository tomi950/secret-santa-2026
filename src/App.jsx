import React, { useEffect, useMemo, useState } from "react";
import { configured, supabase, tokenKey } from "./supabase";

const GROUPS = [
  { slug: "friends-santa-2026-k7m4q9v2", label: "Друзья" }
];

function dateText(value) {
  if (!value) return "—";
  return new Date(`${value}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}
function ErrorLine({ children }) { return children ? <div className="notice error">{children}</div> : null; }

export default function App() {
  const [page, setPage] = useState("join");
  const [slug, setSlug] = useState(new URLSearchParams(location.search).get("group") || GROUPS[0].slug);
  const [group, setGroup] = useState(null);
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [state, setState] = useState(null);
  const [choiceDates, setChoiceDates] = useState([]);
  const [choiceTimes, setChoiceTimes] = useState([]);
  const [choicePlaces, setChoicePlaces] = useState([]);
  const [dateDraft, setDateDraft] = useState("");
  const [placeDraft, setPlaceDraft] = useState("");
  const [voteResults, setVoteResults] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [wishlistTitle, setWishlistTitle] = useState("");
  const [wishlistDescription, setWishlistDescription] = useState("");
  const [wishlistUrl, setWishlistUrl] = useState("");
  const [wishlistFile, setWishlistFile] = useState(null);
  const [editingWishlistId, setEditingWishlistId] = useState("");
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

  async function loadWishlist(s, t) {
    setWishlistLoading(true);
    try {
      const items = await rpc("get_room_wishlist", { p_slug: s, p_token: t });
      const list = Array.isArray(items) ? items : [];
      const withImages = await Promise.all(list.map(async item => {
        if (!item.image_path) return { ...item, imageUrl: "" };
        const { data, error } = await supabase.functions.invoke("wishlist-images", {
          body: { p_slug: s, p_token: t, item_id: item.id }
        });
        return { ...item, imageUrl: data?.signedUrl || "", imageError: error?.message || data?.error || "" };
      }));
      setWishlist(withImages);
    } catch (e) {
      setWishlist([]);
      fail(e);
    } finally {
      setWishlistLoading(false);
    }
  }

  async function saveWishlistItem() {
    setBusy(true); setError(""); setMessage("");
    try {
      const t = token || localStorage.getItem(tokenKey(slug));
      const wasEditing = Boolean(editingWishlistId);
      let itemId = editingWishlistId;
      const values = {
        p_slug: slug,
        p_token: t,
        p_title: wishlistTitle,
        p_description: wishlistDescription,
        p_url: wishlistUrl
      };
      if (editingWishlistId) {
        await rpc("update_wishlist_item", { ...values, p_item_id: editingWishlistId });
      } else {
        itemId = await rpc("add_wishlist_item", values);
      }
      if (wishlistFile) {
        const form = new FormData();
        form.append("p_slug", slug);
        form.append("p_token", t);
        form.append("item_id", itemId);
        form.append("file", wishlistFile);
        const { data, error } = await supabase.functions.invoke("wishlist-images", { body: form });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
      }
      setWishlistTitle(""); setWishlistDescription(""); setWishlistUrl("");
      setWishlistFile(null); setEditingWishlistId("");
      await loadWishlist(slug, t);
      ok(wasEditing ? "Пожелание обновлено." : "Пожелание добавлено.");
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }

  function editWishlistItem(item) {
    setEditingWishlistId(item.id);
    setWishlistTitle(item.title || "");
    setWishlistDescription(item.description || "");
    setWishlistUrl(item.url || "");
    setWishlistFile(null);
  }

  async function removeWishlistItem(itemId) {
    setBusy(true); setError(""); setMessage("");
    try {
      const t = token || localStorage.getItem(tokenKey(slug));
      await rpc("delete_wishlist_item", { p_slug: slug, p_token: t, p_item_id: itemId });
      await loadWishlist(slug, t);
      ok("Пожелание удалено.");
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }

  async function loadParticipant(s, t) {
    const data = await rpc("my_state", { p_slug: s, p_token: t });
    setState(data);
    setGroup(data.group);
    await loadWishlist(s, t);
    const choices = await rpc("get_vote_choices", { p_slug: s, p_token: t });
    setChoiceDates(choices?.my_choices?.dates || []);
    setChoiceTimes(choices?.my_choices?.times || []);
    setChoicePlaces(choices?.my_choices?.places || []);
    setVoteResults(choices?.results || []);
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
      await rpc("save_vote_choices", { p_slug: slug, p_token: t, p_dates: choiceDates, p_times: choiceTimes, p_places: choicePlaces });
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
  async function adminLogout() {
    await supabase.auth.signOut();
    setAdminDetails(null); setAdminGroups([]);
    setPage("join");
  }

  useEffect(() => {
    if (!configured) return;
    const querySlug = new URLSearchParams(location.search).get("group") || GROUPS[0].slug;
    openGroup(querySlug);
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

    {page === "join" && <section className="panel narrow">
      <button className="back" onClick={() => setPage("home")}>← Назад</button>
      <div className="eyebrow">SECRET SANTA · 2026</div><h2>Присоединяйся к встрече</h2>
      <p className="muted">Введи своё имя, чтобы открыть голосование и вишлисты участников.</p>
      <label>Как тебя зовут?</label><input value={name} maxLength="40" onChange={e => setName(e.target.value)} placeholder="Твоё имя"/>
      <button className="primary" disabled={busy || !name.trim()} onClick={join}>{busy ? "Подожди…" : "Войти в комнату"}</button>
      <small>Используй своё имя, как тебя знают остальные участники.</small>
    </section>}

    {page === "room" && state && <section className="panel">
      <button className="back" onClick={() => setPage("home")}>← На главную</button>
      <div className="eyebrow">ТВОЯ КОМНАТА</div><h2>{group?.title}</h2><p>Привет, {state.me?.name}!</p>
      {state.event && <div className="event"><div className="eyebrow">ВСТРЕЧА ПОДТВЕРЖДЕНА</div><h3>{dateText(state.event.event_date)}</h3><p>{state.event.time_pref} · {state.event.place}</p></div>}
      <h3>Голосование за встречу</h3>
      {group?.voting_open ? <div className="form">
        <label>Даты — можно выбрать несколько</label>
        <div className="inline"><input type="date" min={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Almaty" })} value={dateDraft} onChange={e => setDateDraft(e.target.value)}/><button className="secondary" type="button" disabled={!dateDraft || choiceDates.includes(dateDraft)} onClick={() => { setChoiceDates([...choiceDates, dateDraft].sort()); setDateDraft(""); }}>Добавить дату</button></div>
        <div className="choice-chips">{choiceDates.map(d => <button type="button" className="choice-chip" key={d} onClick={() => setChoiceDates(choiceDates.filter(x => x !== d))}>{dateText(d)} ×</button>)}</div>
        <label>Время — отметь подходящие варианты</label>
        <div className="choice-chips">{["Утром", "Днём", "Вечером", "Время неважно"].map(t => <button type="button" className={"choice-chip " + (choiceTimes.includes(t) ? "selected" : "")} key={t} onClick={() => setChoiceTimes(choiceTimes.includes(t) ? choiceTimes.filter(x => x !== t) : [...choiceTimes, t])}>{t}</button>)}</div>
        <label>Места — можно предложить несколько</label>
        <div className="inline"><input value={placeDraft} maxLength="80" onChange={e => setPlaceDraft(e.target.value)} placeholder="Например, кафе или дом"/><button className="secondary" type="button" disabled={!placeDraft.trim() || choicePlaces.includes(placeDraft.trim())} onClick={() => { setChoicePlaces([...choicePlaces, placeDraft.trim()]); setPlaceDraft(""); }}>Добавить</button></div>
        <div className="choice-chips">{choicePlaces.map(p => <button type="button" className="choice-chip" key={p} onClick={() => setChoicePlaces(choicePlaces.filter(x => x !== p))}>{p} ×</button>)}</div>
        <button className="primary" disabled={busy || (!choiceDates.length && !choiceTimes.length && !choicePlaces.length)} onClick={saveVote}>{busy ? "Сохраняем…" : "Сохранить варианты"}</button>
      </div> : <p className="muted">Голосование закрыто организатором.</p>}
      <div className="results"><h3>Общие ответы компании</h3>
        {["date", "time", "place"].map(type => <div key={type}><h4>{type === "date" ? "Даты" : type === "time" ? "Время" : "Места"}</h4>
          {voteResults.filter(item => item.type === type).length === 0 ? <p className="muted">Пока нет выборов.</p> : voteResults.filter(item => item.type === type).map(item => <div className="vote" key={type + "-" + item.value}><strong>{type === "date" ? dateText(item.value) : item.value}</strong><span>{(item.participants || []).join(", ")}</span></div>)}
        </div>)}
      </div>
      <section className="wishlist-section">
        <h3>Вишлисты участников</h3>
        <p className="muted">Здесь можно посмотреть идеи подарков друг друга. Добавлять и менять пожелания можешь только ты в своём списке.</p>
        <div className="wishlist-form">
          <h4>{editingWishlistId ? "Редактировать пожелание" : "Добавить пожелание"}</h4>
          <label>Что бы ты хотел(а) получить?</label>
          <input value={wishlistTitle} maxLength="200" onChange={e => setWishlistTitle(e.target.value)} placeholder="Например, книга или тёплый шарф"/>
          <label>Описание и детали</label>
          <textarea value={wishlistDescription} onChange={e => setWishlistDescription(e.target.value)} maxLength="1000" placeholder="Цвет, размер, бренд, идеи…"/>
          <label>Ссылка (необязательно)</label>
          <input type="url" value={wishlistUrl} onChange={e => setWishlistUrl(e.target.value)} placeholder="https://…"/>
          <label>Фотография (JPG, PNG, WEBP или GIF, до 5 MB)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => setWishlistFile(e.target.files?.[0] || null)}/>
          {wishlistFile && <small>Выбрано: {wishlistFile.name}</small>}
          <div className="wishlist-actions">
            <button className="primary" disabled={busy || !wishlistTitle.trim()} onClick={saveWishlistItem}>{busy ? "Сохраняем…" : editingWishlistId ? "Сохранить изменения" : "Добавить в вишлист"}</button>
            {editingWishlistId && <button className="secondary" disabled={busy} onClick={() => { setEditingWishlistId(""); setWishlistTitle(""); setWishlistDescription(""); setWishlistUrl(""); setWishlistFile(null); }}>Отмена</button>}
          </div>
        </div>
        {wishlistLoading ? <p className="muted">Загружаем вишлисты…</p> : (
          <div className="wishlist-list">
            {wishlist.length === 0 && <p className="muted">Пока никто не добавил пожелания.</p>}
            {wishlist.map(item => {
              const mine = item.participant_id === state.me.id;
              return <article className="wishlist-card" key={item.id}>
                <div className="wishlist-card-head"><strong>{item.name}</strong>{mine && <span>Твой вишлист</span>}</div>
                {item.imageUrl && <img className="wishlist-image" src={item.imageUrl} alt={item.title}/>}
                {item.imageError && <small>Не удалось загрузить фотографию: {item.imageError}</small>}
                <h4>{item.title}</h4>
                {item.description && <p>{item.description}</p>}
                {item.url && <a href={item.url} target="_blank" rel="noreferrer">Открыть ссылку ↗</a>}
                {mine && <div className="wishlist-actions">
                  <button className="secondary" disabled={busy} onClick={() => editWishlistItem(item)}>Изменить</button>
                  <button className="wishlist-delete" disabled={busy} onClick={() => removeWishlistItem(item.id)}>Удалить</button>
                </div>}
              </article>;
            })}
          </div>
        )}
      </section>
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
        <div className="stats"><div><strong>{adminDetails.participants?.length || 0}</strong><span>участников</span></div><div><strong>{adminDetails.votes?.length || 0}</strong><span>голосов</span></div></div>
        <h3>Участники</h3>{(adminDetails.participants || []).map(p => <div className="vote" key={p.id}><strong>{p.name}</strong></div>)}
        <h3>Голоса</h3>{(adminDetails.votes || []).map((v,i) => <div className="vote" key={i}><strong>{v.name}</strong><span>{dateText(v.date)} · {v.time}</span><span>{v.place}</span>{v.note && <small>{v.note}</small>}</div>)}
        <h3>Подтвердить встречу</h3><div className="form">
          <label>Дата</label><input type="date" min="2026-12-15" max="2026-12-31" value={eventDate} onChange={e => setEventDate(e.target.value)}/>
          <label>Время</label><select value={eventTime} onChange={e => setEventTime(e.target.value)}><option>Утром</option><option>Днём</option><option>Вечером</option><option>Время неважно</option></select>
          <label>Место</label><input value={eventPlace} onChange={e => setEventPlace(e.target.value)} placeholder="Место встречи"/>
          <button className="primary" disabled={busy || !eventDate || !eventPlace.trim()} onClick={confirmEvent}>Сохранить встречу</button>
        </div>
      </>}
    </section>}
    <footer>С теплом и новогодним настроением · 2026<br/><button className="admin-link" onClick={() => { setPage("login"); setError(""); setMessage(""); }}>Вход организатора</button></footer>
  </main>;
}