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

export async function fetchYouTubeTitle(videoId) {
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
  onPlaybackActiveChange,
}) {
  const [urlInput, setUrlInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [localPaused, setLocalPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(85);
  const [showControls, setShowControls] = useState(false);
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
  const localAudioRef = useRef(null);
  const loadedTrackKeyRef = useRef('');
  const isHostRef = useRef(isHost);
  const effectivePlayingRef = useRef(false);
  const roomIsPlayingRef = useRef(false);
  const currentTrackIdRef = useRef('');
  const currentVideoIdRef = useRef('');
  const trackPlayingReadyRef = useRef(false);
  const endedTrackSentRef = useRef('');
  const reportedDurationTrackRef = useRef('');
  const mutedRef = useRef(muted);
  const volumeRef = useRef(volume);

  isHostRef.current = isHost;
  mutedRef.current = muted;
  volumeRef.current = volume;

  const current = musicState?.current || null;
  const queue = Array.isArray(musicState?.queue) ? musicState.queue : [];
  const loopMode = musicState?.loopMode || 'off';
  const roomIsPlaying = Boolean(musicState?.isPlaying && current);
  roomIsPlayingRef.current = roomIsPlaying;
  currentTrackIdRef.current = current?.id ? String(current.id) : '';
  currentVideoIdRef.current = current?.videoId ? String(current.videoId) : '';
  const effectivePlaying = Boolean((roomIsPlaying || localTrack?.url) && !localPaused);
  effectivePlayingRef.current = effectivePlaying;

  const getLiveStartSeconds = () => {
    if (!current) return 0;
    if (!musicState?.isPlaying) return Math.max(0, Number(musicState?.pausedAt || 0));
    const nowMs = musicState?.serverNow ? Number(musicState.serverNow) + (Date.now() - Number(musicState._receivedAt || Date.now())) : Date.now();
    const elapsed = Math.floor((nowMs - Number(musicState?.startedAt || nowMs)) / 1000);
    return Math.max(0, elapsed);
  };

  useEffect(() => {
    if (typeof onPlaybackActiveChange === 'function') {
      onPlaybackActiveChange(effectivePlaying);
    }
  }, [effectivePlaying, onPlaybackActiveChange]);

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

  // Sync local MP3 audio with localPaused
  useEffect(() => {
    const audio = localAudioRef.current;
    if (!audio || !localTrack?.url) return;
    if (localPaused) audio.pause();
    else audio.play().catch(() => {});
  }, [localPaused, localTrack?.url]);

  const emitAction = (payload) => {
    if (!socket || !roomId) return;
    socket.emit('room_music_action', { roomId: String(roomId), ...payload });
  };

  const triggerNextOnce = (trackId) => {
    const tid = String(trackId || currentTrackIdRef.current || '');
    if (!tid || !isHostRef.current) return;
    if (endedTrackSentRef.current === tid) return;
    endedTrackSentRef.current = tid;
    emitAction({ action: 'next', trackId: tid });
  };

  const reportDurationOnce = (trackId, durSec) => {
    const tid = String(trackId || currentTrackIdRef.current || '');
    const dur = Math.ceil(Number(durSec) || 0);
    if (!tid || dur <= 0) return;
    if (reportedDurationTrackRef.current === tid) return;
    reportedDurationTrackRef.current = tid;
    emitAction({ action: 'set_duration', trackId: tid, duration: dur });
  };

  // Initialize hidden background YouTube IFrame API player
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
        width: '200',
        height: '200',
        videoId: current.videoId,
        playerVars: {
          autoplay: effectivePlayingRef.current ? 1 : 0,
          controls: 0,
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
              if (mutedRef.current) event.target.mute();
              else event.target.unMute();

              if (effectivePlayingRef.current) {
                event.target.playVideo();
                // Fast fallback to muted autoplay if browser blocked unmuted autoplay
                setTimeout(() => {
                  try {
                    const st = event.target.getPlayerState?.();
                    if (effectivePlayingRef.current && st !== 1 && st !== 3 && !event.target.isMuted?.()) {
                      event.target.mute();
                      setMuted(true);
                      event.target.playVideo();
                    }
                  } catch {}
                }, 450);
              } else {
                event.target.pauseVideo();
              }
            } catch {}
          },
          onStateChange: (event) => {
            if (cancelled) return;
            const loadedVid = event.target.getVideoData?.()?.video_id;
            if (event.data === 0 && isHostRef.current && trackPlayingReadyRef.current) {
              if (!loadedVid || loadedVid === currentVideoIdRef.current) {
                triggerNextOnce(currentTrackIdRef.current);
              }
            }
            if (event.data === 1) {
              if (!loadedVid || loadedVid === currentVideoIdRef.current) {
                trackPlayingReadyRef.current = true;
                try {
                  const dur = Number(event.target.getDuration?.() || 0);
                  if (dur > 0) {
                    setDuration(dur);
                    reportDurationOnce(currentTrackIdRef.current, dur);
                  }
                } catch {}
              }
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [Boolean(current?.videoId), compact]);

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

  // Sync track, play/pause, and seek on existing background player
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !playerReady || !current?.videoId) return;

    const shouldPlay = roomIsPlaying && !localPaused;
    const trackKey = `${current.id}:${current.videoId}`;
    try {
      if (loadedTrackKeyRef.current !== trackKey) {
        loadedTrackKeyRef.current = trackKey;
        trackPlayingReadyRef.current = false;
        setCurrentTime(0);
        setDuration(0);
        const liveSec = getLiveStartSeconds();
        if (shouldPlay) {
          player.loadVideoById({ videoId: current.videoId, startSeconds: liveSec });
        } else {
          player.cueVideoById({ videoId: current.videoId, startSeconds: liveSec });
        }
        return;
      }

      const ytState = player.getPlayerState?.();
      const liveSec = getLiveStartSeconds();
      if (shouldPlay) {
        if (ytState !== 1 && ytState !== 3) {
          player.playVideo();
        }
      } else if (ytState === 1 || ytState === 3) {
        player.pauseVideo();
      }

      const cur = Number(player.getCurrentTime?.() || 0);
      if (trackPlayingReadyRef.current && Math.abs(cur - liveSec) > 1.5 && !(duration > 0 && liveSec >= duration - 1)) {
        player.seekTo(liveSec, true);
      }
    } catch {}
  }, [playerReady, current?.id, current?.videoId, roomIsPlaying, localPaused, startSeconds]);

  // Sync mute & volume without reloading iframe
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !playerReady) return;
    try {
      player.setVolume(volume);
      if (muted || localPaused) player.mute();
      else player.unMute();
    } catch {}
  }, [playerReady, muted, volume, localPaused]);

  // Poll progress bar while playing and catch tracks that stall 1s before duration
  useEffect(() => {
    if (!playerReady || !current) return;
    const timer = setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const loadedVid = player.getVideoData?.()?.video_id;
        if (loadedVid && loadedVid !== current.videoId) return;
        const ytState = player.getPlayerState?.();
        if (!trackPlayingReadyRef.current) {
          if (roomIsPlayingRef.current && !localPaused && (ytState === -1 || ytState === 2 || ytState === 5)) {
            player.playVideo();
          }
          return;
        }
        const cur = Number(player.getCurrentTime?.() || 0);
        const dur = Number(player.getDuration?.() || 0);
        if (!isSeeking) setCurrentTime(cur);
        if (dur > 0) {
          setDuration(dur);
          reportDurationOnce(current.id, dur);
        }
        if (
          isHostRef.current &&
          roomIsPlayingRef.current &&
          dur > 5 &&
          (cur >= dur - 1.2 || (ytState === 2 && cur >= dur - 2))
        ) {
          triggerNextOnce(current.id);
        } else if (
          roomIsPlayingRef.current &&
          !localPaused &&
          (ytState === -1 || ytState === 2 || ytState === 5) &&
          cur < dur - 2
        ) {
          player.playVideo();
        }
      } catch {}
    }, 500);
    return () => clearInterval(timer);
  }, [playerReady, current?.id, isSeeking]);

  const handleAdd = (playNow = false) => {
    const raw = urlInput.trim();
    const vid = extractYouTubeId(raw);
    if (!vid) {
      setErrorMsg('Valid YouTube link daalo (e.g. youtube.com/watch?v=... ya youtu.be/...)');
      return;
    }
    setErrorMsg('');
    if (playNow) {
      setMuted(false);
      setLocalPaused(false);
    }
    setUrlInput('');

    emitAction({
      action: 'add',
      url: raw,
      videoId: vid,
      title: `YouTube • ${vid}`,
      addedBy: currentUserName || 'Host',
      playNow,
    });

    fetchYouTubeTitle(vid).then((fetchedTitle) => {
      if (fetchedTitle) {
        emitAction({ action: 'set_title', videoId: vid, title: fetchedTitle });
      }
    });
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localTrack?.url) URL.revokeObjectURL(localTrack.url);
    const objectUrl = URL.createObjectURL(file);
    setLocalTrack({ name: file.name, url: objectUrl });
    setLocalPaused(false);
    e.target.value = '';
  };

  const handleLocalToggle = () => {
    const nextPaused = !localPaused;
    setLocalPaused(nextPaused);
    if (!nextPaused) {
      setMuted(false);
      const player = playerRef.current;
      if (player && playerReady) {
        try {
          const liveSec = getLiveStartSeconds();
          player.unMute();
          player.setVolume(volume);
          if (roomIsPlaying) {
            player.seekTo(liveSec, true);
            player.playVideo();
          }
        } catch {}
      }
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

  const hasSong = Boolean(current || localTrack?.url);

  // If member (not host) and no song is playing at all, hide the bar cleanly
  if (!compact && !isHost && !hasSong) {
    return null;
  }

  return (
    <div
      style={{
        position: 'relative',
        zIndex: 10,
        background: compact
          ? 'rgba(15, 23, 42, 0.82)'
          : 'linear-gradient(135deg, #f8fafc 0%, #eff6ff 55%, #fdf2f8 100%)',
        borderBottom: compact ? 'none' : '1px solid #e2e8f0',
        border: compact ? '1px solid rgba(236, 72, 153, 0.28)' : undefined,
        borderRadius: compact ? 12 : 0,
        padding: compact ? '10px' : '8px 12px',
        color: compact ? '#f8fafc' : '#0f172a',
        fontSize: 12,
        boxSizing: 'border-box',
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      {/* Hidden off-screen background YouTube player (never shown as a big box) */}
      {current && !compact && (
        <div
          ref={playerHostRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: -9999,
            top: -9999,
            width: 200,
            height: 200,
            opacity: 0,
            pointerEvents: 'none',
            overflow: 'hidden',
          }}
        />
      )}

      {!current && localTrack?.url && !compact && (
        <audio ref={localAudioRef} autoPlay src={localTrack.url} style={{ display: 'none' }} />
      )}

      {/* Compact Top Music Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 0%', overflow: 'hidden' }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: effectivePlaying
                ? 'linear-gradient(135deg, #0d74e7, #ec4899)'
                : compact
                ? 'rgba(255,255,255,0.12)'
                : '#e2e8f0',
              color: effectivePlaying || compact ? '#ffffff' : '#475569',
              display: 'grid',
              placeItems: 'center',
              fontSize: 13,
              flexShrink: 0,
              boxShadow: effectivePlaying ? '0 0 12px rgba(236, 72, 153, 0.35)' : 'none',
            }}
          >
            {effectivePlaying ? '♫' : '🎵'}
          </div>
          <div style={{ minWidth: 0, flex: '1 1 0%', overflow: 'hidden' }}>
            <div
              style={{
                fontWeight: 700,
                fontSize: '0.8rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                color: compact ? '#f8fafc' : '#0f172a',
              }}
            >
              {current ? current.title : localTrack ? `${localTrack.name} (Local)` : 'Room Music — Add YouTube Song'}
            </div>
            <div
              style={{
                fontSize: '0.68rem',
                color: compact ? '#94a3b8' : '#64748b',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <span>
                {!hasSong
                  ? 'Host can play any YouTube link'
                  : localPaused
                  ? 'Paused for you'
                  : roomIsPlaying
                  ? muted
                    ? 'Playing (Muted) · Tap Listen'
                    : 'Playing live in background'
                  : 'Paused by host'}
              </span>
              {current && duration > 0 && (
                <span>· {formatSec(isSeeking ? seekDraft : currentTime)} / {formatSec(duration)}</span>
              )}
            </div>
          </div>
        </div>

        {/* Action Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {/* Every user gets a Pause / Listen button when a song is active */}
          {hasSong && !compact && (
            <button
              type="button"
              onClick={() => {
                if (muted && !localPaused) {
                  setMuted(false);
                  const player = playerRef.current;
                  if (player && playerReady) {
                    try {
                      player.unMute();
                      player.setVolume(volume);
                      if (roomIsPlaying) player.playVideo();
                    } catch {}
                  }
                } else {
                  handleLocalToggle();
                }
              }}
              style={{
                padding: '5px 11px',
                borderRadius: 999,
                border: 'none',
                background: localPaused || muted
                  ? 'linear-gradient(135deg, #0d74e7, #2563eb)'
                  : '#f1f5f9',
                color: localPaused || muted ? '#ffffff' : '#0f172a',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.74rem',
                boxShadow: localPaused || muted ? '0 2px 8px rgba(13,116,231,0.28)' : 'inset 0 0 0 1px #cbd5e1',
              }}
            >
              {localPaused ? '▶ Listen' : muted ? '🔊 Unmute' : '⏸ Pause'}
            </button>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => setShowControls((s) => !s)}
              style={{
                padding: '5px 11px',
                borderRadius: 999,
                border: 'none',
                background: showControls
                  ? 'linear-gradient(135deg, #7c3aed, #ec4899)'
                  : compact
                  ? 'rgba(255,255,255,0.12)'
                  : '#eef2ff',
                color: showControls || compact ? '#ffffff' : '#4338ca',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.74rem',
              }}
            >
              {showControls ? 'Close ✕' : hasSong ? '🎛 DJ Controls' : '+ Add Song'}
            </button>
          )}
        </div>
      </div>

      {/* Host Collapsible DJ Drawer */}
      {isHost && showControls && (
        <div
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: compact ? '1px solid rgba(255,255,255,0.12)' : '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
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
              placeholder="YouTube link paste karo..."
              style={{
                flex: '1 1 160px',
                minWidth: 0,
                padding: '7px 10px',
                borderRadius: 10,
                border: compact ? '1px solid rgba(255,255,255,0.18)' : '1px solid #cbd5e1',
                background: compact ? '#0b1120' : '#ffffff',
                color: compact ? '#ffffff' : '#0f172a',
                fontSize: '0.8rem',
              }}
            />
            <button
              type="button"
              onClick={() => handleAdd(true)}
              style={{
                padding: '7px 12px',
                borderRadius: 10,
                border: 0,
                background: 'linear-gradient(135deg, #0d74e7, #ec4899)',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.76rem',
              }}
            >
              ▶ Play
            </button>
            <button
              type="button"
              onClick={() => handleAdd(false)}
              style={{
                padding: '7px 11px',
                borderRadius: 10,
                border: 0,
                background: '#7c3aed',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '0.76rem',
              }}
            >
              + Queue
            </button>
            {!compact && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '0.76rem',
                  }}
                >
                  MP3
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
            <div style={{ color: compact ? '#fda4af' : '#dc2626', fontSize: '0.74rem', fontWeight: 600 }}>
              {errorMsg}
            </div>
          )}

          {current && (
            <>
              {!compact && duration > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, color: '#64748b', minWidth: 34 }}>
                    {formatSec(isSeeking ? seekDraft : currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.floor(duration)}
                    value={Math.min(Math.floor(duration), Math.floor(isSeeking ? seekDraft : currentTime))}
                    onChange={(e) => {
                      setIsSeeking(true);
                      setSeekDraft(Number(e.target.value));
                    }}
                    onMouseUp={(e) => handleSeekCommit(e.target.value)}
                    onTouchEnd={(e) => handleSeekCommit(e.target.value)}
                    style={{ flex: 1, accentColor: '#0d74e7', cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: 11, color: '#64748b', minWidth: 34, textAlign: 'right' }}>
                    {formatSec(duration)}
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => emitAction({ action: 'toggle' })}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      border: compact ? '1px solid rgba(255,255,255,0.2)' : '1px solid #cbd5e1',
                      background: compact ? 'rgba(255,255,255,0.08)' : '#ffffff',
                      color: compact ? '#ffffff' : '#0f172a',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.75rem',
                    }}
                  >
                    {roomIsPlaying ? '⏸ Pause All' : '▶ Resume All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => emitAction({ action: 'next' })}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      border: compact ? '1px solid rgba(255,255,255,0.2)' : '1px solid #cbd5e1',
                      background: compact ? 'rgba(255,255,255,0.08)' : '#ffffff',
                      color: compact ? '#ffffff' : '#0f172a',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.75rem',
                    }}
                  >
                    Next ⏭
                  </button>
                  <button
                    type="button"
                    onClick={() => emitAction({ action: 'loop' })}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      border: loopMode !== 'off'
                        ? '1px solid #ec4899'
                        : compact
                        ? '1px solid rgba(255,255,255,0.2)'
                        : '1px solid #cbd5e1',
                      background: loopMode !== 'off'
                        ? 'linear-gradient(135deg, #7c3aed, #ec4899)'
                        : compact
                        ? 'rgba(255,255,255,0.08)'
                        : '#ffffff',
                      color: loopMode !== 'off' || compact ? '#ffffff' : '#0f172a',
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: '0.75rem',
                    }}
                  >
                    {loopMode === 'one' ? '🔂 Loop: One' : loopMode === 'queue' ? '🔁 Loop: Queue' : '🔁 Loop: Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQueue((q) => !q)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      border: compact ? '1px solid rgba(255,255,255,0.2)' : '1px solid #cbd5e1',
                      background: compact ? 'rgba(255,255,255,0.08)' : '#ffffff',
                      color: compact ? '#ffffff' : '#0f172a',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.75rem',
                    }}
                  >
                    Queue ({queue.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => emitAction({ action: 'clear' })}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      border: '1px solid rgba(239,68,68,0.35)',
                      background: 'rgba(239,68,68,0.1)',
                      color: compact ? '#fca5a5' : '#dc2626',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.75rem',
                    }}
                  >
                    Clear
                  </button>
                </div>

                {!compact && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, color: '#64748b' }}>Vol</span>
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
                      style={{ width: 78, accentColor: '#7c3aed', cursor: 'pointer' }}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {showQueue && (
            <div style={{ maxHeight: 120, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {queue.length === 0 ? (
                <div style={{ color: compact ? '#94a3b8' : '#64748b', fontSize: '0.75rem' }}>Queue khali hai.</div>
              ) : (
                queue.map((q, idx) => (
                  <div
                    key={q.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '5px 8px',
                      borderRadius: 8,
                      background: compact ? 'rgba(255,255,255,0.06)' : '#ffffff',
                      border: compact ? 'none' : '1px solid #e2e8f0',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {idx + 1}. {q.title}
                    </span>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => emitAction({ action: 'play_queued', itemId: q.id })}
                        style={{
                          border: 0,
                          background: '#0d74e7',
                          color: '#ffffff',
                          borderRadius: 6,
                          padding: '2px 7px',
                          cursor: 'pointer',
                          fontSize: '0.72rem',
                        }}
                      >
                        ▶
                      </button>
                      <button
                        type="button"
                        onClick={() => emitAction({ action: 'remove', itemId: q.id })}
                        style={{
                          border: 0,
                          background: 'transparent',
                          color: '#ef4444',
                          cursor: 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
