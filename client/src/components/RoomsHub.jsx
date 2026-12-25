import React, { useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'twelo_rooms_hub_v1';

const loadLocalRooms = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveLocalRooms = (rooms) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms));
  } catch {
    // ignore storage quota errors
  }
};

export default function RoomsHub({ currentUser, socket, onBackHome, onJoinRoom }) {
  const hostId = useMemo(
    () => String(currentUser?._id || currentUser?.id || currentUser?.userId || ''),
    [currentUser]
  );
  const hostName = currentUser?.username || currentUser?.name || 'Host';

  const [tab, setTab] = useState('live'); // 'live' | 'create'
  const [rooms, setRooms] = useState(() => loadLocalRooms());
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('Hangout');
  const [maxMembers, setMaxMembers] = useState(8);
  const [isLocked, setIsLocked] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [unlockInputs, setUnlockInputs] = useState({});
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (!socket) return;

    const handleLiveRooms = (payload) => {
      const list = Array.isArray(payload) ? payload : payload?.rooms;
      if (Array.isArray(list)) {
        setRooms(list);
        saveLocalRooms(list);
      }
    };

    const handleRoomError = (err) => {
      setStatusMsg(typeof err === 'string' ? err : err?.message || 'Room action failed');
    };

    socket.on('live_rooms_update', handleLiveRooms);
    socket.on('rooms_hub_error', handleRoomError);

    if (socket.connected) {
      socket.emit('get_live_rooms');
    }

    return () => {
      socket.off('live_rooms_update', handleLiveRooms);
      socket.off('rooms_hub_error', handleRoomError);
    };
  }, [socket]);

  const handleCreateRoom = (e) => {
    e.preventDefault();
    if (!hostId) {
      setStatusMsg('User ID missing — please sign in again.');
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const newRoom = {
      id: `room_${Date.now()}_${hostId.slice(-4)}`,
      title: cleanTitle,
      topic: topic.trim() || 'General',
      hostId,
      hostName,
      maxMembers: Number(maxMembers) || 8,
      membersCount: 1,
      locked: Boolean(isLocked),
      passcode: isLocked ? passcode.trim() : '',
      createdAt: Date.now(),
    };

    if (socket?.connected) {
      socket.emit('create_room', { room: newRoom, hostId });
    } else {
      const next = [newRoom, ...rooms];
      setRooms(next);
      saveLocalRooms(next);
    }

    setTitle('');
    setPasscode('');
    setIsLocked(false);
    setStatusMsg('Room created.');
    setTab('live');
  };

  const handleToggleLock = (room) => {
    if (String(room.hostId) !== hostId) return;
    const nextLocked = !room.locked;
    if (socket?.connected) {
      socket.emit('toggle_room_lock', { roomId: room.id, locked: nextLocked, hostId });
    } else {
      const next = rooms.map((r) => (r.id === room.id ? { ...r, locked: nextLocked } : r));
      setRooms(next);
      saveLocalRooms(next);
    }
  };

  const handleCloseRoom = (room) => {
    if (String(room.hostId) !== hostId) return;
    if (socket?.connected) {
      socket.emit('close_room', { roomId: room.id, hostId });
    } else {
      const next = rooms.filter((r) => r.id !== room.id);
      setRooms(next);
      saveLocalRooms(next);
    }
  };

  const handleJoin = (room) => {
    if (room.locked && String(room.hostId) !== hostId) {
      const entered = (unlockInputs[room.id] || '').trim();
      if (!room.passcode || entered !== room.passcode) {
        setStatusMsg('Locked room: valid passcode daalo.');
        return;
      }
    }
    setStatusMsg('');
    if (socket?.connected) {
      socket.emit('join_custom_room', {
        roomId: room.id,
        userId: hostId,
        passcode: unlockInputs[room.id] || '',
        room,
      });
    }
    onJoinRoom?.(room);
  };

  const myHostedRoom = rooms.find((r) => String(r.hostId) === hostId);

  return (
    <div
      style={{
        minHeight: 'calc(100vh - 64px)',
        padding: '16px',
        background: 'radial-gradient(circle at top, #2e1065 0%, #0f172a 55%, #050816 100%)',
        color: '#f8fafc',
      }}
    >
      <div style={{ maxWidth: 920, margin: '0 auto', display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem' }}>RoomHubs</h2>
            <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
              Host: {hostName} {hostId ? `(${hostId.slice(-6)})` : ''}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => setTab('live')}
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.2)',
                background: tab === 'live' ? 'linear-gradient(135deg,#7c3aed,#ec4899)' : 'rgba(15,23,42,0.7)',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              Live Rooms ({rooms.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('create')}
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.2)',
                background: tab === 'create' ? 'linear-gradient(135deg,#7c3aed,#ec4899)' : 'rgba(15,23,42,0.7)',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              Create Room
            </button>
            <button
              type="button"
              onClick={onBackHome}
              style={{
                padding: '7px 12px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'transparent',
                color: '#e2e8f0',
                cursor: 'pointer',
              }}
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

        {myHostedRoom && (
          <div style={{ padding: 14, borderRadius: 16, background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(236,72,153,0.4)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 700 }}>Host Control: {myHostedRoom.title}</div>
              <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                Status: {myHostedRoom.locked ? 'Locked' : 'Open'} · Members: {myHostedRoom.membersCount || 1}/{myHostedRoom.maxMembers || 8}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => handleToggleLock(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#7c3aed', color: '#fff', cursor: 'pointer' }}>
                {myHostedRoom.locked ? 'Unlock Room' : 'Lock Room'}
              </button>
              <button type="button" onClick={() => handleCloseRoom(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#e11d48', color: '#fff', cursor: 'pointer' }}>
                Close Room
              </button>
            </div>
          </div>
        )}

        {tab === 'create' ? (
          <form onSubmit={handleCreateRoom} style={{ display: 'grid', gap: 12, padding: 18, borderRadius: 18, background: 'rgba(15,23,42,0.72)', border: '1px solid rgba(255,255,255,0.12)' }}>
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
              Create & Publish Room
            </button>
          </form>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {rooms.length === 0 ? (
              <div style={{ padding: 20, borderRadius: 16, background: 'rgba(15,23,42,0.6)', color: '#94a3b8' }}>
                Abhi koi live room nahi hai. Create Room tab se naya room banao.
              </div>
            ) : (
              rooms.map((room) => {
                const isHost = String(room.hostId) === hostId;
                return (
                  <div key={room.id} style={{ padding: 14, borderRadius: 16, background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(255,255,255,0.12)', display: 'grid', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong>{room.title}</strong>
                      <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: 999, background: room.locked ? 'rgba(244,63,94,0.25)' : 'rgba(34,197,94,0.2)' }}>
                        {room.locked ? 'Locked' : 'Open'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                      {room.topic} · Host: {room.hostName || 'User'} · {room.membersCount || 1}/{room.maxMembers || 8}
                    </div>
                    {room.locked && !isHost && (
                      <input
                        type="password"
                        placeholder="Passcode"
                        value={unlockInputs[room.id] || ''}
                        onChange={(e) => setUnlockInputs((prev) => ({ ...prev, [room.id]: e.target.value }))}
                        style={{ padding: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: '#0b1120', color: '#fff' }}
                      />
                    )}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" onClick={() => handleJoin(room)} style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#ec4899)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                        Join Room
                      </button>
                      {isHost && (
                        <button type="button" onClick={() => handleCloseRoom(room)} style={{ padding: '8px 10px', borderRadius: 10, border: 'none', background: '#334155', color: '#fff', cursor: 'pointer' }}>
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
      </div>
    </div>
  );
}
