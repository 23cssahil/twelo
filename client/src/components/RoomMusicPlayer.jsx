import React, { useEffect, useMemo, useRef, useState } from 'react';

export function extractYouTubeId(url = '') {
  const s = String(url || '').trim();
  if (!s) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const parsed = new URL(s.startsWith('http') ? s : `https://${s}`);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (/^[a-zA-Z0-9_-]{11}$/.test(seg)) return seg;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => ['embed', 'shorts', 'live', 'v'].includes(p));
      if (markerIdx !== -1 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    // Fallback regex
  }
  const m = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

function formatSec(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

let ytApiPromise = null;
function loadYouTubeIframeAPI() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

async function fetchYouTubeTitle(videoId) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`
    );
    if (!res.ok) return '';
    const data = await res.json();
    return typeof data?.title === 'string' ? data.title.trim() : '';
  } catch {
    return '';
  }
}

export default function RoomMusicPlayer({
  roomId,
  socket,
  isHost,
  currentUserName,
  musicState,
  compact = false,
}) {
  const [urlInput, setUrlInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(85);
  const [showQueue, setShowQueue] = useState(false);
  const [localTrack, setLocalTrack] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekDraft, setSeekDraft] = useState(0);
  const [playerReady, setPlayerReady] = useState(false);

  const fileInputRef = useRef(null);
  const playerHostRef = useRef(null);
  const playerRef = useRef(null);
  const loadedTrackKeyRef = useRef('');
  const isHostRef = useRef(isHost);
  const isPlayingRef = useRef(false);
  const mutedRef = useRef(muted);
  const volumeRef = useRef(volume);

  isHostRef.current = isHost;
  mutedRef.current = muted;
  volumeRef.current = volume;

  const current = musicState?.current || null;
  const queue = Array.isArray(musicState?.queue) ? musicState.queue : [];
  const isPlaying = Boolean(musicState?.isPlaying && current);
  isPlayingRef.current = isPlaying;

  const startSeconds = useMemo(() => {
    if (!current) return 0;
    if (!musicState?.isPlaying) return Math.max(0, Number(musicState?.pausedAt || 0));
    const elapsed = Math.floor((Date.now() - Number(musicState?.startedAt || Date.now())) / 1000);
    return Math.max(0, elapsed);
  }, [current?.id, musicState?.isPlaying, musicState?.startedAt, musicState?.pausedAt]);

  useEffect(() => {
    if (!socket || !roomId) return;
    const syncMusic = () => socket.emit('get_room_music', { roomId: String(roomId) });
    if (socket.connected) syncMusic();
    socket.on('connect', syncMusic);
    return () => {
      socket.off('connect', syncMusic);
    };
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

  // Initialize / destroy YouTube IFrame API player when `current` exists
  useEffect(() => {
    if (!current?.videoId || compact) {
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {}
        playerRef.current = null;
        loadedTrackKeyRef.current = '';
        setPlayerReady(false);
      }
      return;
    }

    let cancelled = false;
    loadYouTubeIframeAPI().then((YT) => {
      if (cancelled || !playerHostRef.current) return;
      if (playerRef.current) return;

      const mountEl = document.createElement('div');
      playerHostRef.current.innerHTML = '';
      playerHostRef.current.appendChild(mountEl);

      playerRef.current = new YT.Player(mountEl, {
        width: '100%',
        height: '100%',
        videoId: current.videoId,
        playerVars: {
          autoplay: isPlayingRef.current ? 1 : 0,
          controls: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          start: startSeconds,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
        events: {
          onReady: (event) => {
            if (cancelled) return;
            setPlayerReady(true);
            loadedTrackKeyRef.current = `${current.id}:${current.videoId}`;
            try {
              event.target.setVolume(volumeRef.current);
              if (mutedRef.current) {
                event.target.mute();
              } else {
                event.target.unMute();
              }
              if (isPlayingRef.current) {
                event.target.playVideo();
                // If browser blocked unmuted autoplay, fallback to muted so video still plays
                setTimeout(() => {
                  try {
                    const state = event.target.getPlayerState?.();
                    if (isPlayingRef.current && state !== 1 && state !== 3 && !event.target.isMuted?.()) {
                      event.target.mute();
                      setMuted(true);
                      event.target.playVideo();
                    }
                  } catch {}
                }, 700);
              } else {
                event.target.pauseVideo();
              }
            } catch {}
          },
          onStateChange: (event) => {
            if (cancelled) return;
            if (event.data === 0 && isHostRef.current) {
              emitAction({ action: 'next' });
            }
            if (event.data === 1) {
              try {
                const dur = Number(event.target.getDuration?.() || 0);
                if (dur > 0) setDuration(dur);
              } catch {}
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [Boolean(current?.videoId), compact]);

  // Cleanup player on unmount
  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {}
        playerRef.current = null;
      }
    };
  }, []);

  // Sync track changes, play/pause, and seeks on the existing player
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !playerReady || !current?.videoId) return;

    const trackKey = `${current.id}:${current.videoId}`;
    try {
      if (loadedTrackKeyRef.current !== trackKey) {
        loadedTrackKeyRef.current = trackKey;
        if (isPlaying) {
          player.loadVideoById({ videoId: current.videoId, startSeconds });
        } else {
          player.cueVideoById({ videoId: current.videoId, startSeconds });
        }
        return;
      }

      const ytState = player.getPlayerState?.();
      if (isPlaying) {
        if (ytState !== 1 && ytState !== 3) {
          player.playVideo();
        }
      } else if (ytState === 1 || ytState === 3) {
        player.pauseVideo();
      }

      const cur = Number(player.getCurrentTime?.() || 0);
      if (Math.abs(cur - startSeconds) > 2.5) {
        player.seekTo(startSeconds, true);
      }
    } catch {}
  }, [playerReady, current?.id, current?.videoId, isPlaying, startSeconds]);

  // Sync mute & volume without reloading iframe
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !playerReady) return;
    try {
      player.setVolume(volume);
      if (muted) player.mute();
      else player.unMute();
    } catch {}
  }, [playerReady, muted, volume]);

  // Poll progress bar while playing
  useEffect(() => {
    if (!playerReady || !current) return;
    const timer = setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const cur = Number(player.getCurrentTime?.() || 0);
        const dur = Number(player.getDuration?.() || 0);
        if (!isSeeking) setCurrentTime(cur);
        if (dur > 0) setDuration(dur);
      } catch {}
    }, 500);
    return () => clearInterval(timer);
  }, [playerReady, current?.id, isSeeking]);

  const handleAdd = async (playNow = false) => {
    const raw = urlInput.trim();
    const vid = extractYouTubeId(raw);
    if (!vid) {
      setErrorMsg('Valid YouTube link daalo (e.g. youtube.com/watch?v=... ya youtu.be/...)');
      return;
    }
    setErrorMsg('');
    if (playNow) setMuted(false);
    setUrlInput('');

    const fetchedTitle = await fetchYouTubeTitle(vid);
    emitAction({
      action: 'add',
      url: raw,
      videoId: vid,
      title: fetchedTitle || `YouTube • ${vid}`,
      addedBy: currentUserName || 'Host',
      playNow,
    });
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localTrack?.url) URL.revokeObjectURL(localTrack.url);
    const objectUrl = URL.createObjectURL(file);
    setLocalTrack({ name: file.name, url: objectUrl });
    e.target.value = '';
  };

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    const player = playerRef.current;
    if (player && playerReady) {
      try {
        if (nextMuted) player.mute();
        else {
          player.unMute();
          player.setVolume(volume);
          if (isPlaying) player.playVideo();
        }
      } catch {}
    }
  };

  const handleSeekCommit = (val) => {
    const sec = Math.max(0, Math.floor(Number(val) || 0));
    setIsSeeking(false);
    setCurrentTime(sec);
    if (playerRef.current && playerReady) {
      try {
        playerRef.current.seekTo(sec, true);
      } catch {}
    }
    emitAction({ action: 'seek', time: sec });
  };

  return (
    <div
      style={{
        margin: compact ? 0 : '8px 10px 6px',
        padding: 10,
        borderRadius: 12,
        background: 'rgba(15, 23, 42, 0.88)',
        border: '1px solid rgba(236, 72, 153, 0.28)',
        color: '#f8fafc',
        fontSize: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {current ? `🎵 ${current.title}` : localTrack ? `🎧 ${localTrack.name} (Local)` : '🎵 Room Music (YouTube)'}
          {queue.length > 0 && (
            <span style={{ marginLeft: 6, opacity: 0.75, fontWeight: 400 }}>
              ({queue.length} in queue)
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
          {current && !compact && (
            <button
              type="button"
              onClick={handleToggleMute}
              style={{
                padding: '4px 8px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.2)',
                background: muted ? 'rgba(236,72,153,0.3)' : 'rgba(34,197,94,0.25)',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              {muted ? 'Tap to Unmute 🔇' : 'Sound On 🔊'}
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
            {showQueue ? 'Hide Queue' : `Queue (${queue.length})`}
          </button>
        </div>
      </div>

      {current && !compact && (
        <div
          ref={playerHostRef}
          style={{
            marginTop: 8,
            borderRadius: 10,
            overflow: 'hidden',
            height: 165,
            background: '#020617',
          }}
        />
      )}

      {current && !compact && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {duration > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11, opacity: 0.75, minWidth: 34 }}>
                {formatSec(isSeeking ? seekDraft : currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.floor(duration)}
                value={Math.min(Math.floor(duration), Math.floor(isSeeking ? seekDraft : currentTime))}
                disabled={!isHost}
                onChange={(e) => {
                  setIsSeeking(true);
                  setSeekDraft(Number(e.target.value));
                }}
                onMouseUp={(e) => isHost && handleSeekCommit(e.target.value)}
                onTouchEnd={(e) => isHost && handleSeekCommit(e.target.value)}
                style={{ flex: 1, accentColor: '#ec4899', cursor: isHost ? 'pointer' : 'default' }}
              />
              <span style={{ fontSize: 11, opacity: 0.75, minWidth: 34, textAlign: 'right' }}>
                {formatSec(duration)}
              </span>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, opacity: 0.75 }}>Vol</span>
            <input
              type="range"
              min={0}
              max={100}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && muted) setMuted(false);
                if (v === 0 && !muted) setMuted(true);
              }}
              style={{ width: 90, accentColor: '#7c3aed', cursor: 'pointer' }}
            />
            <span style={{ fontSize: 11, opacity: 0.7 }}>{muted ? '0%' : `${volume}%`}</span>
          </div>
        </div>
      )}

      {!current && localTrack?.url && !compact && (
        <audio controls autoPlay src={localTrack.url} style={{ width: '100%', marginTop: 8 }} />
      )}

      {isHost && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAdd(true);
                }
              }}
              placeholder="YouTube link paste karo (e.g. youtu.be/...)..."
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
              style={{ padding: '6px 10px', borderRadius: 8, border: 0, background: '#7c3aed', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
            >
              + Queue
            </button>
            <button
              type="button"
              onClick={() => handleAdd(true)}
              style={{ padding: '6px 10px', borderRadius: 8, border: 0, background: '#ec4899', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
            >
              ▶ Play
            </button>
            {!compact && (
              <>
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
              </>
            )}
          </div>

          {errorMsg && (
            <div style={{ color: '#fda4af', fontSize: 11 }}>{errorMsg}</div>
          )}

          {current && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => emitAction({ action: 'toggle' })}
                style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
              >
                {isPlaying ? '⏸ Pause' : '▶ Resume'}
              </button>
              <button
                type="button"
                onClick={() => emitAction({ action: 'next' })}
                style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
              >
                Next ⏭
              </button>
              <button
                type="button"
                onClick={() => emitAction({ action: 'clear' })}
                style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.15)', color: '#fca5a5', cursor: 'pointer', fontWeight: 600 }}
              >
                ⏹ Clear All
              </button>
            </div>
          )}
        </div>
      )}

      {showQueue && (
        <div style={{ marginTop: 8, maxHeight: 140, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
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
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                  {idx + 1}. {q.title}
                </span>
                {isHost && (
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      title="Play now"
                      onClick={() => emitAction({ action: 'play_queued', itemId: q.id })}
                      style={{ border: 0, background: 'rgba(236,72,153,0.25)', color: '#f9a8d4', borderRadius: 4, padding: '2px 6px', cursor: 'pointer' }}
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      title="Remove"
                      onClick={() => emitAction({ action: 'remove', itemId: q.id })}
                      style={{ border: 0, background: 'transparent', color: '#f87171', cursor: 'pointer' }}
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
