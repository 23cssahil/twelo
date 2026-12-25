import React, { useEffect, useMemo, useRef, useState } from 'react';

function extractYouTubeId(url = '') {
  const s = String(url || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

export default function RoomMusicPlayer({
  roomId,
  socket,
  isHost,
  currentUserName,
  musicState,
}) {
  const [urlInput, setUrlInput] = useState('');
  const [muted, setMuted] = useState(true);
  const [showQueue, setShowQueue] = useState(false);
  const [localTrack, setLocalTrack] = useState(null);
  const fileInputRef = useRef(null);

  const current = musicState?.current || null;
  const queue = Array.isArray(musicState?.queue) ? musicState.queue : [];
  const isPlaying = Boolean(musicState?.isPlaying && current);

  const startSeconds = useMemo(() => {
    if (!current) return 0;
    if (!musicState?.isPlaying) return Math.max(0, Number(musicState?.pausedAt || 0));
    const elapsed = Math.floor((Date.now() - Number(musicState?.startedAt || Date.now())) / 1000);
    return Math.max(0, elapsed);
  }, [current?.id, musicState?.isPlaying, musicState?.startedAt, musicState?.pausedAt]);

  useEffect(() => {
    if (!socket || !roomId) return;
    socket.emit('get_room_music', { roomId: String(roomId) });
  }, [socket, roomId]);

  useEffect(() => {
    return () => {
      if (localTrack?.url) URL.revokeObjectURL(localTrack.url);
    };
  }, [localTrack]);

  const emitAction = (payload) => {
    if (!socket || !roomId) return;
    socket.emit('room_music_action', { roomId: String(roomId), ...payload });
  };

  const handleAdd = (playNow = false) => {
    const vid = extractYouTubeId(urlInput);
    if (!vid) return;
    emitAction({
      action: 'add',
      url: urlInput.trim(),
      videoId: vid,
      title: `YouTube • ${vid}`,
      addedBy: currentUserName || 'Host',
      playNow,
    });
    setUrlInput('');
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localTrack?.url) URL.revokeObjectURL(localTrack.url);
    const objectUrl = URL.createObjectURL(file);
    setLocalTrack({ name: file.name, url: objectUrl });
    e.target.value = '';
  };

  const embedSrc = current
    ? `https://www.youtube.com/embed/${current.videoId}?autoplay=${isPlaying ? 1 : 0}&mute=${muted ? 1 : 0}&start=${startSeconds}&enablejsapi=1&rel=0`
    : '';

  return (
    <div
      style={{
        margin: '8px 10px 6px',
        padding: 10,
        borderRadius: 12,
        background: 'rgba(15, 23, 42, 0.85)',
        border: '1px solid rgba(236, 72, 153, 0.25)',
        color: '#f8fafc',
        fontSize: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {current ? `🎵 ${current.title}` : localTrack ? `🎧 ${localTrack.name} (Local)` : '🎵 Room Music'}
          {queue.length > 0 && (
            <span style={{ marginLeft: 6, opacity: 0.75, fontWeight: 400 }}>
              ({queue.length} in queue)
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {current && (
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              style={{
                padding: '4px 8px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.2)',
                background: muted ? 'rgba(236,72,153,0.25)' : 'rgba(34,197,94,0.25)',
                color: '#fff',
                cursor: 'pointer',
              }}
            >
              {muted ? 'Unmute' : 'Mute'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowQueue((s) => !s)}
            style={{
              padding: '4px 8px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            {showQueue ? 'Hide' : 'Queue'}
          </button>
        </div>
      </div>

      {current && (
        <div style={{ marginTop: 8, borderRadius: 10, overflow: 'hidden', height: 150 }}>
          <iframe
            key={`${current.id}-${isPlaying}-${muted}`}
            src={embedSrc}
            title={current.title}
            allow="autoplay; encrypted-media"
            allowFullScreen
            style={{ width: '100%', height: '100%', border: 0 }}
          />
        </div>
      )}

      {!current && localTrack?.url && (
        <audio controls autoPlay src={localTrack.url} style={{ width: '100%', marginTop: 8 }} />
      )}

      {isHost && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="YouTube link paste karo..."
              style={{
                flex: 1,
                minWidth: 160,
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.16)',
                background: '#0b1120',
                color: '#fff',
              }}
            />
            <button
              type="button"
              onClick={() => handleAdd(false)}
              style={{ padding: '6px 10px', borderRadius: 8, border: 0, background: '#7c3aed', color: '#fff', cursor: 'pointer' }}
            >
              + Queue
            </button>
            <button
              type="button"
              onClick={() => handleAdd(true)}
              style={{ padding: '6px 10px', borderRadius: 8, border: 0, background: '#ec4899', color: '#fff', cursor: 'pointer' }}
            >
              Play
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer' }}
            >
              Upload MP3
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleFileUpload}
              style={{ display: 'none' }}
            />
          </div>
          {current && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" onClick={() => emitAction({ action: 'toggle' })} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer' }}>
                {isPlaying ? 'Pause' : 'Resume'}
              </button>
              <button type="button" onClick={() => emitAction({ action: 'next' })} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer' }}>
                Next ⏭
              </button>
              <button type="button" onClick={() => emitAction({ action: 'clear' })} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.15)', color: '#fca5a5', cursor: 'pointer' }}>
                Clear All
              </button>
            </div>
          )}
        </div>
      )}

      {showQueue && (
        <div style={{ marginTop: 8, maxHeight: 130, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {queue.length === 0 ? (
            <div style={{ opacity: 0.65 }}>Queue khali hai.</div>
          ) : (
            queue.map((q, idx) => (
              <div
                key={q.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '4px 6px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.05)',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {idx + 1}. {q.title}
                </span>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => emitAction({ action: 'remove', itemId: q.id })}
                    style={{ border: 0, background: 'transparent', color: '#f87171', cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
