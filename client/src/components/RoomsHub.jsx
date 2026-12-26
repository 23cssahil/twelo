import React, { useEffect, useMemo, useRef, useState } from 'react';
import RoomMusicPlayer, { extractYouTubeId, fetchYouTubeTitle } from './RoomMusicPlayer';

function extractYouTubeIdFromText(text = '') {
  const value = String(text || '');
  const urls = value.match(/https?:\/\/[^\s]+|(?:www\.)?(?:youtube\.com|youtu\.be|music\.youtube\.com)\/[^\s]+/gi) || [];
  for (const u of urls) {
    const id = extractYouTubeId(u);
    if (id) return id;
  }
  return '';
}

function stripYouTubeUrls(text = '') {
  return String(text || '')
    .replace(/https?:\/\/[^\s]*(?:youtube\.com|youtu\.be|youtube-nocookie\.com)[^\s]*/gi, '')
    .replace(/(?:www\.)?(?:youtube\.com|youtu\.be|music\.youtube\.com)\/[^\s]*/gi, '')
    .trim();
}

const ytTitleCache = new Map();
let notoEmojiCache = null;

function playRoomNotifSound(type = 'message') {
  if (typeof window === 'undefined') return;
  try {
    const src = type === 'reply' ? '/sounds/n-sound2.mp3' : '/sounds/n-sound3.mp3';
    const audio = new Audio(src);
    audio.volume = 0.9;
    audio.play().catch(() => {});
  } catch {
    // ignore autoplay restrictions
  }
}

async function fetchNotoAnimatedEmojis() {
  if (notoEmojiCache) return notoEmojiCache;
  try {
    const res = await fetch('https://googlefonts.github.io/noto-emoji-animation/data/api.json');
    if (!res.ok) return [];
    const data = await res.json();
    const icons = Array.isArray(data?.icons) ? data.icons : [];
    notoEmojiCache = icons
      .filter((ic) => ic?.codepoint)
      .map((ic) => {
        const cp = String(ic.codepoint).toLowerCase();
        return {
          codepoint: cp,
          tags: Array.isArray(ic.tags) ? ic.tags : [],
          thumbUrl: `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/128.webp`,
          url: `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.webp`,
        };
      });
    return notoEmojiCache;
  } catch {
    return [];
  }
}

function YouTubeChatPreview({ videoId }) {
  const [title, setTitle] = useState(() => ytTitleCache.get(videoId) || '');

  useEffect(() => {
    if (!videoId || ytTitleCache.has(videoId)) {
      setTitle(ytTitleCache.get(videoId) || '');
      return;
    }
    let cancelled = false;
    fetchYouTubeTitle(videoId).then((t) => {
      if (t) ytTitleCache.set(videoId, t);
      if (!cancelled && t) setTitle(t);
    });
    return () => {
      cancelled = true;
    };
  }, [videoId]);

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

  return (
    <a
      href={watchUrl}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: 'block',
        textDecoration: 'none',
        color: '#831843',
        width: '100%',
        maxWidth: 228,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          borderRadius: 12,
          overflow: 'hidden',
          background: '#1e1b4b',
          boxShadow: '0 2px 8px rgba(131, 24, 67, 0.15)',
        }}
      >
        <img
          src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
          alt={title || 'YouTube Video'}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(0,0,0,0.45) 100%)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <div
            style={{
              width: 38,
              height: 28,
              borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.92)',
              color: '#ffffff',
              display: 'grid',
              placeItems: 'center',
              fontSize: 13,
              boxShadow: '0 2px 10px rgba(0,0,0,0.35)',
            }}
          >
            ▶
          </div>
        </div>
        <span
          style={{
            position: 'absolute',
            bottom: 6,
            right: 6,
            padding: '2px 6px',
            borderRadius: 6,
            background: 'rgba(15, 23, 42, 0.78)',
            color: '#ffffff',
            fontSize: '0.62rem',
            fontWeight: 700,
            letterSpacing: 0.2,
          }}
        >
          YouTube
        </span>
      </div>
      <div
        style={{
          marginTop: 6,
          fontSize: '0.8rem',
          fontWeight: 700,
          lineHeight: 1.28,
          color: '#831843',
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        {title || `🎵 YouTube Song`}
      </div>
    </a>
  );
}

const STORAGE_KEY = 'twelo_rooms_hub_v3';

const SPARKLE_PARTICLES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 3.55 + (i % 4) * 2.1) % 97}%`,
  delay: `${((i * 0.37) % 4.8).toFixed(2)}s`,
  duration: `${(4.5 + (i % 5) * 1.05).toFixed(2)}s`,
  size: 12 + (i % 4) * 3,
  symbol: ['❄', '❅', '✦', '✧', '✨', '♪'][i % 6],
  color: ['#0ea5e9', '#38bdf8', '#6366f1', '#ec4899', '#8b5cf6', '#0284c7'][i % 6],
}));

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

function formatTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderMessageText(text, isMine) {
  const value = String(text || '');
  const parts = value.split(/(https?:\/\/[^\s]+|(?:www\.)?[^\s]+\.[a-z]{2,}[^\s]*)/gi);

  return parts.map((part, idx) => {
    if (!part) return null;
    const isLink = /^(https?:\/\/|www\.)[^\s]+$|^[a-z0-9-]+\.[a-z]{2,}[^\s]*$/i.test(part);
    if (!isLink) return <React.Fragment key={idx}>{part}</React.Fragment>;
    const href = /^https?:\/\//i.test(part) ? part : `https://${part}`;
    return (
      <a
        key={idx}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          color: isMine ? '#e0f2fe' : '#0d74e7',
          textDecoration: 'underline',
          wordBreak: 'break-all',
        }}
      >
        {part}
      </a>
    );
  });
}


const getRoomMsgKey = (m) => {
  if (!m) return '';
  if (m.clientMsgId) return 'c:' + String(m.clientMsgId);
  if (m.clientId) return 'c:' + String(m.clientId);
  if (m._id) return 'id:' + String(m._id);
  if (m.id && !String(m.id).startsWith('tmp_')) return 'id:' + String(m.id);
  const ts = m.createdAt ? Math.floor(new Date(m.createdAt).getTime() / 2000) : 0;
  return 'f:' + String(m.senderId || '') + ':' + String(m.text || '') + ':' + ts;
};

const dedupeRoomMessages = (list = []) => {
  const seen = new Map();
  const out = [];
  for (const m of list) {
    if (!m) continue;
    const keys = [];
    if (m.id) keys.push('id:' + String(m.id));
    if (m._id) keys.push('id:' + String(m._id));
    if (m.clientMsgId) keys.push('c:' + String(m.clientMsgId));
    if (m.clientId) keys.push('c:' + String(m.clientId));
    const fallback = getRoomMsgKey(m);
    if (fallback) keys.push(fallback);

    const existingKey = keys.find((k) => seen.has(k));
    if (existingKey) {
      const existing = seen.get(existingKey);
      if (existing && !existing.senderAvatar && m.senderAvatar) {
        existing.senderAvatar = m.senderAvatar;
      }
      continue;
    }
    const copy = { ...m };
    keys.forEach((k) => seen.set(k, copy));
    out.push(copy);
  }
  return out;
};

export default function RoomsHub({ currentUser, socket, onBackHome, onJoinRoom, onActiveRoomChange }) {
  const userId = useMemo(() => resolveUserId(currentUser), [currentUser]);
  const userName = currentUser?.username || currentUser?.name || 'Member';
  const userAvatar = currentUser?.avatarUrl || currentUser?.avatar || currentUser?.profilePic || '';

  const lastSendRef = useRef({ text: "", at: 0 });
  const [sendingMsg, setSendingMsg] = useState(false);
  const [tab, setTab] = useState('live');
  const [store, setStore] = useState(() => loadInitialStore());
  const [activeRoomId, setActiveRoomId] = useState('');
  const [messagesByRoom, setMessagesByRoom] = useState({});
  const [hasMoreByRoom, setHasMoreByRoom] = useState({});
  const [nextCursorByRoom, setNextCursorByRoom] = useState({});
  const [loadingMoreMsgs, setLoadingMoreMsgs] = useState(false);
  const [liveUsersByRoom, setLiveUsersByRoom] = useState({});
  const [totalRoomHubLive, setTotalRoomHubLive] = useState(0);
  const [menuView, setMenuView] = useState('main');
  const [showDmInbox, setShowDmInbox] = useState(false);
  const [dmWindowMode, setDmWindowMode] = useState('normal'); // 'normal' | 'minimized' | 'maximized'
  const [activeDmUser, setActiveDmUser] = useState(null);
  const [dmByUserId, setDmByUserId] = useState({});
  const [dmInput, setDmInput] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [notoEmojis, setNotoEmojis] = useState(() => notoEmojiCache || []);
  const [emojiSearch, setEmojiSearch] = useState('');
  const [loadingEmojis, setLoadingEmojis] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [roomNotif, setRoomNotif] = useState(null);
  const [typingUsersByRoom, setTypingUsersByRoom] = useState({});
  const [musicByRoom, setMusicByRoom] = useState({});
  const [isMusicSparkling, setIsMusicSparkling] = useState(false);
  const [queuedChatMsgIds, setQueuedChatMsgIds] = useState({});
  const messagesContainerRef = useRef(null);
  const skipAutoScrollRef = useRef(false);
  const roomTypingTimersRef = useRef({});
  const lastRoomTypingEmitRef = useRef(0);
  const emitRoomTyping = (isTyping) => {
    if (!socket || !activeRoomId || !userId) return;
    const roomKey = String(activeRoomId);
    const uname = String(currentUser?.username || currentUser?.name || '').replace(/^@/, '').trim();
    if (isTyping) {
      const now = Date.now();
      if (now - lastRoomTypingEmitRef.current < 900) return;
      lastRoomTypingEmitRef.current = now;
      socket.emit('room_typing', {
        roomId: roomKey,
        userId: String(userId),
        username: uname,
        isTyping: true,
      });
    } else {
      lastRoomTypingEmitRef.current = 0;
      socket.emit('room_stop_typing', {
        roomId: roomKey,
        userId: String(userId),
        username: uname,
        isTyping: false,
      });
    }
  };
const activeTypingLabel = useMemo(() => {
    if (!activeRoomId) return '';
    const map = (typingUsersByRoom && typingUsersByRoom[activeRoomId]) || {};
    const names = Object.values(map).filter(Boolean);
    if (!names.length) return '';
    if (names.length === 1) return '@' + names[0] + ' typing…';
    if (names.length === 2) return '@' + names[0] + ', @' + names[1] + ' typing…';
    return '@' + names[0] + ' +' + (names.length - 1) + ' typing…';
  }, [typingUsersByRoom, activeRoomId]);
  const [chatInput, setChatInput] = useState('');
  const [showRoomMenu, setShowRoomMenu] = useState(false);

  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('Hangout');
  const [maxMembers, setMaxMembers] = useState(8);
  const [isLocked, setIsLocked] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');

  const [editTitle, setEditTitle] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editMaxMembers, setEditMaxMembers] = useState(8);
  const [editPasscode, setEditPasscode] = useState('');

  const [unlockInputs, setUnlockInputs] = useState({});
  const [statusMsg, setStatusMsg] = useState('');

  const chatEndRef = useRef(null);
  const chatInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const swipeTouchRef = useRef({ x: 0, y: 0, msgId: '' });
  const notifSwipeRef = useRef({ x: 0, y: 0 });
  const notifTimerRef = useRef(null);

  const rooms = useMemo(() => storeToList(store), [store]);
  const hostedRoomId = userId ? store.byHost[userId] : '';
  const myHostedRoom = hostedRoomId ? store.byId[hostedRoomId] : null;
  const dedupedActiveMessages = useMemo(() => {
    const raw = (activeRoomId && messagesByRoom && messagesByRoom[activeRoomId]) || [];
    return dedupeRoomMessages(Array.isArray(raw) ? raw : []);
  }, [messagesByRoom, activeRoomId]);
  const activeRoom = activeRoomId ? store.byId[activeRoomId] : null;
  const activeMessages = activeRoomId ? messagesByRoom[activeRoomId] || [] : [];

  const isOwner = (room) => {
    if (!room) return false;
    const rid = String(room.id || room.roomId || room._id || "");
    if (hostedRoomId && rid && String(hostedRoomId) === rid) return true;
    const candidates = [
      userId, currentUser?._id, currentUser?.id, currentUser?.uid, currentUser?.email, currentUser?.username,
    ].filter(Boolean).map((v) => String(v).trim().toLowerCase());
    if (!candidates.length) return false;
    const roomIds = [
      room.hostId, room.creatorId, room.createdBy, room.ownerId, room.userId,
      room.host?.id, room.host?._id, room.creator?.id, room.creator?._id,
    ].filter(Boolean).map((v) => String(v).trim().toLowerCase());
    if (roomIds.some((id) => candidates.includes(id))) return true;
    if (room.hostName && currentUser?.username && String(room.hostName).trim().toLowerCase() === String(currentUser.username).trim().toLowerCase()) return true;
    return false;
  };

  const commitStore = (updater) => {
    setStore((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      persistStore(next);
      return next;
    });
  };

  useEffect(() => {
    onActiveRoomChange?.(Boolean(activeRoomId));
    if (!activeRoomId || !socket) return;
    const roomToLeave = activeRoomId;
    return () => {
      socket.emit('leave_custom_room', { roomId: roomToLeave });
    };
  }, [activeRoomId]);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchNotoAnimatedEmojis().then((list) => {
        if (list.length > 0) setNotoEmojis(list);
      });
    }, 800);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!myHostedRoom) return;
    setEditTitle(myHostedRoom.title || '');
    setEditTopic(myHostedRoom.topic || 'General');
    setEditMaxMembers(myHostedRoom.maxMembers || 8);
    setEditPasscode(myHostedRoom.passcode || '');
  }, [myHostedRoom?.id, myHostedRoom?.title, myHostedRoom?.topic, myHostedRoom?.maxMembers, myHostedRoom?.passcode]);

  useEffect(() => {
    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false;
      return;
    }
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeRoomId, activeMessages.length]);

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

    const handleHistory = ({ roomId, messages, hasMore, nextCursor } = {}) => {
      if (!roomId || !Array.isArray(messages)) return;
      setMessagesByRoom((prev) => ({ ...prev, [roomId]: messages }));
      if (typeof hasMore === 'boolean') {
        setHasMoreByRoom((prev) => ({ ...prev, [roomId]: hasMore }));
      }
      if (nextCursor !== undefined) {
        setNextCursorByRoom((prev) => ({ ...prev, [roomId]: nextCursor }));
      }
    };

    const handleMessageReceived = ({ roomId, message } = {}) => {
      if (!roomId || !message) return;
      setMessagesByRoom((prev) => {
        const current = prev[roomId] || [];
        if (current.some((m) => m.id === message.id)) return prev;

        const msgTs = message.createdAt ? new Date(message.createdAt).getTime() : Date.now();
        const optimisticIdx = current.findIndex((m) => {
          if (message.clientMsgId && m.clientMsgId && m.clientMsgId === message.clientMsgId) return true;
          if (
            String(m.id || '').startsWith('msg_') &&
            String(m.senderId) === String(message.senderId) &&
            String(m.text || '').trim() === String(message.text || '').trim()
          ) {
            const mTs = m.createdAt ? new Date(m.createdAt).getTime() : msgTs;
            return Math.abs(msgTs - mTs) < 8000;
          }
          return false;
        });

        if (optimisticIdx !== -1) {
          const updated = [...current];
          updated[optimisticIdx] = {
            ...updated[optimisticIdx],
            ...message,
            senderAvatar: message.senderAvatar || updated[optimisticIdx].senderAvatar || '',
          };
          return { ...prev, [roomId]: updated };
        }

        return { ...prev, [roomId]: [...current, message] };
      });

      const isIncoming = !message.isSystem && String(message.senderId) !== String(userId);
      if (isIncoming && String(roomId) === String(activeRoomId)) {
        const myCleanName = String(userName || '').replace(/^@/, '').trim().toLowerCase();
        const isReplyToMe =
          Boolean(message.replyTo?.senderId && String(message.replyTo.senderId) === String(userId)) ||
          Boolean(myCleanName && message.replyTo?.senderName && String(message.replyTo.senderName).toLowerCase() === myCleanName);
        const mentionsList = Array.isArray(message.mentions) ? message.mentions : [];
        const isTaggedMe =
          Boolean(myCleanName && mentionsList.includes(myCleanName)) ||
          Boolean(myCleanName && String(message.text || '').toLowerCase().includes(`@${myCleanName}`));

        if (isReplyToMe || isTaggedMe) {
          playRoomNotifSound('reply');
          setRoomNotif({
            id: message.id,
            senderName: message.senderName || 'Member',
            senderAvatar: message.senderAvatar || '',
            type: isReplyToMe ? 'reply' : 'tag',
            text: message.emojiUrl ? 'Sent an animated emoji' : (message.text || ''),
          });
          if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
          notifTimerRef.current = setTimeout(() => setRoomNotif(null), 4500);
        } else {
          playRoomNotifSound('message');
        }
      }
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
        setShowRoomMenu(false);
        setStatusMsg('Host ne room close kar diya.');
      }
    };

    const handleRoomError = (err) => {
      setStatusMsg(typeof err === 'string' ? err : err?.message || 'Room action failed');
    };

    const applyRoomTyping = (payload = {}, forceStop = false) => {
      const roomKey = String(payload.roomId || payload.room || '').trim();
      const senderKey = String(payload.userId || payload.senderId || '').trim();
      const uname = String(payload.username || payload.senderName || '').replace(/^@/, '').trim();
      if (!roomKey || !senderKey || senderKey === String(userId)) return;

      const timerKey = roomKey + ':' + senderKey;
      if (roomTypingTimersRef.current[timerKey]) {
        clearTimeout(roomTypingTimersRef.current[timerKey]);
        delete roomTypingTimersRef.current[timerKey];
      }

      const active = !forceStop && payload.isTyping !== false;
      setTypingUsersByRoom((prev) => {
        const nextRoom = { ...(prev[roomKey] || {}) };
        if (active && uname) nextRoom[senderKey] = uname;
        else delete nextRoom[senderKey];
        return { ...prev, [roomKey]: nextRoom };
      });

      if (active && uname) {
        roomTypingTimersRef.current[timerKey] = setTimeout(() => {
          setTypingUsersByRoom((prev) => {
            const nextRoom = { ...(prev[roomKey] || {}) };
            delete nextRoom[senderKey];
            return { ...prev, [roomKey]: nextRoom };
          });
        }, 2800);
      }
    };

    const handleRoomTyping = (payload) => applyRoomTyping(payload, false);
    const handleRoomStopTyping = (payload) => applyRoomTyping(payload, true);
    const handleRoomMusicState = (payload = {}) => {
      const roomKey = String(payload.roomId || '').trim();
      if (!roomKey) return;
      const musicObj = payload.music
        ? { ...payload.music, serverNow: payload.serverNow || Date.now(), _receivedAt: Date.now() }
        : null;
      setMusicByRoom((prev) => ({ ...prev, [roomKey]: musicObj }));
    };

    const handleRoomLiveUsers = (payload = {}) => {
      const roomKey = String(payload.roomId || '').trim();
      if (!roomKey) return;
      setLiveUsersByRoom((prev) => ({
        ...prev,
        [roomKey]: {
          count: Number(payload.count) || (Array.isArray(payload.users) ? payload.users.length : 0),
          users: Array.isArray(payload.users) ? payload.users : [],
        },
      }));
    };

    const handleRoomHubTotalLive = (payload = {}) => {
      setTotalRoomHubLive(Math.max(0, Number(payload?.totalLive) || 0));
    };

    const handleRoomSystemEvent = (payload = {}) => {
      const roomKey = String(payload.roomId || '').trim();
      if (!roomKey || !payload.text) return;
      const sysMsg = {
        id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        roomId: roomKey,
        isSystem: true,
        systemType: payload.type === 'leave' ? 'leave' : 'join',
        text: payload.text,
        createdAt: payload.createdAt || new Date().toISOString(),
      };
      setMessagesByRoom((prev) => ({
        ...prev,
        [roomKey]: [...(prev[roomKey] || []), sysMsg],
      }));
    };

    const handleRoomDmsHistory = ({ dms } = {}) => {
      if (!Array.isArray(dms) || dms.length === 0) return;
      setDmByUserId((prev) => {
        const next = { ...prev };
        for (const dm of dms) {
          const fromId = String(dm.fromUserId || '').trim();
          const toId = String(dm.toUserId || '').trim();
          if (!fromId || !toId) continue;
          const isFromMe = fromId === String(userId);
          const peerId = isFromMe ? toId : fromId;
          const existing = next[peerId] || {
            user: {
              userId: peerId,
              username: isFromMe ? (dm.toUsername || 'Member') : (dm.fromUsername || 'Member'),
              avatarUrl: isFromMe ? (dm.toAvatar || '') : (dm.fromAvatar || ''),
            },
            messages: [],
            unread: 0,
          };
          if (!existing.messages.some((m) => m.id === dm.id)) {
            next[peerId] = {
              ...existing,
              messages: [...existing.messages, dm],
            };
          }
        }
        return next;
      });
    };

    const handleRoomDmReceived = (dm = {}) => {
      const fromId = String(dm.fromUserId || '').trim();
      const toId = String(dm.toUserId || '').trim();
      if (!fromId || !toId || !dm.text) return;
      const isFromMe = fromId === String(userId);
      const peerId = isFromMe ? toId : fromId;
      setDmByUserId((prev) => {
        const existing = prev[peerId] || {
          user: {
            userId: peerId,
            username: isFromMe ? (prev[peerId]?.user?.username || 'Member') : (dm.fromUsername || 'Member'),
            avatarUrl: isFromMe ? (prev[peerId]?.user?.avatarUrl || '') : (dm.fromAvatar || ''),
          },
          messages: [],
          unread: 0,
        };
        if (existing.messages.some((m) => m.id === dm.id)) return prev;
        const shouldIncUnread = !isFromMe && (!showDmInbox || String(activeDmUser?.userId) !== peerId);
        return {
          ...prev,
          [peerId]: {
            ...existing,
            user: {
              userId: peerId,
              username: isFromMe ? existing.user.username : (dm.fromUsername || existing.user.username),
              avatarUrl: isFromMe ? existing.user.avatarUrl : (dm.fromAvatar || existing.user.avatarUrl),
            },
            messages: [...existing.messages, dm],
            unread: shouldIncUnread ? (existing.unread || 0) + 1 : existing.unread || 0,
          },
        };
      });
    };

    socket.on('live_rooms_update', handleLiveRooms);
    socket.on('room_messages_history', handleHistory);
    socket.on('room_message_received', handleMessageReceived);
    socket.on('room_closed', handleRoomClosed);
    socket.on('rooms_hub_error', handleRoomError);
    socket.on('room_typing', handleRoomTyping);
    socket.on('room_stop_typing', handleRoomStopTyping);
    socket.on('room_music_state', handleRoomMusicState);
    socket.on('room_live_users', handleRoomLiveUsers);
    socket.on('roomshub_total_live', handleRoomHubTotalLive);
    socket.on('room_system_event', handleRoomSystemEvent);
    socket.on('room_dms_history', handleRoomDmsHistory);
    socket.on('room_dm_received', handleRoomDmReceived);

    const onConnectGetRooms = () => {
      socket.emit('get_live_rooms', { userId });
      socket.emit('get_roomshub_total_live');
      if (userId) socket.emit('get_room_dms', { userId });
    };
    socket.on('connect', onConnectGetRooms);

    if (socket.connected) {
      onConnectGetRooms();
    }

    return () => {
      socket.off('live_rooms_update', handleLiveRooms);
      socket.off('room_messages_history', handleHistory);
      socket.off('room_message_received', handleMessageReceived);
      socket.off('room_closed', handleRoomClosed);
      socket.off('rooms_hub_error', handleRoomError);
      socket.off('room_typing', handleRoomTyping);
      socket.off('room_stop_typing', handleRoomStopTyping);
      socket.off('room_music_state', handleRoomMusicState);
      socket.off('room_live_users', handleRoomLiveUsers);
      socket.off('roomshub_total_live', handleRoomHubTotalLive);
      socket.off('room_system_event', handleRoomSystemEvent);
      socket.off('room_dms_history', handleRoomDmsHistory);
      socket.off('room_dm_received', handleRoomDmReceived);
      socket.off('connect', onConnectGetRooms);
      Object.values(roomTypingTimersRef.current).forEach((t) => clearTimeout(t));
      roomTypingTimersRef.current = {};
    };
  }, [socket, userId, activeRoomId]);

  
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlRoomId = params.get('room');
    const urlCode = params.get('code') || '';
    if (urlRoomId || urlCode) {
      try {
        sessionStorage.setItem('twelo_pending_room_invite', JSON.stringify({ room: urlRoomId || '', code: urlCode }));
      } catch {}
    }
    if (!userId) return;

    let targetRoomId = urlRoomId;
    let targetCode = urlCode;
    if (!targetRoomId && !targetCode) {
      try {
        const raw = sessionStorage.getItem('twelo_pending_room_invite');
        if (raw) {
          const parsed = JSON.parse(raw);
          targetRoomId = parsed?.room || '';
          targetCode = parsed?.code || '';
        }
      } catch {}
    }
    if (!targetRoomId && !targetCode) return;

    const target =
      (targetRoomId && store.byId[targetRoomId]) ||
      rooms.find((r) => targetCode && String(r.inviteCode).toUpperCase() === targetCode.toUpperCase());

    if (target) {
      try {
        sessionStorage.removeItem('twelo_pending_room_invite');
      } catch {}
      if (targetCode) {
        setUnlockInputs((prev) => ({ ...prev, [target.id]: targetCode }));
      }
      setActiveRoomId(target.id);
      if (urlRoomId || urlCode) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, [store.byId, rooms, userId]);

  
  /* ROOMS_HUB_SYNC_FIX */
  useEffect(() => {
    if (!activeRoomId) return;
    let cancelled = false;

    const loadHistory = async () => {
      try {
        const res = await fetch(`/api/rooms-hub/${encodeURIComponent(activeRoomId)}/messages?limit=20`);
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.messages || []);
        if (cancelled) return;
        if (typeof data?.hasMore === 'boolean') {
          setHasMoreByRoom((prev) => ({ ...prev, [activeRoomId]: data.hasMore }));
        }
        if (data?.nextCursor !== undefined) {
          setNextCursorByRoom((prev) => ({ ...prev, [activeRoomId]: data.nextCursor }));
        }
        if (typeof setMessagesByRoom === 'function') {
          setMessagesByRoom((prev) => {
            const existing = Array.isArray(prev?.[activeRoomId]) ? prev[activeRoomId] : [];
            const merged = typeof dedupeRoomMessages === 'function'
              ? dedupeRoomMessages([...list, ...existing])
              : [...list, ...existing];
            return { ...(prev || {}), [activeRoomId]: merged };
          });
        }
      } catch (_) {}
    };

    if (!socket?.connected) {
      loadHistory();
    }

    if (socket) {
      const rejoin = () => {
        if (!userId) return;
        socket.emit('join_custom_room', {
          roomId: activeRoomId,
          userId,
          username: userName,
          avatarUrl: userAvatar,
          passcode: (typeof unlockInputs !== 'undefined' && unlockInputs?.[activeRoomId]) || '',
        });
        socket.emit('get_room_live_users', { roomId: activeRoomId });
        socket.emit('get_room_dms', { userId });
      };
      if (socket.connected) rejoin();
      socket.on('connect', rejoin);
      return () => {
        cancelled = true;
        socket.off('connect', rejoin);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [activeRoomId, socket, userId]);

  const handleCreateRoom = (e) => {
    e.preventDefault();
    if (!userId) {
      setStatusMsg('Apni valid User ID ke saath sign in karo.');
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const cleanYtUrl = youtubeUrl.trim();
    const ytId = cleanYtUrl ? extractYouTubeId(cleanYtUrl) : '';
    if (cleanYtUrl && !ytId) {
      setStatusMsg('Valid YouTube link daalo (e.g. youtube.com/watch?v=... ya youtu.be/...)');
      return;
    }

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
      youtubeUrl: ytId ? cleanYtUrl : '',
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

    if (ytId) {
      const now = Date.now();
      setMusicByRoom((prev) => ({
        ...prev,
        [roomId]: {
          current: {
            id: `${now}-init`,
            videoId: ytId,
            url: `https://www.youtube.com/watch?v=${ytId}`,
            title: `YouTube • ${ytId}`,
            addedBy: userName,
          },
          queue: [],
          isPlaying: true,
          startedAt: now,
          pausedAt: 0,
        },
      }));
    }

    if (socket?.connected) {
      socket.emit('create_room', { room: newRoom, hostId: userId, userId });
    }

    setTitle('');
    setPasscode('');
    setIsLocked(false);
    setYoutubeUrl('');
    setStatusMsg(`"${newRoom.title}" Live Rooms mein add ho gaya. Share button se invite bhejo.`);
    if (ytId) {
      setActiveRoomId(newRoom.id);
    } else {
      setTab('live');
    }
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
    if (activeRoomId === room.id) {
      setActiveRoomId('');
      setShowRoomMenu(false);
    }
    if (socket?.connected) {
      socket.emit('close_room', { roomId: room.id, hostId: userId });
    }
    setStatusMsg('Room close kar diya gaya.');
  };

  const handleShareRoom = async (room) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = `${origin}/?room=${encodeURIComponent(room.id)}&code=${encodeURIComponent(room.inviteCode || '')}`;
    const shareText = `Twelo Room join karo: "${room.title}" | Code: ${room.inviteCode}`;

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
    setShowRoomMenu(false);
    setActiveRoomId(room.id);
    onJoinRoom?.(room);
  };

  const triggerReplyToMessage = (msg, insertMention = false) => {
    if (!msg || msg.isSystem) return;
    const targetName = String(msg.senderName || 'Member').replace(/^@/, '').trim();
    setReplyingTo({
      messageId: String(msg.id || msg._id || ''),
      senderId: String(msg.senderId || ''),
      senderName: targetName,
      text: msg.emojiUrl ? 'Animated emoji' : String(msg.text || '').slice(0, 120),
      emojiUrl: msg.emojiUrl || '',
    });
    if (insertMention && targetName) {
      setChatInput((prev) => {
        const prefix = `@${targetName} `;
        return prev.startsWith(prefix) ? prev : `${prefix}${prev}`;
      });
    }
    setTimeout(() => chatInputRef.current?.focus(), 40);
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!activeRoom || !userId) return;
    const cleanText = chatInput.trim();
    if (!cleanText) return;

    const currentReply = replyingTo;
    const clientMsgId = `cm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const localMsg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      clientMsgId,
      roomId: activeRoom.id,
      senderId: userId,
      senderName: userName,
      senderAvatar: userAvatar,
      text: cleanText,
      replyTo: currentReply || null,
      createdAt: new Date().toISOString(),
    };

    setMessagesByRoom((prev) => ({
      ...prev,
      [activeRoom.id]: [...(prev[activeRoom.id] || []), localMsg],
    }));

    if (socket?.connected) {
      socket.emit('send_room_message', {
        roomId: activeRoom.id,
        clientMsgId,
        senderId: userId,
        senderName: userName,
        senderAvatar: userAvatar,
        text: cleanText,
        replyTo: currentReply || undefined,
      });
    
    socket.emit('room_stop_typing', { roomId: activeRoomId, userId });}
    setChatInput('');
    setReplyingTo(null);
  };

  const handleAddChatSongToQueue = (msg, videoId, playNow = false) => {
    if (!socket || !activeRoomId || !videoId) return;
    const msgKey = String(msg.id || msg._id || videoId);
    setQueuedChatMsgIds((prev) => ({ ...prev, [msgKey]: playNow ? 'playing' : 'queued' }));
    socket.emit('room_music_action', {
      roomId: String(activeRoomId),
      action: 'add',
      url: `https://www.youtube.com/watch?v=${videoId}`,
      videoId,
      title: `YouTube • ${videoId}`,
      addedBy: msg.senderName || userName || 'Host',
      playNow,
    });
    setStatusMsg(playNow ? '▶ Song play ho raha hai!' : '✓ Song queue me add ho gaya!');
    fetchYouTubeTitle(videoId).then((title) => {
      if (title) {
        socket.emit('room_music_action', {
          roomId: String(activeRoomId),
          action: 'set_title',
          videoId,
          title,
        });
      }
    });
  };

  const handleOpenEmojiPicker = async () => {
    const next = !showEmojiPicker;
    setShowEmojiPicker(next);
    if (next && notoEmojis.length === 0 && !loadingEmojis) {
      setLoadingEmojis(true);
      const list = await fetchNotoAnimatedEmojis();
      setNotoEmojis(list);
      setLoadingEmojis(false);
    }
  };

  const handleSendAnimatedEmoji = (emojiUrl) => {
    if (!activeRoom || !userId || !emojiUrl) return;
    const currentReply = replyingTo;
    const clientMsgId = `cm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const localMsg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      clientMsgId,
      roomId: activeRoom.id,
      senderId: userId,
      senderName: userName,
      senderAvatar: userAvatar,
      text: '',
      emojiUrl,
      replyTo: currentReply || null,
      createdAt: new Date().toISOString(),
    };
    setMessagesByRoom((prev) => ({
      ...prev,
      [activeRoom.id]: [...(prev[activeRoom.id] || []), localMsg],
    }));
    if (socket?.connected) {
      socket.emit('send_room_message', {
        roomId: activeRoom.id,
        clientMsgId,
        senderId: userId,
        senderName: userName,
        senderAvatar: userAvatar,
        text: '',
        emojiUrl,
        replyTo: currentReply || undefined,
      });
    }
    setReplyingTo(null);
    setShowEmojiPicker(false);
  };

  const handleAttachPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeRoom || !userId) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const localMsg = {
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        roomId: activeRoom.id,
        senderId: userId,
        senderName: userName,
        senderAvatar: userAvatar,
        text: '',
        imageUrl: dataUrl,
        createdAt: new Date().toISOString(),
      };
      setMessagesByRoom((prev) => ({
        ...prev,
        [activeRoom.id]: [...(prev[activeRoom.id] || []), localMsg],
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const loadOlderMessages = async () => {
    if (!activeRoomId || loadingMoreMsgs || !hasMoreByRoom[activeRoomId]) return;
    const cursor = nextCursorByRoom[activeRoomId];
    if (!cursor) return;
    const container = messagesContainerRef.current;
    const prevScrollHeight = container ? container.scrollHeight : 0;
    const prevScrollTop = container ? container.scrollTop : 0;

    setLoadingMoreMsgs(true);
    try {
      const res = await fetch(
        `/api/rooms-hub/${encodeURIComponent(activeRoomId)}/messages?limit=20&before=${encodeURIComponent(cursor)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      const older = Array.isArray(data?.messages) ? data.messages : [];
      setHasMoreByRoom((prev) => ({ ...prev, [activeRoomId]: Boolean(data?.hasMore) }));
      setNextCursorByRoom((prev) => ({ ...prev, [activeRoomId]: data?.nextCursor || null }));
      if (older.length > 0) {
        skipAutoScrollRef.current = true;
        setMessagesByRoom((prev) => {
          const existing = Array.isArray(prev?.[activeRoomId]) ? prev[activeRoomId] : [];
          return { ...prev, [activeRoomId]: dedupeRoomMessages([...older, ...existing]) };
        });
        requestAnimationFrame(() => {
          if (messagesContainerRef.current) {
            const newScrollHeight = messagesContainerRef.current.scrollHeight;
            messagesContainerRef.current.scrollTop = prevScrollTop + (newScrollHeight - prevScrollHeight);
          }
        });
      }
    } catch {
      // ignore pagination errors
    } finally {
      setLoadingMoreMsgs(false);
    }
  };

  if (activeRoom) {
    const owner = isOwner(activeRoom);
    const liveRoomInfo = liveUsersByRoom[String(activeRoomId)] || { count: 1, users: [] };
    const liveUsersList = liveRoomInfo.users || [];
    const liveUsersCount = Math.max(1, liveUsersList.length || Number(liveRoomInfo.count) || 1);
    const totalDmUnread = Object.values(dmByUserId).reduce((acc, item) => acc + (Number(item?.unread) || 0), 0);
    const openDmWithUser = (targetUser) => {
      if (!targetUser?.userId) return;
      const pid = String(targetUser.userId);
      setDmByUserId((prev) => ({
        ...prev,
        [pid]: {
          user: targetUser,
          messages: prev[pid]?.messages || [],
          unread: 0,
        },
      }));
      setActiveDmUser(targetUser);
      setDmWindowMode('normal');
      setShowDmInbox(true);
      setShowRoomMenu(false);
    };
    const handleSendDm = (e) => {
      e.preventDefault();
      if (!activeDmUser?.userId || !dmInput.trim() || !socket?.connected) return;
      socket.emit('room_dm_send', {
        roomId: activeRoomId,
        toUserId: activeDmUser.userId,
        toUsername: activeDmUser.username || 'Member',
        toAvatar: activeDmUser.avatarUrl || '',
        fromUserId: userId,
        fromUsername: userName,
        fromAvatar: userAvatar,
        text: dmInput.trim(),
      });
      setDmInput('');
    };
    const isRoomHost = Boolean(
      owner ||
      isOwner(activeRoom) ||
      (hostedRoomId && activeRoomId && String(hostedRoomId) === String(activeRoomId)) ||
      (myHostedRoom && activeRoomId && String(myHostedRoom.id || myHostedRoom._id || '') === String(activeRoomId)) ||
      (userId && activeRoom && [
        activeRoom.hostId, activeRoom.creatorId, activeRoom.createdBy, activeRoom.ownerId, activeRoom.userId,
        activeRoom.host?.id, activeRoom.host?._id, activeRoom.creator?.id, activeRoom.creator?._id,
      ].some((v) => v != null && String(v).trim().toLowerCase() === String(userId).trim().toLowerCase()))
    );

    return (
      <div
        style={{
          minHeight: '100dvh',
          background: '#f1f5f9',
          display: 'flex',
          justifyContent: 'center',
          padding: 0,
        }}
      >
        <style>{`
          @keyframes tweloSparkleFall {
            0% {
              transform: translateY(-20px) translateX(0px) scale(0.75) rotate(0deg);
              opacity: 0;
            }
            12% {
              opacity: 0.9;
            }
            50% {
              transform: translateY(45vh) translateX(12px) scale(1.08) rotate(160deg);
              opacity: 0.75;
            }
            88% {
              opacity: 0.5;
            }
            100% {
              transform: translateY(92vh) translateX(-10px) scale(0.7) rotate(320deg);
              opacity: 0;
            }
          }
        `}</style>
        <div
          style={{
            width: '100%',
            maxWidth: 'min(760px, 100vw)',
            height: '100dvh',
            background: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 8px 30px rgba(15,23,42,0.08)',
            position: 'relative',
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          {/* Falling Snow & Sparkles Overlay (above chat bg, pointer-events: none) */}
          {isMusicSparkling && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                overflow: 'hidden',
                zIndex: 8,
              }}
            >
              {SPARKLE_PARTICLES.map((sp) => (
                <span
                  key={sp.id}
                  style={{
                    position: 'absolute',
                    top: -24,
                    left: sp.left,
                    fontSize: sp.size,
                    color: sp.color,
                    textShadow: `0 1px 6px ${sp.color}66`,
                    animation: `tweloSparkleFall ${sp.duration} linear ${sp.delay} infinite`,
                    userSelect: 'none',
                    willChange: 'transform, opacity',
                  }}
                >
                  {sp.symbol}
                </span>
              ))}
            </div>
          )}

          {/* Top Pop-up Notification Banner for Reply / Tag (Swipeable to dismiss) */}
          {roomNotif && (
            <div
              onTouchStart={(e) => {
                const t = e.touches?.[0];
                if (t) notifSwipeRef.current = { x: t.clientX, y: t.clientY };
              }}
              onTouchEnd={(e) => {
                const t = e.changedTouches?.[0];
                if (!t) return;
                const dx = Math.abs(t.clientX - notifSwipeRef.current.x);
                const dy = t.clientY - notifSwipeRef.current.y;
                if (dx > 40 || dy < -25) {
                  setRoomNotif(null);
                }
              }}
              style={{
                position: 'absolute',
                top: 10,
                left: 12,
                right: 12,
                zIndex: 45,
                background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
                color: '#ffffff',
                borderRadius: 14,
                padding: '10px 12px',
                boxShadow: '0 10px 28px rgba(15,23,42,0.28)',
                border: '1px solid rgba(236, 72, 153, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                touchAction: 'pan-y',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    overflow: 'hidden',
                    background: 'linear-gradient(135deg, #ec4899, #7c3aed)',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {roomNotif.senderAvatar ? (
                    <img src={roomNotif.senderAvatar} alt={roomNotif.senderName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    String(roomNotif.senderName || 'M').slice(0, 2).toUpperCase()
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#f9a8d4' }}>
                    @{roomNotif.senderName} {roomNotif.type === 'reply' ? 'replied to your message' : 'tagged you'}
                  </div>
                  {roomNotif.text && (
                    <div style={{ fontSize: '0.74rem', color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {roomNotif.text}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRoomNotif(null)}
                style={{ border: 'none', background: 'rgba(255,255,255,0.14)', color: '#ffffff', borderRadius: '50%', width: 24, height: 24, cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700, flexShrink: 0 }}
              >
                ✕
              </button>
            </div>
          )}

          {/* Top Bar: Twelo Signature Header + Top Music Bar */}
          <div style={{ position: 'relative', zIndex: 12, background: '#ffffff', flexShrink: 0, width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                background: '#ffffff',
                borderBottom: '1px solid #e5e7eb',
                gap: 8,
                width: '100%',
                minWidth: 0,
                boxSizing: 'border-box',
              }}
            >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <button
                type="button"
                aria-label="Back to rooms"
                onClick={() => {
                  setActiveRoomId('');
                  setShowRoomMenu(false);
                }}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  color: '#0f172a',
                  fontSize: '1.2rem',
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                ←
              </button>

              <button
                type="button"
                title="Personal Messages"
                aria-label="Personal Messages"
                onClick={() => {
                  setShowDmInbox((prev) => !prev);
                  setShowRoomMenu(false);
                }}
                style={{
                  position: 'relative',
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: showDmInbox
                    ? 'linear-gradient(135deg, #7c3aed, #ec4899)'
                    : 'linear-gradient(135deg, #0d74e7, #2563eb)',
                  color: '#ffffff',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                  boxShadow: '0 3px 10px rgba(13,116,231,0.28)',
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                {totalDmUnread > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -3,
                      right: -3,
                      minWidth: 17,
                      height: 17,
                      padding: '0 4px',
                      borderRadius: 999,
                      background: '#ef4444',
                      color: '#ffffff',
                      fontSize: '0.65rem',
                      fontWeight: 800,
                      display: 'grid',
                      placeItems: 'center',
                      border: '2px solid #ffffff',
                    }}
                  >
                    {totalDmUnread}
                  </span>
                )}
              </button>

              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '0.98rem',
                    color: '#0f172a',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeRoom.title}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span>🟢 {liveUsersCount} Live</span>
                  <span>· @{activeRoom.hostName} · {activeRoom.inviteCode}</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#0f172a' }}>
              <button
                type="button"
                title="Share invite"
                onClick={() => handleShareRoom(activeRoom)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#0f172a',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                }}
              >
                ↗
              </button>
              <button
                type="button"
                title="Room menu"
                aria-label="Room menu"
                onClick={() => {
                  setShowRoomMenu((prev) => {
                    if (!prev) setMenuView('main');
                    return !prev;
                  });
                }}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  border: 'none',
                  background: showRoomMenu ? '#0d74e7' : '#f1f5f9',
                  color: showRoomMenu ? '#ffffff' : '#0f172a',
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
                  <line x1="4" y1="6" x2="20" y2="6" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="18" x2="20" y2="18" />
                </svg>
              </button>
            </div>
            </div>

            <RoomMusicPlayer
              roomId={activeRoomId}
              socket={socket}
              isHost={isRoomHost}
              currentUserName={currentUser?.username || currentUser?.name || 'Host'}
              musicState={musicByRoom[String(activeRoomId)] || null}
              onPlaybackActiveChange={setIsMusicSparkling}
            />
          </div>

          {showRoomMenu && (
            <div
              style={{
                position: 'absolute',
                top: 62,
                right: 14,
                zIndex: 30,
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 16,
                boxShadow: '0 14px 32px rgba(15,23,42,0.16)',
                padding: 10,
                display: 'grid',
                gap: 6,
                width: 260,
                maxWidth: 'calc(100vw - 28px)',
              }}
            >
              {menuView === 'users' ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                    <button
                      type="button"
                      onClick={() => setMenuView('main')}
                      style={{ border: 'none', background: '#f1f5f9', color: '#0f172a', borderRadius: 8, padding: '4px 10px', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      ← Back
                    </button>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#15803d' }}>
                      {liveUsersCount} in Room
                    </span>
                  </div>
                  <div style={{ maxHeight: 220, overflowY: 'auto', display: 'grid', gap: 8, paddingTop: 4 }}>
                    {liveUsersList.length === 0 ? (
                      <div style={{ fontSize: '0.76rem', color: '#64748b', padding: 6 }}>No live users found.</div>
                    ) : (
                      liveUsersList.map((u) => {
                        const uInit = String(u.username || 'M').replace(/^@/, '').slice(0, 2).toUpperCase();
                        const isSelf = String(u.userId) === String(userId);
                        return (
                          <div key={u.userId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '50%',
                                  overflow: 'hidden',
                                  background: 'linear-gradient(135deg, #0d74e7, #ec4899)',
                                  color: '#ffffff',
                                  display: 'grid',
                                  placeItems: 'center',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  flexShrink: 0,
                                }}
                              >
                                {u.avatarUrl ? (
                                  <img src={u.avatarUrl} alt={u.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                  uInit
                                )}
                              </div>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                @{u.username} {isSelf ? '(You)' : ''}
                              </span>
                            </div>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => openDmWithUser(u)}
                                style={{
                                  padding: '4px 9px',
                                  borderRadius: 999,
                                  border: 'none',
                                  background: 'linear-gradient(135deg, #0d74e7, #2563eb)',
                                  color: '#ffffff',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  flexShrink: 0,
                                }}
                              >
                                Message
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : menuView === 'rooms' ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                    <button
                      type="button"
                      onClick={() => setMenuView('main')}
                      style={{ border: 'none', background: '#f1f5f9', color: '#0f172a', borderRadius: 8, padding: '4px 10px', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      ← Back
                    </button>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#0f172a' }}>
                      Room List ({rooms.length})
                    </span>
                  </div>
                  <div style={{ maxHeight: 220, overflowY: 'auto', display: 'grid', gap: 6, paddingTop: 4 }}>
                    {rooms.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setShowRoomMenu(false);
                          setMenuView('main');
                          if (String(r.id) !== String(activeRoomId)) {
                            handleJoin(r);
                          }
                        }}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: String(r.id) === String(activeRoomId) ? '1px solid #0d74e7' : '1px solid #e2e8f0',
                          background: String(r.id) === String(activeRoomId) ? '#eff6ff' : '#f8fafc',
                          color: '#0f172a',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: '0.8rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {r.title}
                        </span>
                        <span style={{ fontSize: '0.68rem', color: '#64748b', flexShrink: 0 }}>
                          {r.locked ? '🔒' : '🟢'}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setMenuView('users')}
                    style={{
                      textAlign: 'left',
                      padding: '9px 12px',
                      border: 'none',
                      background: '#f8fafc',
                      borderRadius: 10,
                      cursor: 'pointer',
                      color: '#0f172a',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>👥 Users in Room</span>
                    <span style={{ padding: '2px 8px', borderRadius: 999, background: '#dcfce7', color: '#15803d', fontSize: '0.72rem' }}>
                      {liveUsersCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMenuView('rooms')}
                    style={{
                      textAlign: 'left',
                      padding: '9px 12px',
                      border: 'none',
                      background: '#f8fafc',
                      borderRadius: 10,
                      cursor: 'pointer',
                      color: '#0f172a',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>🏠 Room List</span>
                    <span style={{ fontSize: '0.74rem', color: '#64748b' }}>{rooms.length} ›</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleShareRoom(activeRoom);
                      setShowRoomMenu(false);
                    }}
                    style={{ textAlign: 'left', padding: '8px 12px', border: 'none', background: 'transparent', borderRadius: 8, cursor: 'pointer', color: '#0f172a' }}
                  >
                    Share Invite ({activeRoom.inviteCode})
                  </button>
                  {owner && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          handleToggleLock(activeRoom);
                          setShowRoomMenu(false);
                        }}
                        style={{ textAlign: 'left', padding: '8px 12px', border: 'none', background: 'transparent', borderRadius: 8, cursor: 'pointer', color: '#0f172a' }}
                      >
                        {activeRoom.locked ? 'Unlock Room' : 'Lock Room'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCloseRoom(activeRoom)}
                        style={{ textAlign: 'left', padding: '8px 12px', border: 'none', background: 'transparent', borderRadius: 8, cursor: 'pointer', color: '#dc2626', fontWeight: 600 }}
                      >
                        Close Room
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoomId('');
                      setShowRoomMenu(false);
                    }}
                    style={{ textAlign: 'left', padding: '8px 12px', border: 'none', background: 'transparent', borderRadius: 8, cursor: 'pointer', color: '#475569' }}
                  >
                    Leave Room
                  </button>
                </>
              )}
            </div>
          )}

          {showDmInbox && dmWindowMode === 'minimized' && (
            <div
              style={{
                position: 'absolute',
                top: 62,
                left: 12,
                zIndex: 35,
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: 999,
                boxShadow: '0 8px 20px rgba(15,23,42,0.14)',
                padding: '6px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <button
                type="button"
                onClick={() => setDmWindowMode('normal')}
                style={{ border: 'none', background: 'transparent', color: '#0f172a', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <span>💬</span>
                <span>{activeDmUser ? `@${activeDmUser.username}` : 'Personal Messages'}</span>
              </button>
              <button
                type="button"
                title="Maximize"
                onClick={() => setDmWindowMode('maximized')}
                style={{ border: 'none', background: '#f1f5f9', color: '#0f172a', borderRadius: '50%', width: 22, height: 22, fontSize: '0.7rem', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
              >
                ⛶
              </button>
              <button
                type="button"
                title="Close"
                onClick={() => { setShowDmInbox(false); setDmWindowMode('normal'); }}
                style={{ border: 'none', background: '#fee2e2', color: '#dc2626', borderRadius: '50%', width: 22, height: 22, fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer', display: 'grid', placeItems: 'center' }}
              >
                ✕
              </button>
            </div>
          )}

          {showDmInbox && dmWindowMode !== 'minimized' && (
            <div
              style={{
                position: 'absolute',
                top: dmWindowMode === 'maximized' ? 10 : 62,
                left: dmWindowMode === 'maximized' ? 10 : 12,
                right: dmWindowMode === 'maximized' ? 10 : undefined,
                bottom: dmWindowMode === 'maximized' ? 10 : undefined,
                zIndex: 35,
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 16,
                boxShadow: '0 14px 36px rgba(15,23,42,0.2)',
                width: dmWindowMode === 'maximized' ? 'auto' : 300,
                maxWidth: dmWindowMode === 'maximized' ? 'none' : 'calc(100vw - 24px)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                maxHeight: dmWindowMode === 'maximized' ? 'none' : 380,
              }}
            >
              {activeDmUser ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderBottom: '1px solid #f1f5f9', background: '#f8fafc', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                      <button
                        type="button"
                        onClick={() => setActiveDmUser(null)}
                        style={{ border: 'none', background: '#e2e8f0', color: '#0f172a', borderRadius: 8, padding: '3px 8px', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        ←
                      </button>
                      <span style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        @{activeDmUser.username}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        title="Minimize"
                        onClick={() => setDmWindowMode('minimized')}
                        style={{ border: 'none', background: '#e2e8f0', color: '#0f172a', borderRadius: 6, width: 24, height: 24, cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem', display: 'grid', placeItems: 'center' }}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        title={dmWindowMode === 'maximized' ? 'Restore' : 'Maximize'}
                        onClick={() => setDmWindowMode((m) => (m === 'maximized' ? 'normal' : 'maximized'))}
                        style={{ border: 'none', background: '#e2e8f0', color: '#0f172a', borderRadius: 6, width: 24, height: 24, cursor: 'pointer', fontWeight: 700, fontSize: '0.74rem', display: 'grid', placeItems: 'center' }}
                      >
                        {dmWindowMode === 'maximized' ? '❐' : '⛶'}
                      </button>
                      <button
                        type="button"
                        title="Close"
                        onClick={() => { setShowDmInbox(false); setDmWindowMode('normal'); }}
                        style={{ border: 'none', background: '#fee2e2', color: '#dc2626', borderRadius: 6, width: 24, height: 24, cursor: 'pointer', fontWeight: 700, fontSize: '0.74rem', display: 'grid', placeItems: 'center' }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 6, minHeight: 160, maxHeight: dmWindowMode === 'maximized' ? 'none' : 240 }}>
                    {(dmByUserId[String(activeDmUser.userId)]?.messages || []).length === 0 ? (
                      <div style={{ fontSize: '0.76rem', color: '#64748b', textAlign: 'center', marginTop: 24 }}>
                        Say hi to @{activeDmUser.username}!
                      </div>
                    ) : (
                      (dmByUserId[String(activeDmUser.userId)]?.messages || []).map((dm) => {
                        const isMine = String(dm.fromUserId) === String(userId);
                        return (
                          <div
                            key={dm.id}
                            style={{
                              alignSelf: isMine ? 'flex-end' : 'flex-start',
                              maxWidth: '82%',
                              padding: '7px 11px',
                              borderRadius: isMine ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                              background: isMine ? '#0d74e7' : '#f1f5f9',
                              color: isMine ? '#ffffff' : '#0f172a',
                              fontSize: '0.82rem',
                              wordBreak: 'break-word',
                            }}
                          >
                            {dm.text}
                          </div>
                        );
                      })
                    )}
                  </div>
                  <form onSubmit={handleSendDm} style={{ display: 'flex', gap: 6, padding: 8, borderTop: '1px solid #f1f5f9' }}>
                    <input
                      value={dmInput}
                      onChange={(e) => setDmInput(e.target.value)}
                      placeholder={`Message @${activeDmUser.username}...`}
                      style={{ flex: 1, minWidth: 0, padding: '7px 10px', borderRadius: 999, border: '1px solid #cbd5e1', fontSize: '0.8rem', outline: 'none' }}
                    />
                    <button
                      type="submit"
                      style={{ padding: '7px 12px', borderRadius: 999, border: 'none', background: '#0d74e7', color: '#ffffff', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer' }}
                    >
                      Send
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderBottom: '1px solid #f1f5f9', background: '#f8fafc', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0f172a' }}>Personal Messages</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        title="Minimize"
                        onClick={() => setDmWindowMode('minimized')}
                        style={{ border: 'none', background: '#e2e8f0', color: '#0f172a', borderRadius: 6, width: 24, height: 24, cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem', display: 'grid', placeItems: 'center' }}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        title={dmWindowMode === 'maximized' ? 'Restore' : 'Maximize'}
                        onClick={() => setDmWindowMode((m) => (m === 'maximized' ? 'normal' : 'maximized'))}
                        style={{ border: 'none', background: '#e2e8f0', color: '#0f172a', borderRadius: 6, width: 24, height: 24, cursor: 'pointer', fontWeight: 700, fontSize: '0.74rem', display: 'grid', placeItems: 'center' }}
                      >
                        {dmWindowMode === 'maximized' ? '❐' : '⛶'}
                      </button>
                      <button
                        type="button"
                        title="Close"
                        onClick={() => { setShowDmInbox(false); setDmWindowMode('normal'); }}
                        style={{ border: 'none', background: '#fee2e2', color: '#dc2626', borderRadius: 6, width: 24, height: 24, cursor: 'pointer', fontWeight: 700, fontSize: '0.74rem', display: 'grid', placeItems: 'center' }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div style={{ overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'stretch', gap: 6, flex: 1, maxHeight: dmWindowMode === 'maximized' ? 'none' : 280 }}>
                    {Object.values(dmByUserId).length === 0 ? (
                      <div style={{ fontSize: '0.76rem', color: '#64748b', textAlign: 'center', padding: 16 }}>
                        Koi personal message nahi hai. ☰ → Users in Room se kisi ko bhi message karo.
                      </div>
                    ) : (
                      Object.values(dmByUserId).map((conv) => {
                        const last = conv.messages[conv.messages.length - 1];
                        const uInit = String(conv.user?.username || 'M').replace(/^@/, '').slice(0, 2).toUpperCase();
                        return (
                          <button
                            key={conv.user?.userId}
                            type="button"
                            onClick={() => openDmWithUser(conv.user)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '7px 8px',
                              borderRadius: 10,
                              border: '1px solid #f1f5f9',
                              background: '#ffffff',
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <div style={{ width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', background: 'linear-gradient(135deg, #0d74e7, #ec4899)', color: '#fff', display: 'grid', placeItems: 'center', fontSize: '0.7rem', fontWeight: 700, flexShrink: 0 }}>
                              {conv.user?.avatarUrl ? (
                                <img src={conv.user.avatarUrl} alt={conv.user.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                uInit
                              )}
                            </div>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a' }}>@{conv.user?.username}</div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {last?.text || 'Tap to chat'}
                              </div>
                            </div>
                            {conv.unread > 0 && (
                              <span style={{ padding: '2px 7px', borderRadius: 999, background: '#ef4444', color: '#fff', fontSize: '0.68rem', fontWeight: 700 }}>
                                {conv.unread}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Messages Area */}
          <div
            ref={messagesContainerRef}
            onScroll={(e) => {
              if (e.currentTarget.scrollTop <= 80 && hasMoreByRoom[activeRoomId] && !loadingMoreMsgs) {
                loadOlderMessages();
              }
            }}
            onWheel={(e) => {
              if (e.deltaY < 0 && e.currentTarget.scrollTop <= 10 && hasMoreByRoom[activeRoomId] && !loadingMoreMsgs) {
                loadOlderMessages();
              }
            }}
            style={{
              flex: '1 1 0%',
              minHeight: 0,
              minWidth: 0,
              width: '100%',
              boxSizing: 'border-box',
              padding: '16px 14px',
              overflowY: 'auto',
              overflowX: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              position: 'relative',
              zIndex: 4,
              background: isMusicSparkling
                ? 'linear-gradient(180deg, #faf5ff 0%, #ffffff 35%, #f8fafc 100%)'
                : '#ffffff',
              transition: 'background 0.4s ease',
            }}
          >
            {loadingMoreMsgs && (
              <div style={{ alignSelf: 'center', fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>
                Loading older messages...
              </div>
            )}
            {statusMsg && (
              <div
                style={{
                  alignSelf: 'center',
                  padding: '6px 12px',
                  borderRadius: 999,
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                }}
              >
                {statusMsg}
              </div>
            )}

            {dedupedActiveMessages.length === 0 ? (
              <div style={{ color: '#64748b', textAlign: 'center', marginTop: 36, fontSize: '0.9rem' }}>
                No messages yet in <strong>{activeRoom.title}</strong>. Say hi!
              </div>
            ) : (
              dedupedActiveMessages.map((msg) => {
                if (msg.isSystem) {
                  const isLeave = msg.systemType === 'leave';
                  return (
                    <div
                      key={msg.id}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        textAlign: 'center',
                        padding: '7px 14px',
                        borderRadius: 12,
                        background: isLeave
                          ? 'linear-gradient(90deg, rgba(254,226,226,0.45) 0%, #fee2e2 50%, rgba(254,226,226,0.45) 100%)'
                          : 'linear-gradient(90deg, rgba(220,252,231,0.45) 0%, #dcfce7 50%, rgba(220,252,231,0.45) 100%)',
                        border: isLeave ? '1px solid #fecaca' : '1px solid #86efac',
                        color: isLeave ? '#dc2626' : '#15803d',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        boxShadow: isLeave ? 'none' : '0 2px 12px rgba(34, 197, 94, 0.18)',
                        letterSpacing: 0.15,
                      }}
                    >
                      {isLeave ? msg.text : `✨ ${msg.text} ✨`}
                    </div>
                  );
                }
                const mine = String(msg.senderId) === userId;
                const timeStr = formatTime(msg.createdAt);
                const avatarSrc = msg.senderAvatar || (mine ? userAvatar : '');
                const senderInitials = String(msg.senderName || 'M').replace(/^@/, '').slice(0, 2).toUpperCase();
                const msgYtId = msg.text ? extractYouTubeIdFromText(msg.text) : '';
                const captionText = msgYtId ? stripYouTubeUrls(msg.text) : msg.text;
                const msgKey = String(msg.id || msg._id || '');
                const chatQueueState = queuedChatMsgIds[msgKey];

                return (
                  <div
                    key={msg.id}
                    onTouchStart={(e) => {
                      const t = e.touches?.[0];
                      if (t) swipeTouchRef.current = { x: t.clientX, y: t.clientY, msgId: String(msg.id) };
                    }}
                    onTouchEnd={(e) => {
                      const t = e.changedTouches?.[0];
                      if (!t || swipeTouchRef.current.msgId !== String(msg.id)) return;
                      const dx = t.clientX - swipeTouchRef.current.x;
                      const dy = Math.abs(t.clientY - swipeTouchRef.current.y);
                      if (Math.abs(dx) > 45 && dy < 40) {
                        triggerReplyToMessage(msg, false);
                      }
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: mine ? 'row-reverse' : 'row',
                      alignItems: mine ? 'flex-end' : 'flex-start',
                      gap: 8,
                      width: '100%',
                    }}
                  >
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        flexShrink: 0,
                        background: mine
                          ? 'linear-gradient(135deg, #0d74e7, #2563eb)'
                          : 'linear-gradient(135deg, #7c3aed, #ec4899)',
                        color: '#ffffff',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        border: '1.5px solid #e2e8f0',
                        marginTop: mine ? 0 : 2,
                        marginBottom: mine ? 16 : 0,
                      }}
                    >
                      {avatarSrc ? (
                        <img
                          src={avatarSrc}
                          alt={msg.senderName || 'User'}
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            if (e.currentTarget.nextSibling) e.currentTarget.nextSibling.style.display = 'grid';
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : null}
                      <span
                        style={{
                          display: avatarSrc ? 'none' : 'grid',
                          placeItems: 'center',
                          width: '100%',
                          height: '100%',
                        }}
                      >
                        {senderInitials}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: mine ? 'flex-end' : 'flex-start',
                        gap: 3,
                        maxWidth: '76%',
                        minWidth: 0,
                      }}
                    >
                      {!mine && (
                        <button
                          type="button"
                          onClick={() => triggerReplyToMessage(msg, true)}
                          title="Tap to reply"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: '0 4px',
                            fontSize: '0.72rem',
                            color: '#0d74e7',
                            fontWeight: 700,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          @{msg.senderName}
                        </button>
                      )}
                      {msg.replyTo && msg.replyTo.messageId && (
                        <div
                          style={{
                            padding: '5px 10px',
                            borderRadius: 10,
                            background: mine ? 'rgba(13,116,231,0.1)' : '#f1f5f9',
                            borderLeft: '3px solid #ec4899',
                            fontSize: '0.74rem',
                            color: '#475569',
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <strong style={{ color: '#0f172a' }}>@{msg.replyTo.senderName}:</strong>{' '}
                          {msg.replyTo.text || (msg.replyTo.emojiUrl ? 'Animated emoji' : '')}
                        </div>
                      )}
                      {msg.emojiUrl ? (
                        <img
                          src={msg.emojiUrl}
                          alt="emoji"
                          style={{
                            width: 68,
                            height: 68,
                            objectFit: 'contain',
                            display: 'block',
                            background: 'transparent',
                            filter: 'drop-shadow(0 2px 6px rgba(15,23,42,0.12))',
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            padding: msgYtId ? '8px' : msg.imageUrl ? 6 : '10px 14px',
                            borderRadius: mine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                            background: msgYtId
                              ? 'linear-gradient(135deg, #ffe4ec 0%, #fbcfe8 100%)'
                              : mine
                              ? 'linear-gradient(135deg, #0d74e7, #2563eb)'
                              : '#eef1f5',
                            color: msgYtId ? '#831843' : mine ? '#ffffff' : '#0f172a',
                            border: msgYtId ? '1px solid #f9a8d4' : 'none',
                            fontSize: '0.94rem',
                            lineHeight: 1.38,
                            wordBreak: 'break-word',
                            boxShadow: msgYtId
                              ? '0 4px 14px rgba(236, 72, 153, 0.16)'
                              : mine
                              ? '0 2px 8px rgba(13,116,231,0.18)'
                              : 'none',
                          }}
                        >
                          {msg.imageUrl && (
                            <img
                              src={msg.imageUrl}
                              alt="attachment"
                              style={{ maxWidth: 220, borderRadius: 12, display: 'block', marginBottom: msg.text ? 6 : 0 }}
                            />
                          )}
                          {msgYtId && <YouTubeChatPreview videoId={msgYtId} />}
                          {captionText && (
                            <div style={{ marginTop: msgYtId ? 5 : 0 }}>
                              {renderMessageText(captionText, mine && !msgYtId)}
                            </div>
                          )}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: '0.7rem',
                          color: '#64748b',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          paddingInline: 4,
                        }}
                      >
                        <span>{timeStr}</span>
                        {mine && <span style={{ color: '#0d74e7', fontWeight: 700 }}>✓✓</span>}
                      </div>
                      {isRoomHost && msgYtId && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => handleAddChatSongToQueue(msg, msgYtId, false)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 999,
                              border: 'none',
                              background: chatQueueState === 'queued'
                                ? '#16a34a'
                                : 'linear-gradient(135deg, #7c3aed, #ec4899)',
                              color: '#ffffff',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              boxShadow: '0 2px 6px rgba(124,58,237,0.22)',
                            }}
                          >
                            {chatQueueState === 'queued' ? '✓ Added to Queue' : '+ Add to Queue'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddChatSongToQueue(msg, msgYtId, true)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 999,
                              border: '1px solid #cbd5e1',
                              background: chatQueueState === 'playing' ? '#0d74e7' : '#ffffff',
                              color: chatQueueState === 'playing' ? '#ffffff' : '#0f172a',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {chatQueueState === 'playing' ? '▶ Playing' : '▶ Play Now'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Twelo Signature Pill Composer */}
          {activeTypingLabel && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 14px 4px',
            fontSize: '0.78rem',
            color: 'var(--brand-blue, #0072ff)',
            fontWeight: 600,
            textAlign: 'left',
            minHeight: 22,
          }}
        >
          <span>{activeTypingLabel.replace(/\btyping(?:…|...)?$/i, 'typing…')}</span>
        </div>
      )}
      {replyingTo && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '6px 14px',
            background: '#eff6ff',
            borderTop: '1px solid #bfdbfe',
            borderLeft: '4px solid #0d74e7',
            fontSize: '0.78rem',
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, color: '#1d4ed8' }}>
              Replying to @{replyingTo.senderName}
            </div>
            <div style={{ color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {replyingTo.text || 'Animated emoji'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            style={{ border: 'none', background: '#dbeafe', color: '#1e40af', borderRadius: '50%', width: 22, height: 22, cursor: 'pointer', fontWeight: 700, flexShrink: 0 }}
          >
            ✕
          </button>
        </div>
      )}
      <form
            onSubmit={handleSendMessage}
            style={{
              flexShrink: 0,
              width: '100%',
              minWidth: 0,
              boxSizing: 'border-box',
              padding: '10px 12px 14px',
              background: '#ffffff',
              borderTop: '1px solid #f1f5f9',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              position: 'relative',
              zIndex: 10,
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAttachPhoto}
              style={{ display: 'none' , flex: '1 1 auto', minWidth: 0, width: '100%'}}
            />
            {showEmojiPicker && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 68,
                  left: 12,
                  right: 12,
                  maxWidth: 340,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 16,
                  boxShadow: '0 12px 32px rgba(15,23,42,0.18)',
                  padding: 10,
                  zIndex: 40,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    value={emojiSearch}
                    onChange={(e) => setEmojiSearch(e.target.value)}
                    placeholder="Search animated emoji..."
                    style={{
                      flex: 1,
                      padding: '6px 10px',
                      borderRadius: 999,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.78rem',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker(false)}
                    style={{ border: 'none', background: '#f1f5f9', color: '#0f172a', borderRadius: '50%', width: 26, height: 26, cursor: 'pointer', fontWeight: 700 }}
                  >
                    ✕
                  </button>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(6, 1fr)',
                    gap: 6,
                    maxHeight: 200,
                    overflowY: 'auto',
                  }}
                >
                  {loadingEmojis ? (
                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', fontSize: '0.78rem', color: '#64748b', padding: 16 }}>
                      Loading animated emojis...
                    </div>
                  ) : (
                    notoEmojis
                      .filter((em) => {
                        const q = emojiSearch.trim().toLowerCase();
                        if (!q) return true;
                        return em.tags.some((t) => String(t).toLowerCase().includes(q)) || em.codepoint.includes(q);
                      })
                      .slice(0, 36)
                      .map((em) => (
                        <button
                          key={em.codepoint}
                          type="button"
                          onClick={() => handleSendAnimatedEmoji(em.url)}
                          style={{
                            border: 'none',
                            background: '#f8fafc',
                            borderRadius: 10,
                            padding: 4,
                            cursor: 'pointer',
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          <img
                            src={em.thumbUrl || em.url}
                            alt={em.tags?.[0] || 'emoji'}
                            loading="lazy"
                            style={{ width: 38, height: 38, objectFit: 'contain', display: 'block' }}
                          />
                        </button>
                      ))
                  )}
                </div>
              </div>
            )}
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: '#f1f5f9',
                border: '1px solid #e2e8f0',
                borderRadius: 999,
                padding: '5px 6px 5px 8px',
                width: '100%',
                maxWidth: '100%',
                minWidth: 0,
                boxSizing: 'border-box',
                boxShadow: '0 2px 10px rgba(15,23,42,0.04)',
              }}
            >
              <button
                type="button"
                aria-label="Animated Emoji"
                title="Send Animated Emoji"
                onClick={handleOpenEmojiPicker}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: 'none',
                  background: showEmojiPicker ? '#0d74e7' : '#e2e8f0',
                  color: showEmojiPicker ? '#ffffff' : '#334155',
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                  fontSize: '1.05rem',
                }}
              >
                😊
              </button>
              <input
                ref={chatInputRef}
                value={chatInput}
                onChange={(e) => { const v = e.target.value; setChatInput(v); emitRoomTyping(Boolean(v.trim())); }}
                onBlur={() => emitRoomTyping(false)}
                placeholder="Message..."
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: '#0f172a',
                  fontSize: '0.95rem',
                }}
              />
              <button
                type="submit"
                aria-label="Send message"
                disabled={!chatInput.trim()}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  border: 'none',
                  background: chatInput.trim()
                    ? 'linear-gradient(135deg, #0d74e7, #2563eb)'
                    : '#cbd5e1',
                  color: '#ffffff',
                  cursor: chatInput.trim() ? 'pointer' : 'default',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                  boxShadow: chatInput.trim() ? '0 3px 10px rgba(13,116,231,0.3)' : 'none',
                  transition: 'background 0.2s ease, transform 0.15s ease',
                }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="19" x2="12" y2="5" />
                  <polyline points="5 12 12 5 19 12" />
                </svg>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }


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
            <div style={{ fontSize: '0.82rem', color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>{userId ? `Logged in as ${userName} (ID: ${userId})` : 'No active User ID'}</span>
              <span style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(34,197,94,0.2)', color: '#86efac', fontWeight: 700, fontSize: '0.74rem' }}>
                🟢 {totalRoomHubLive} Live in RoomHubs
              </span>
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
              disabled={!userId}
              onClick={() => { setActiveRoomId(''); setTab('create'); }}
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.2)',
                background: tab === 'create' ? 'linear-gradient(135deg,#7c3aed,#ec4899)' : 'rgba(15,23,42,0.7)',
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

        {tab === 'create' ? (
          <div style={{ display: 'grid', gap: 12 }}>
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
                    <button type="button" onClick={() => handleJoin(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#0d74e7', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>
                      Open Chat
                    </button>
                    <button type="button" onClick={() => handleShareRoom(myHostedRoom)} style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: '#0284c7', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>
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
                <RoomMusicPlayer
                  roomId={myHostedRoom.id}
                  socket={socket}
                  isHost={true}
                  currentUserName={userName}
                  musicState={musicByRoom[String(myHostedRoom.id)] || null}
                  compact
                />
              </form>
            )}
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
            <input
              type="text"
              placeholder="YouTube song link (optional) — e.g. https://youtu.be/..."
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: '#0b1120', color: '#fff' }}
            />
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
          </div>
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
                      <button type="button" onClick={() => handleJoin(room)} style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: 'none', background: '#0d74e7', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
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
      </div>
    </div>
  );
}
