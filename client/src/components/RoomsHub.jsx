import React, { useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'twelo_live_rooms_v1';

function readStoredRooms() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function RoomsHub({
  user,
  socket,
  onBack,
  onJoinRoom,
}) {
  const [mode, setMode] = useState('live'); // 'live' | 'create'
  const [rooms, setRooms] = useState(() => readStoredRooms());
  const [roomName, setRoomName] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const myUserId = String(user?._id || user?.id || '');
  const myUsername = user?.username || user?.name || 'User';
  const myAvatar = user?.avatarUrl || user?.avatar || '';

  const persistRooms = (nextRooms) => {
    setRooms(nextRooms);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextRooms));
    } catch {
      // ignore storage quota errors
    }
  };

  useEffect(() => {
    if (!socket) return;

    const handleRoomsList = (payload) => {
      const list = Array.isArray(payload) ? payload : payload?.rooms;
      if (Array.isArray(list)) {
        persistRooms(list);
      }
    };

    socket.emit('get_live_rooms');
    socket.on('live_rooms_list', handleRoomsList);
    socket.on('room_created', (room) => {
      if (!room?.id) return;
      setRooms((prev) => {
        const filtered = prev.filter((r) => r.id !== room.id);
        const next = [room, ...filtered];
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
        return next;
      });
    });
    socket.on('room_closed', ({ roomId }) => {
      if (!roomId) return;
      setRooms((prev) => {
        const next = prev.filter((r) => r.id !== roomId);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
        return next;
      });
    });

    return () => {
      socket.off('live_rooms_list', handleRoomsList);
      socket.off('room_created');
      socket.off('room_closed');
    };
  }, [socket]);

  const myRoom = useMemo(
    () => rooms.find((r) => String(r.hostId) === myUserId && r.isActive !== false) || null,
    [rooms, myUserId]
  );

  const handleCreateRoom = (e) => {
    e.preventDefault();
    const trimmed = roomName.trim();
    if (!trimmed) {
      setStatusMsg('Pehle room ka naam likho.');
      return;
    }

    const newRoom = {
      id: `room_${myUserId || 'guest'}_${Date.now()}`,
      name: trimmed,
      hostId: myUserId || 'guest',
      hostUsername: myUsername,
      hostAvatar: myAvatar,
      isActive: true,
      isLocked: false,
      membersCount: 1,
      createdAt: Date.now(),
    };

    const next = [newRoom, ...rooms.filter((r) => String(r.hostId) !== myUserId)];
    persistRooms(next);
    setRoomName('');
    setStatusMsg('Room live ho gaya! Ab Live Rooms mein sab join kar sakte hain.');

    if (socket?.connected) {
      socket.emit('create_room', newRoom);
    }
  };

  const handleToggleLock = (roomId) => {
    const next = rooms.map((r) =>
      r.id === roomId ? { ...r, isLocked: !r.isLocked } : r
    );
    persistRooms(next);
    if (socket?.connected) {
      socket.emit('toggle_room_lock', { roomId });
    }
  };

  const handleEndRoom = (roomId) => {
    const next = rooms.filter((r) => r.id !== roomId);
    persistRooms(next);
    setStatusMsg('Room band kar diya gaya.');
    if (socket?.connected) {
      socket.emit('close_room', { roomId });
    }
  };

  return (
    <div style={{ padding: '18px', color: '#fff', maxWidth: 780, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <button
          type="button"
          onClick={onBack}
          style={{
            background: 'rgba(255,255,255,0.1)',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.18)',
            borderRadius: 10,
            padding: '8px 14px',
            cursor: 'pointer',
          }}
        >
          ← Back
        </button>
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Twelo Rooms</h2>
        <div style={{ width: 68 }} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 18 }}>
        <button
          type="button"
          onClick={() => { setMode('live'); setStatusMsg(''); }}
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.16)',
            cursor: 'pointer',
            fontWeight: 600,
            color: '#fff',
            background: mode === 'live'
              ? 'linear-gradient(135deg, #7c3aed, #ec4899)'
              : 'rgba(255,255,255,0.07)',
          }}
        >
          Live Rooms ({rooms.length})
        </button>
        <button
          type="button"
          onClick={() => { setMode('create'); setStatusMsg(''); }}
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.16)',
            cursor: 'pointer',
            fontWeight: 600,
            color: '#fff',
            background: mode === 'create'
              ? 'linear-gradient(135deg, #7c3aed, #ec4899)'
              : 'rgba(255,255,255,0.07)',
          }}
        >
          Create Room
        </button>
      </div>

      {statusMsg && (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 12px',
            borderRadius: 10,
            background: 'rgba(52, 211, 153, 0.14)',
            border: '1px solid rgba(52, 211, 153, 0.35)',
            fontSize: '0.9rem',
          }}
        >
          {statusMsg}
        </div>
      )}

      {mode === 'live' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {rooms.length === 0 ? (
            <div
              style={{
                padding: 28,
                borderRadius: 14,
                textAlign: 'center',
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              Abhi koi live room nahi hai. <strong>Create Room</strong> se apna room banao.
            </div>
          ) : (
            rooms.map((room) => (
              <div
                key={room.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: 14,
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.14)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      overflow: 'hidden',
                      background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {room.hostAvatar ? (
                      <img src={room.hostAvatar} alt={room.hostUsername} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      (room.hostUsername || 'U')[0].toUpperCase()
                    )}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700 }}>{room.name}</div>
                    <div style={{ fontSize: '0.84rem', opacity: 0.8 }}>
                      @{room.hostUsername} · {room.isLocked ? 'Locked' : 'Open'} · {room.membersCount || 1} online
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={room.isLocked && String(room.hostId) !== myUserId}
                  onClick={() => onJoinRoom?.(room)}
                  style={{
                    padding: '9px 16px',
                    borderRadius: 10,
                    border: 'none',
                    cursor: 'pointer',
                    fontWeight: 600,
                    color: '#fff',
                    background: '#2563eb',
                  }}
                >
                  Join
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              padding: 16,
              borderRadius: 14,
              background: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(255,255,255,0.14)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                overflow: 'hidden',
                background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 700,
                fontSize: '1.1rem',
              }}
            >
              {myAvatar ? (
                <img src={myAvatar} alt={myUsername} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                myUsername[0].toUpperCase()
              )}
            </div>
            <div>
              <div style={{ fontWeight: 700 }}>@{myUsername}</div>
              <div style={{ fontSize: '0.82rem', opacity: 0.75 }}>ID: {myUserId || 'session'}</div>
            </div>
          </div>

          {!myRoom ? (
            <form onSubmit={handleCreateRoom} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Room name likho (e.g. Late Night Chill)"
                maxLength={50}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(15, 23, 42, 0.7)',
                  color: '#fff',
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                style={{
                  padding: '12px 16px',
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 700,
                  color: '#fff',
                  background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                }}
              >
                Create & Go Live
              </button>
            </form>
          ) : (
            <div
              style={{
                padding: 16,
                borderRadius: 14,
                background: 'rgba(124, 58, 237, 0.16)',
                border: '1px solid rgba(196, 181, 253, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', opacity: 0.8 }}>Your Active Room Card</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: 4 }}>{myRoom.name}</div>
                <div style={{ fontSize: '0.84rem', opacity: 0.85 }}>
                  Host: @{myRoom.hostUsername} · Status: {myRoom.isLocked ? 'Locked' : 'Live'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => onJoinRoom?.(myRoom)}
                  style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
                >
                  Open Room
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleLock(myRoom.id)}
                  style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.25)', background: 'transparent', color: '#fff', cursor: 'pointer' }}
                >
                  {myRoom.isLocked ? 'Unlock Room' : 'Lock Room'}
                </button>
                <button
                  type="button"
                  onClick={() => handleEndRoom(myRoom.id)}
                  style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: '#dc2626', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
                >
                  End Room
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
