const HubRoom = require('../models/HubRoom');
const RoomMessage = require('../models/RoomMessage');
const User = require('../models/User');

function serializeRoom(doc) {
  return {
    id: doc.roomId,
    inviteCode: doc.inviteCode,
    title: doc.title,
    topic: doc.topic,
    hostId: doc.hostId,
    hostName: doc.hostName,
    maxMembers: doc.maxMembers,
    membersCount: Math.max(1, (doc.members || []).length),
    locked: doc.locked,
    passcode: doc.passcode || '',
    createdAt: doc.createdAt,
  };
}

async function broadcastRooms(io) {
  const docs = await HubRoom.find({ isActive: true }).sort({ createdAt: -1 }).lean();
  const rooms = docs.map((d) => ({
    id: d.roomId,
    inviteCode: d.inviteCode,
    title: d.title,
    topic: d.topic,
    hostId: d.hostId,
    hostName: d.hostName,
    maxMembers: d.maxMembers,
    membersCount: Math.max(1, (d.members || []).length),
    locked: d.locked,
    passcode: d.passcode || '',
    createdAt: d.createdAt,
  }));
  io.emit('live_rooms_update', { rooms });
}

const roomMusicStates = new Map();
const roomMusicTimers = new Map();

function clearRoomMusicTimer(roomId) {
  const key = String(roomId || '').trim();
  if (roomMusicTimers.has(key)) {
    clearTimeout(roomMusicTimers.get(key));
    roomMusicTimers.delete(key);
  }
}

function advanceTrackIfElapsed(state) {
  const now = Date.now();
  while (state.isPlaying && state.current && Number(state.current.duration) > 0) {
    const durMs = Number(state.current.duration) * 1000;
    const endAt = Number(state.startedAt || now) + durMs;
    if (now < endAt) break;
    const nextItem = state.queue.shift() || null;
    state.current = nextItem;
    state.isPlaying = Boolean(nextItem);
    state.startedAt = nextItem ? endAt : 0;
    state.pausedAt = 0;
  }
}

function persistRoomMusicState(roomId, state) {
  const key = String(roomId || '').trim();
  if (!key || !state) return;
  const payload = {
    current: state.current || null,
    queue: Array.isArray(state.queue) ? state.queue : [],
    isPlaying: Boolean(state.isPlaying),
    startedAt: Number(state.startedAt) || 0,
    pausedAt: Number(state.pausedAt) || 0,
  };
  HubRoom.updateOne({ roomId: key }, { $set: { musicState: payload } }).catch(() => {});
}

async function loadRoomMusicState(roomId) {
  const key = String(roomId || '').trim();
  if (!key) return getDefaultMusicState();
  if (roomMusicStates.has(key)) {
    const cached = roomMusicStates.get(key);
    const prevId = cached.current?.id;
    advanceTrackIfElapsed(cached);
    if (cached.current?.id !== prevId) persistRoomMusicState(key, cached);
    return cached;
  }
  try {
    const doc = await HubRoom.findOne({ roomId: key }).select('musicState').lean();
    if (doc?.musicState && (doc.musicState.current || (doc.musicState.queue && doc.musicState.queue.length))) {
      const loaded = {
        current: doc.musicState.current || null,
        queue: Array.isArray(doc.musicState.queue) ? doc.musicState.queue : [],
        isPlaying: Boolean(doc.musicState.isPlaying),
        startedAt: Number(doc.musicState.startedAt) || 0,
        pausedAt: Number(doc.musicState.pausedAt) || 0,
      };
      advanceTrackIfElapsed(loaded);
      roomMusicStates.set(key, loaded);
      return loaded;
    }
  } catch {}
  return getRoomMusicState(key);
}

function scheduleRoomMusicTimer(io, roomId) {
  const key = String(roomId || '').trim();
  clearRoomMusicTimer(key);
  if (!key) return;
  const state = getRoomMusicState(key);
  advanceTrackIfElapsed(state);
  if (!state.isPlaying || !state.current || !(Number(state.current.duration) > 0)) return;

  const remainingMs = Math.max(500, Number(state.current.duration) * 1000 - (Date.now() - Number(state.startedAt || Date.now())));
  const timer = setTimeout(() => {
    roomMusicTimers.delete(key);
    const curState = getRoomMusicState(key);
    if (!curState.isPlaying || !curState.current) return;
    const nextItem = curState.queue.shift() || null;
    curState.current = nextItem;
    curState.isPlaying = Boolean(nextItem);
    curState.startedAt = nextItem ? Date.now() : 0;
    curState.pausedAt = 0;
    persistRoomMusicState(key, curState);
    io.to(`hub_room:${key}`).emit('room_music_state', { roomId: key, music: curState });
    scheduleRoomMusicTimer(io, key);
  }, remainingMs + 400);
  roomMusicTimers.set(key, timer);
}

function extractYouTubeId(url = '') {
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
    // Fallback regex for partial/non-standard strings
  }
  const m = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

function getDefaultMusicState() {
  return { current: null, queue: [], isPlaying: false, startedAt: 0, pausedAt: 0 };
}

function getRoomMusicState(roomId) {
  const key = String(roomId || '').trim();
  if (!roomMusicStates.has(key)) roomMusicStates.set(key, getDefaultMusicState());
  const state = roomMusicStates.get(key);
  advanceTrackIfElapsed(state);
  return state;
}

async function serializeRoomMessagesWithAvatars(history = []) {
  const missing = history.filter((m) => !m.senderAvatar);
  const avatarById = {};
  const avatarByUsername = {};

  if (missing.length > 0) {
    try {
      const objectIds = [...new Set(missing.map((m) => String(m.senderId || '').trim()).filter((id) => /^[a-fA-F0-9]{24}$/.test(id)))];
      const usernames = [...new Set(missing.map((m) => String(m.senderName || '').replace(/^@/, '').trim()).filter(Boolean))];
      const orClauses = [];
      if (objectIds.length) orClauses.push({ _id: { $in: objectIds } });
      if (usernames.length) orClauses.push({ username: { $in: usernames } });
      if (orClauses.length) {
        const users = await User.find({ $or: orClauses }).select('_id username avatarUrl').lean();
        for (const u of users) {
          if (u.avatarUrl) {
            avatarById[String(u._id)] = u.avatarUrl;
            if (u.username) avatarByUsername[String(u.username).toLowerCase()] = u.avatarUrl;
          }
        }
      }
    } catch {
      // ignore avatar lookup errors
    }
  }

  return history.map((m) => {
    const cleanName = String(m.senderName || '').replace(/^@/, '').trim().toLowerCase();
    return {
      id: String(m._id),
      roomId: m.roomId,
      senderId: m.senderId,
      senderName: m.senderName,
      senderAvatar: m.senderAvatar || avatarById[String(m.senderId)] || avatarByUsername[cleanName] || '',
      text: m.text,
      createdAt: m.createdAt,
    };
  });
}

function registerRoomsHub(io, app) {
  if (app) {
    app.get('/api/rooms-hub/:roomId/messages', async (req, res) => {
      try {
        const roomId = String(req.params.roomId || '').trim();
        if (!roomId) return res.json({ messages: [] });
        const history = await RoomMessage.find({ roomId }).sort({ createdAt: 1 }).limit(150).lean();
        const messages = await serializeRoomMessagesWithAvatars(history);
        res.json({ messages });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.get('/api/rooms-hub', async (_req, res) => {
      try {
        const docs = await HubRoom.find({ isActive: true }).sort({ createdAt: -1 });
        res.json({ rooms: docs.map(serializeRoom) });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });
  }

  io.on('connection', (socket) => {
    socket.on('get_live_rooms', async () => {
      try {
        const docs = await HubRoom.find({ isActive: true }).sort({ createdAt: -1 });
        socket.emit('live_rooms_update', { rooms: docs.map(serializeRoom) });
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('create_room', async ({ room, hostId } = {}) => {
      try {
        const ownerId = String(hostId || room?.hostId || '').trim();
        if (!ownerId || !room?.title?.trim()) {
          return socket.emit('rooms_hub_error', { message: 'Valid user ID and title required.' });
        }

        const roomId = String(room.id || `room_${Date.now()}_${ownerId.slice(-6)}`);
        const inviteCode = String(room.inviteCode || roomId.slice(-6).toUpperCase());

        const initialYouTubeUrl = room.youtubeUrl || room.musicUrl || '';
        const initialVideoId = extractYouTubeId(initialYouTubeUrl);
        let initialMusicState = getDefaultMusicState();
        if (initialVideoId) {
          const now = Date.now();
          initialMusicState = {
            current: {
              id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
              videoId: initialVideoId,
              url: `https://www.youtube.com/watch?v=${initialVideoId}`,
              title: String(room.youtubeTitle || `YouTube • ${initialVideoId}`).trim().slice(0, 80),
              addedBy: String(room.hostName || 'Host'),
              duration: 0,
            },
            queue: [],
            isPlaying: true,
            startedAt: now,
            pausedAt: 0,
          };
          roomMusicStates.set(roomId, initialMusicState);
        }

        // Deactivate any previous active room hosted by this userId
        await HubRoom.updateMany({ hostId: ownerId, isActive: true }, { $set: { isActive: false } });

        const doc = await HubRoom.create({
          roomId,
          inviteCode,
          title: room.title.trim(),
          topic: (room.topic || 'Hangout').trim(),
          hostId: ownerId,
          hostName: room.hostName || 'Member',
          maxMembers: Math.min(50, Math.max(2, Number(room.maxMembers) || 8)),
          members: [ownerId],
          locked: Boolean(room.locked),
          passcode: room.locked ? String(room.passcode || '') : '',
          isActive: true,
          musicState: initialMusicState,
        });

        socket.join(`hub_room:${roomId}`);
        if (initialVideoId) {
          io.to(`hub_room:${roomId}`).emit('room_music_state', { roomId, music: initialMusicState });
        }

        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('update_room_settings', async ({ roomId, hostId, settings } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc || String(doc.hostId) !== String(hostId)) {
          return socket.emit('rooms_hub_error', { message: 'Only the room host can update settings.' });
        }
        if (settings?.title) doc.title = String(settings.title).trim();
        if (settings?.topic) doc.topic = String(settings.topic).trim();
        if (settings?.maxMembers) doc.maxMembers = Math.min(50, Math.max(2, Number(settings.maxMembers) || 8));
        if (typeof settings?.passcode === 'string') doc.passcode = settings.passcode.trim();
        await doc.save();
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('toggle_room_lock', async ({ roomId, locked, passcode, hostId } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc || String(doc.hostId) !== String(hostId)) {
          return socket.emit('rooms_hub_error', { message: 'Only the room host can lock/unlock.' });
        }
        doc.locked = Boolean(locked);
        if (doc.locked) {
          doc.passcode = String(passcode || doc.passcode || '1234').trim();
        }
        await doc.save();
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('close_room', async ({ roomId, hostId } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc || String(doc.hostId) !== String(hostId)) {
          return socket.emit('rooms_hub_error', { message: 'Only the room host can close this room.' });
        }
        doc.isActive = false;
        await doc.save();
        clearRoomMusicTimer(roomId);
        roomMusicStates.delete(String(roomId));
        io.to(`hub_room:${roomId}`).emit('room_closed', { roomId });
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('join_custom_room', async ({ roomId, userId, passcode } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc) {
          return socket.emit('rooms_hub_error', { message: 'Room not found or closed.' });
        }
        const uid = String(userId || '').trim();
        const isHost = uid && String(doc.hostId) === uid;
        if (doc.locked && !isHost && String(passcode || '').trim() !== String(doc.passcode || '').trim()) {
          return socket.emit('rooms_hub_error', { message: 'Invalid room passcode.' });
        }

        if (uid && !doc.members.includes(uid)) {
          doc.members.push(uid);
          await doc.save();
        }

        socket.join(`hub_room:${roomId}`);
        const history = await RoomMessage.find({ roomId }).sort({ createdAt: 1 }).limit(100).lean();
        const messages = await serializeRoomMessagesWithAvatars(history);
        socket.emit('room_messages_history', { roomId, messages });
        const musicState = await loadRoomMusicState(roomId);
        socket.emit('room_music_state', { roomId, music: musicState });
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('send_room_message', async ({ roomId, senderId, senderName, senderAvatar, clientMsgId, text } = {}) => {
      try {
        const cleanText = String(text || '').trim();
        const uid = String(senderId || '').trim();
        if (!roomId || !uid || !cleanText) return;

        const doc = await HubRoom.findOne({ roomId, isActive: true }).lean();
        if (!doc) return;

        let avatar = String(senderAvatar || '').trim();
        if (!avatar) {
          try {
            let u = /^[a-fA-F0-9]{24}$/.test(uid)
              ? await User.findById(uid).select('avatarUrl').lean()
              : null;
            if (!u && senderName) {
              u = await User.findOne({ username: String(senderName).replace(/^@/, '').trim() }).select('avatarUrl').lean();
            }
            if (u?.avatarUrl) avatar = String(u.avatarUrl);
          } catch { }
        }

        const msg = await RoomMessage.create({
          roomId,
          senderId: uid,
          senderName: senderName || 'Member',
          senderAvatar: avatar,
          text: cleanText,
        });

        io.to(`hub_room:${roomId}`).emit('room_message_received', {
          roomId,
          message: {
            id: String(msg._id),
            clientMsgId: clientMsgId ? String(clientMsgId) : undefined,
            roomId: msg.roomId,
            senderId: msg.senderId,
            senderName: msg.senderName,
            senderAvatar: msg.senderAvatar || '',
            text: msg.text,
            createdAt: msg.createdAt,
          },
        });
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('room_typing', (payload = {}) => {
      const roomId = String(payload.roomId || payload.room || '').trim();
      if (!roomId) return;
      socket.to(`hub_room:${roomId}`).emit('room_typing', {
        roomId,
        userId: String(payload.userId || ''),
        username: String(payload.username || '').replace(/^@/, '').trim(),
        isTyping: true,
      });
    });

    socket.on('room_stop_typing', (payload = {}) => {
      const roomId = String(payload.roomId || payload.room || '').trim();
      if (!roomId) return;
      socket.to(`hub_room:${roomId}`).emit('room_stop_typing', {
        roomId,
        userId: String(payload.userId || ''),
        username: String(payload.username || '').replace(/^@/, '').trim(),
        isTyping: false,
      });
    });

    socket.on('get_room_music', async (payload = {}) => {
      const roomId = String(payload.roomId || '').trim();
      if (!roomId) return;
      const music = await loadRoomMusicState(roomId);
      socket.emit('room_music_state', { roomId, music });
    });

    socket.on('room_music_action', async (payload = {}) => {
      const roomId = String(payload.roomId || '').trim();
      const action = String(payload.action || '').trim();
      if (!roomId || !action) return;
      const state = await loadRoomMusicState(roomId);
      const now = Date.now();

      if (action === 'add') {
        const videoId = extractYouTubeId(payload.url || payload.videoId);
        if (!videoId) {
          socket.emit('rooms_hub_error', { message: 'Valid YouTube link daalo.' });
          return;
        }
        const item = {
          id: now + '-' + Math.random().toString(36).slice(2, 7),
          videoId,
          url: 'https://www.youtube.com/watch?v=' + videoId,
          title: String(payload.title || ('YouTube • ' + videoId)).trim().slice(0, 80),
          addedBy: String(payload.addedBy || 'Host'),
        };
        if (!state.current && payload.playNow !== false) {
          state.current = item;
          state.isPlaying = true;
          state.startedAt = now;
          state.pausedAt = 0;
        } else if (payload.playNow) {
          if (state.current) state.queue.unshift(state.current);
          state.current = item;
          state.isPlaying = true;
          state.startedAt = now;
          state.pausedAt = 0;
        } else {
          state.queue.push(item);
        }
      } else if (action === 'toggle') {
        if (!state.current) return;
        if (state.isPlaying) {
          state.pausedAt = Math.max(0, Math.floor((now - state.startedAt) / 1000));
          state.isPlaying = false;
        } else {
          state.startedAt = now - (state.pausedAt || 0) * 1000;
          state.isPlaying = true;
        }
      } else if (action === 'seek') {
        if (!state.current) return;
        const targetSec = Math.max(0, Math.floor(Number(payload.time) || 0));
        if (state.isPlaying) {
          state.startedAt = now - targetSec * 1000;
          state.pausedAt = 0;
        } else {
          state.pausedAt = targetSec;
        }
      } else if (action === 'play_queued') {
        const itemId = String(payload.itemId || '');
        const idx = state.queue.findIndex((q) => String(q.id) === itemId);
        if (idx === -1) return;
        const [picked] = state.queue.splice(idx, 1);
        if (state.current) state.queue.unshift(state.current);
        state.current = picked;
        state.isPlaying = true;
        state.startedAt = now;
        state.pausedAt = 0;
      } else if (action === 'set_duration') {
        if (!state.current) return;
        if (payload.trackId && String(state.current.id) !== String(payload.trackId)) return;
        const dur = Math.max(0, Math.ceil(Number(payload.duration) || 0));
        if (dur > 0 && state.current.duration !== dur) {
          state.current.duration = dur;
          persistRoomMusicState(roomId, state);
          scheduleRoomMusicTimer(io, roomId);
        }
        return;
      } else if (action === 'next') {
        if (payload.trackId && state.current && String(state.current.id) !== String(payload.trackId)) return;
        const nextItem = state.queue.shift() || null;
        state.current = nextItem;
        state.isPlaying = Boolean(nextItem);
        state.startedAt = nextItem ? now : 0;
        state.pausedAt = 0;
      } else if (action === 'remove') {
        const itemId = String(payload.itemId || '');
        state.queue = state.queue.filter((q) => String(q.id) !== itemId);
      } else if (action === 'clear') {
        state.current = null;
        state.queue = [];
        state.isPlaying = false;
        state.startedAt = 0;
        state.pausedAt = 0;
      } else if (action === 'stop') {
        state.current = null;
        state.isPlaying = false;
        state.startedAt = 0;
        state.pausedAt = 0;
      }

      persistRoomMusicState(roomId, state);
      scheduleRoomMusicTimer(io, roomId);
      io.to(`hub_room:${roomId}`).emit('room_music_state', { roomId, music: state });
    });
  });
}

module.exports = { registerRoomsHub };
