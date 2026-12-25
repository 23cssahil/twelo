import React, { useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'twelo_rooms_hub_v3';

function buildStore(rooms = []) {
  const byId = {};
  const order = [];
  const byHost = {};

  for (const r of rooms) {
    if (!r) continue;
    const id = String(r.id || r.roomId || '');
    if (!id || byId[id]) continue;
    const normalized = {
      ...r,
      id,
      hostId: String(r.hostId || ''),
      membersCount: Number(r.membersCount) || 1,
      maxMembers: Number(r.maxMembers) || 8,
      locked: Boolean(r.locked),
      passcode: r.passcode ? String(r.passcode) : '',
      inviteCode: r.inviteCode || id.slice(-6).toUpperCase(),
    };
    byId[id] = normalized;
    order.push(id);
    if (normalized.hostId && !byHost[normalized.hostId]) {
      byHost[normalized.hostId] = id;
    }
  }

  return { order, byId, byHost };
}

function storeToList(store) {
  return store.order.map((id) => store.byId[id]).filter(Boolean);
}

function loadInitialStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return buildStore(Array.isArray(parsed) ? parsed : []);
  } catch {
    return buildStore([]);
  }
}

function persistStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(storeToList(store)));
  } catch {
    // ignore storage quota errors
  }
}

function resolveUserId(currentUser) {
  return String(
    currentUser?._id ||
      currentUser?.id ||
      currentUser?.userId ||
      currentUser?.uid ||
      ''
  ).trim();
}

export default function RoomsHub({ currentUser, socket, onBackHome, onJoinRoom }) {
  const userId = useMemo(() => resolveUserId(currentUser), [currentUser]);
  const userName = currentUser?.username || currentUser?.name || 'Member';

  const [tab, setTab] = useState('live'); // 'live' | 'create'
  const [store, setStore] = useState(() => loadInitialStore());
  const [activeRoomId, setActiveRoomId] = useState('');
  const [messagesByRoom, setMessagesByRoom] = useState({});
  const [chatInput, setChatInput] = useState('');

  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('Hangout');
  const [maxMembers, setMaxMembers] = useState(8);
  const [isLocked, setIsLocked] = useState(false);
  const [passcode, setPasscode] = useState('');

  const [editTitle, setEditTitle] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editMaxMembers, setEditMaxMembers] = useState(8);
  const [editPasscode, setEditPasscode] = useState('');

  const [unlockInputs, setUnlockInputs] = useState({});
  const [statusMsg, setStatusMsg] = useState('');

  const rooms = useMemo(() => storeToList(store), [store]);
  const hostedRoomId = userId ? store.byHost[userId] : '';
  const myHostedRoom = hostedRoomId ? store.byId[hostedRoomId] : null;
  const activeRoom = activeRoomId ? store.byId[activeRoomId] : null;
  const activeMessages = activeRoomId ? messagesByRoom[activeRoomId] || [] : [];

  const isOwner = (room) => Boolean(userId && room && String(room.hostId) === userId);

  const commitStore = (updater) => {
    setStore((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      persistStore(next);
      return next;
    });
  };

  useEffect(() => {
    if (!myHostedRoom) return;
    setEditTitle(myHostedRoom.title || '');
    setEditTopic(myHostedRoom.topic || 'General');
    setEditMaxMembers(myHostedRoom.maxMembers || 8);
    setEditPasscode(myHostedRoom.passcode || '');
  }, [myHostedRoom?.id, myHostedRoom?.title, myHostedRoom?.topic, myHostedRoom?.maxMembers, myHostedRoom?.passcode]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/rooms-hub')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.rooms)) return;
        commitStore((prev) => {
          const serverStore = buildStore(data.rooms);
          for (const id of prev.order) {
            if (!serverStore.byId[id]) {
              serverStore.order.unshift(id);
              serverStore.byId[id] = prev.byId[id];
              if (prev.byId[id]?.hostId && !serverStore.byHost[prev.byId[id].hostId]) {
                serverStore.byHost[prev.byId[id].hostId] = id;
              }
            }
          }
          return serverStore;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!socket) return;

    const handleLiveRooms = (payload) => {
      const list = Array.isArray(payload) ? payload : payload?.rooms;
      if (!Array.isArray(list)) return;
      commitStore(() => buildStore(list));
    };

    const handleHistory = ({ roomId, messages } = {}) => {
      if (!roomId || !Array.isArray(messages)) return;
      setMessagesByRoom((prev) => ({ ...prev, [roomId]: messages }));
    };

    const handleMessageReceived = ({ roomId, message } = {}) => {
      if (!roomId || !message) return;
      setMessagesByRoom((prev) => {
        const current = prev[roomId] || [];
        if (current.some((m) => m.id === message.id)) return prev;
        return { ...prev, [roomId]: [...current, message] };
      });
    };

    const handleRoomClosed = ({ roomId } = {}) => {
      if (!roomId) return;
      commitStore((prev) => {
        const nextById = { ...prev.byId };
        const host = nextById[roomId]?.hostId;
        delete nextById[roomId];
        const nextByHost = { ...prev.byHost };
        if (host && nextByHost[host] === roomId) delete nextByHost[host];
        return {
          order: prev.order.filter((id) => id !== roomId),
          byId: nextById,
          byHost: nextByHost,
        };
      });
      if (activeRoomId === roomId) {
        setActiveRoomId('');
        setStatusMsg('Host ne room close kar diya.');
      }
    };

    const handleRoomError = (err) => {
      setStatusMsg(typeof err === 'string' ? err : err?.message || 'Room action failed');
    };

    socket.on('live_rooms_update', handleLiveRooms);
    socket.on('room_messages_history', handleHistory);
    socket.on('room_message_received', handleMessageReceived);
    socket.on('room_closed', handleRoomClosed);
    socket.on('rooms_hub_error', handleRoomError);

    if (socket.connected) {
      socket.emit('get_live_rooms', { userId });
    }

    return () => {
      socket.off('live_rooms_update', handleLiveRooms);
      socket.off('room_messages_history', handleHistory);
      socket.off('room_message_received', handleMessageReceived);
      socket.off('room_closed', handleRoomClosed);
      socket.off('rooms_hub_error', handleRoomError);
    };
  }, [socket, userId, activeRoomId]);

  const handleCreateRoom = (e) => {
    e.preventDefault();
    if (!userId) {
      setStatusMsg('Apni valid User ID ke saath sign in karo.');
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const roomId = `room_${Date.now()}_${userId.slice(-6)}`;
    const newRoom = {
      id: roomId,
      inviteCode: roomId.slice(-6).toUpperCase(),
      title: cleanTitle,
      topic: topic.trim() || 'Hangout',
      hostId: userId,
      hostName: userName,
      maxMembers: Math.min(50, Math.max(2, Number(maxMembers) || 8)),
      membersCount: 1,
      locked: Boolean(isLocked),
      passcode: isLocked ? passcode.trim() : '',
      createdAt: Date.now(),
    };

    commitStore((prev) => {
      const nextById = { ...prev.byId, [newRoom.id]: newRoom };
      const oldHostRoomId = prev.byHost[userId];
      const nextOrder = [newRoom.id, ...prev.order.filter((id) => id !== newRoom.id && id !== oldHostRoomId)];
      if (oldHostRoomId && oldHostRoomId !== newRoom.id) {
        delete nextById[oldHostRoomId];
      }
      return {
        order: nextOrder,
        byId: nextById,
        byHost: { ...prev.byHost, [userId]: newRoom.id },
      };
    });

    if (socket?.connected) {
      socket.emit('create_room', { room: newRoom, hostId: userId, userId });
    }

    setTitle('');
    setPasscode('');
    setIsLocked(false);
    setStatusMsg(`"${newRoom.title}" Live Rooms mein add ho gaya. Share button se invite bhejo.`);
    setTab('live');
  };

  const handleSaveHostSettings = (e) => {
    e.preventDefault();
    if (!myHostedRoom || !isOwner(myHostedRoom)) return;
    const updated = {
      ...myHostedRoom,
      title: editTitle.trim() || myHostedRoom.title,
      topic: editTopic.trim() || 'General',
      maxMembers: Math.min(50, Math.max(2, Number(editMaxMembers) || 8)),
      passcode: myHostedRoom.locked ? editPasscode.trim() : myHostedRoom.passcode,
    };

    commitStore((prev) => ({
      ...prev,
      byId: { ...prev.byId, [updated.id]: updated },
    }));

    if (socket?.connected) {
      socket.emit('update_room_settings', { roomId: updated.id, hostId: userId, settings: updated });
    }
    setStatusMsg('Room settings update ho gayi.');
  };

  const handleToggleLock = (room) => {
    if (!isOwner(room)) return;
    const nextLocked = !room.locked;
    const nextPasscode = nextLocked ? (room.passcode || editPasscode.trim() || '1234') : room.passcode;

    commitStore((prev) => ({
      ...prev,
      byId: { ...prev.byId, [room.id]: { ...room, locked: nextLocked, passcode: nextPasscode } },
    }));

    if (socket?.connected) {
      socket.emit('toggle_room_lock', { roomId: room.id, locked: nextLocked, passcode: nextPasscode, hostId: userId });
    }
  };

  const handleCloseRoom = (room) => {
    if (!isOwner(room)) return;
    commitStore((prev) => {
      const nextById = { ...prev.byId };
      delete nextById[room.id];
      const nextByHost = { ...prev.byHost };
      if (nextByHost[userId] === room.id) delete nextByHost[userId];
      return {
        order: prev.order.filter((id) => id !== room.id),
        byId: nextById,
        byHost: nextByHost,
      };
    });
    if (activeRoomId === room.id) setActiveRoomId('');
    if (socket?.connected) {
      socket.emit('close_room', { roomId: room.id, hostId: userId });
    }
    setStatusMsg('Room close kar diya gaya.');
  };

  const handleShareRoom = async (room) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = `${origin}/?room=${encodeURIComponent(room.id)}&code=${encodeURIComponent(room.inviteCode || '')}`;
    const shareText = `Twelo Room join karo: "${room.title}" | Code: ${room.inviteCode} | ${shareUrl}`;

    try {
      if (navigator?.share) {
        await navigator.share({ title: `Twelo Room: ${room.title}`, text: shareText, url: shareUrl });
        setStatusMsg('Invite share ho gaya.');
        return;
      }
    } catch {
      // fallback
    }
    try {
      await navigator?.clipboard?.writeText(shareUrl);
      setStatusMsg(`Share link copy ho gaya (Code: ${room.inviteCode}).`);
    } catch {
      setStatusMsg(`Code: ${room.inviteCode} | ${shareUrl}`);
    }
  };

  const handleJoin = (room) => {
    if (!userId) {
      setStatusMsg('Room join karne ke liye valid User ID chahiye.');
      return;
    }
    if (room.locked && !isOwner(room)) {
      const entered = (unlockInputs[room.id] || '').trim();
      if (!room.passcode || entered !== room.passcode) {
        setStatusMsg('Locked room: sahi passcode daalo.');
        return;
      }
    }
    setStatusMsg('');
    setActiveRoomId(room.id);

    if (socket?.connected) {
      socket.emit('join_custom_room', {
        roomId: room.id,
        userId,
        passcode: unlockInputs[room.id] || '',
        room,
      });
    }
    onJoinRoom?.(room);
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!activeRoom || !userId) return;
    const cleanText = chatInput.trim();
    if (!cleanText) return;

    const localMsg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      roomId: activeRoom.id,
      senderId: userId,
      senderName: userName,
      text: cleanText,
      createdAt: new Date().toISOString(),
    };

    setMessagesByRoom((prev) => ({
      ...prev,
      [activeRoom.id]: [...(prev[activeRoom.id] || []), localMsg],
    }));

    if (socket?.connected) {
      socket.emit('send_room_message', {
        roomId: activeRoom.id,
        senderId: userId,
        senderName: userName,
        text: cleanText,
      });
    }
    setChatInput('');
  };

  return (
    <div
      style={{
        minHeight: 'calc(100vh - 64px)',
        padding: '16px',
        background: 'radial-gradient(circle at top, #2e1065 0%, #0f172a 55%, #050816 100%)',
        color: '#f8fafc',
      }}
    >
      <div style={{ maxWidth: 980, margin: '0 auto', display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem' }}>RoomHubs</h2>
            <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
              {userId ? `Logged in as ${userName} (ID: ${userId})` : 'No active User ID'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => { setActiveRoomId(''); setTab('live'); }}
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.2)',
                background: !activeRoom && tab === 'live' ? 'linear-gradient(135deg,#7c3aed,#ec4899)' : 'rgba(15,23,42,0.7)',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              Live Rooms ({rooms.length})
            </button>
            <button
              type="button"
              disabled={!userId}
              onClick={() => { setActiveRoomId(''); setTab('create'); }}
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.2)',
                background: !activeRoom && tab === 'create' ? 'linear-gradient(135deg,#7c3aed,#ec4899)' : 'rgba(15,23,42,0.7)',
                color: '#fff',
                cursor: userId ? 'pointer' : 'not-allowed',
                opacity: userId ? 1 : 0.5,
                fontWeight: 700,
              }}
            >
              Create Room
            </button>
            <button
              type="button"
              onClick={onBackHome}
              style={{ padding: '7px 12px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
            >
              Back
            </button>
          </div>
        </div>

        {statusMsg && (
          <div style={{ padding: '10px 14px', borderRadius: 12, background: 'rgba(124,58,237,0.25)', border: '1px solid rgba(236,72,153,0.45)', fontSize: '0.88rem' }}>
            {statusMsg}
          </div>
        )}

        {activeRoom ? (
          <div style={{ display: 'grid', gridTemplateRows: 'auto 1fr auto', height: '72vh', borderRadius: 18, overflow: 'hidden', background: 'rgba(15,23,42,0.88)', border: '1px solid rgba(255,255,255,0.14)' }}>
            <div style={{ padding: '12px 16px', background: 'rgba(30,41,59,0.9)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700 }}>{activeRoom.title} · Code: {activeRoom.inviteCode}</div>
                <div style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
                  Host: {activeRoom.hostName} {isOwner(activeRoom) ? '(You)' : ''} · {activeRoom.locked ? 'Locked' : 'Open'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => handleShareRoom(activeRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#0284c7', color: '#fff', cursor: 'pointer' }}>
                  Share
                </button>
                {isOwner(activeRoom) && (
                  <button type="button" onClick={() => handleToggleLock(activeRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#7c3aed', color: '#fff', cursor: 'pointer' }}>
                    {activeRoom.locked ? 'Unlock' : 'Lock'}
                  </button>
                )}
                <button type="button" onClick={() => setActiveRoomId('')} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#334155', color: '#fff', cursor: 'pointer' }}>
                  Leave Room
                </button>
              </div>
            </div>

            <div style={{ padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {activeMessages.length === 0 ? (
                <div style={{ color: '#94a3b8', textAlign: 'center', marginTop: 24 }}>
                  Room chat shuru karo — sab users apni ID se yahan chat kar sakte hain.
                </div>
              ) : (
                activeMessages.map((msg) => {
                  const mine = String(msg.senderId) === userId;
                  return (
                    <div
                      key={msg.id}
                      style={{
                        alignSelf: mine ? 'flex-end' : 'flex-start',
                        maxWidth: '75%',
                        padding: '10px 14px',
                        borderRadius: mine ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                        background: mine ? 'linear-gradient(135deg,#7c3aed,#ec4899)' : 'rgba(30,41,59,0.95)',
                        border: '1px solid rgba(255,255,255,0.1)',
                      }}
                    >
                      <div style={{ fontSize: '0.72rem', opacity: 0.85, marginBottom: 3 }}>
                        {msg.senderName} · {String(msg.senderId).slice(-6)}
                      </div>
                      <div style={{ fontSize: '0.94rem', wordBreak: 'break-word' }}>{msg.text}</div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: 8, padding: 12, background: 'rgba(15,23,42,0.95)', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message..."
                style={{ flex: 1, padding: '10px 14px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.18)', background: '#0b1120', color: '#fff' }}
              />
              <button type="submit" style={{ padding: '10px 18px', borderRadius: 999, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#ec4899)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                Send
              </button>
            </form>
          </div>
        ) : (
          <>
            {myHostedRoom && (
              <form
                onSubmit={handleSaveHostSettings}
                style={{ padding: 14, borderRadius: 16, background: 'rgba(15,23,42,0.8)', border: '1px solid rgba(236,72,153,0.45)', display: 'grid', gap: 10 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      Your Live Room: {myHostedRoom.title} · Code: {myHostedRoom.inviteCode}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                      Host ID: {myHostedRoom.hostId} · {myHostedRoom.locked ? 'Locked' : 'Open'} · {myHostedRoom.membersCount}/{myHostedRoom.maxMembers}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => handleJoin(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#16a34a', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>
                      Open Chat
                    </button>
                    <button type="button" onClick={() => handleShareRoom(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#0ea5e9', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>
                      Share Room
                    </button>
                    <button type="button" onClick={() => handleToggleLock(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#7c3aed', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>
                      {myHostedRoom.locked ? 'Unlock' : 'Lock'}
                    </button>
                    <button type="button" onClick={() => handleCloseRoom(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#e11d48', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>
                      Close Room
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                  <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Room title" style={{ padding: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#0b1120', color: '#fff' }} />
                  <input value={editTopic} onChange={(e) => setEditTopic(e.target.value)} placeholder="Topic" style={{ padding: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#0b1120', color: '#fff' }} />
                  <input type="number" min={2} max={50} value={editMaxMembers} onChange={(e) => setEditMaxMembers(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#0b1120', color: '#fff' }} />
                  {myHostedRoom.locked && (
                    <input value={editPasscode} onChange={(e) => setEditPasscode(e.target.value)} placeholder="Passcode" style={{ padding: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#0b1120', color: '#fff' }} />
                  )}
                  <button type="submit" style={{ padding: '8px 12px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 700 }}>
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            {tab === 'create' ? (
              <form onSubmit={handleCreateRoom} style={{ display: 'grid', gap: 12, padding: 18, borderRadius: 18, background: 'rgba(15,23,42,0.72)', border: '1px solid rgba(255,255,255,0.12)' }}>
                <div style={{ fontSize: '0.84rem', color: '#cbd5e1' }}>
                  Host ID bound to your account: <strong>{userId}</strong> ({userName})
                </div>
                <input
                  type="text"
                  placeholder="Room title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: '#0b1120', color: '#fff' }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  <input
                    type="text"
                    placeholder="Topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: '#0b1120', color: '#fff' }}
                  />
                  <input
                    type="number"
                    min={2}
                    max={50}
                    value={maxMembers}
                    onChange={(e) => setMaxMembers(e.target.value)}
                    style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: '#0b1120', color: '#fff' }}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem' }}>
                  <input type="checkbox" checked={isLocked} onChange={(e) => setIsLocked(e.target.checked)} />
                  Lock room with passcode
                </label>
                {isLocked && (
                  <input
                    type="password"
                    placeholder="Room passcode"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    required
                    style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: '#0b1120', color: '#fff' }}
                  />
                )}
                <button type="submit" style={{ padding: '10px 16px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#ec4899)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  Create & Add to Live Rooms
                </button>
              </form>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 12 }}>
                {rooms.length === 0 ? (
                  <div style={{ padding: 20, borderRadius: 16, background: 'rgba(15,23,42,0.6)', color: '#94a3b8' }}>
                    Abhi koi live room nahi hai. Create Room se apni ID se room banao.
                  </div>
                ) : (
                  rooms.map((room) => {
                    const owner = isOwner(room);
                    return (
                      <div key={room.id} style={{ padding: 14, borderRadius: 16, background: 'rgba(15,23,42,0.78)', border: owner ? '1px solid rgba(236,72,153,0.55)' : '1px solid rgba(255,255,255,0.12)', display: 'grid', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong>{room.title}</strong>
                          <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: 999, background: room.locked ? 'rgba(244,63,94,0.25)' : 'rgba(34,197,94,0.2)' }}>
                            {room.locked ? 'Locked' : 'Open'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                          {room.topic} · Code: <strong>{room.inviteCode}</strong> · {room.membersCount}/{room.maxMembers}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                          Host: {room.hostName} {owner ? '(You)' : ''}
                        </div>
                        {room.locked && !owner && (
                          <input
                            type="password"
                            placeholder="Passcode"
                            value={unlockInputs[room.id] || ''}
                            onChange={(e) => setUnlockInputs((prev) => ({ ...prev, [room.id]: e.target.value }))}
                            style={{ padding: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#0b1120', color: '#fff' }}
                          />
                        )}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button type="button" onClick={() => handleJoin(room)} style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#ec4899)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                            Join Chat
                          </button>
                          <button type="button" onClick={() => handleShareRoom(room)} style={{ padding: '8px 10px', borderRadius: 10, border: 'none', background: '#0284c7', color: '#fff', cursor: 'pointer' }}>
                            Share
                          </button>
                          {owner && (
                            <button type="button" onClick={() => handleCloseRoom(room)} style={{ padding: '8px 10px', borderRadius: 10, border: 'none', background: '#e11d48', color: '#fff', cursor: 'pointer' }}>
                              Close
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
