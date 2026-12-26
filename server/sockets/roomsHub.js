const HubRoom = require('../models/HubRoom');
const RoomMessage = require('../models/RoomMessage');
const RoomDirectMessage = require('../models/RoomDirectMessage');
const User = require('../models/User');

const userProfileCache = new Map(); // userId -> { username, avatarUrl, cachedAt }
const USER_CACHE_TTL_MS = 5 * 60 * 1000;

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
const roomLiveUsers = new Map(); // roomId -> Map<socketId, { userId, username, avatarUrl }>
const recentJoinBroadcasts = new Map(); // `${roomId}:${userId}` -> timestamp

function getLiveUsersList(roomId) {
  const key = String(roomId || '').trim();
  const map = roomLiveUsers.get(key);
  if (!map) return [];
  const byUser = new Map();
  for (const u of map.values()) {
    const uid = String(u.userId || u.socketId || '').trim();
    if (!uid) continue;
    const prev = byUser.get(uid);
    if (!prev || (!prev.avatarUrl && u.avatarUrl)) {
      byUser.set(uid, {
        userId: u.userId,
        username: u.username || 'Member',
        avatarUrl: u.avatarUrl || '',
      });
    }
  }
  return Array.from(byUser.values());
}

function getTotalRoomHubLiveCount() {
  const uniqueUsers = new Set();
  for (const map of roomLiveUsers.values()) {
    for (const u of map.values()) {
      const uid = String(u.userId || u.socketId || '').trim();
      if (uid) uniqueUsers.add(uid);
    }
  }
  return uniqueUsers.size;
}

function emitRoomLiveUsers(io, roomId) {
  const key = String(roomId || '').trim();
  if (!key) return;
  const users = getLiveUsersList(key);
  io.to(`hub_room:${key}`).emit('room_live_users', {
    roomId: key,
    count: users.length,
    users,
  });
  io.emit('roomshub_total_live', { totalLive: getTotalRoomHubLiveCount() });
}

function removeSocketFromAllRooms(io, socketId) {
  for (const [roomId, map] of roomLiveUsers.entries()) {
    if (map.has(socketId)) {
      const removedUser = map.get(socketId);
      map.delete(socketId);
      if (map.size === 0) roomLiveUsers.delete(roomId);
      emitRoomLiveUsers(io, roomId);
      const stillInRoom = getLiveUsersList(roomId).some(
        (u) => String(u.userId) === String(removedUser?.userId)
      );
      if (!stillInRoom && removedUser?.username) {
        const leaveText = `@${removedUser.username} left the room`;
        RoomMessage.create({
          roomId,
          senderId: String(removedUser.userId || 'system'),
          senderName: removedUser.username,
          text: leaveText,
          isSystem: true,
          systemType: 'leave',
        })
          .then((sysDoc) => {
            io.to(`hub_room:${roomId}`).emit('room_message_received', {
              roomId,
              message: {
                id: String(sysDoc._id),
                roomId,
                senderId: sysDoc.senderId,
                senderName: sysDoc.senderName,
                text: sysDoc.text,
                isSystem: true,
                systemType: 'leave',
                createdAt: sysDoc.createdAt,
              },
            });
          })
          .catch(() => {});
      }
    }
  }
}

function clearRoomMusicTimer(roomId) {
  const key = String(roomId || '').trim();
  if (roomMusicTimers.has(key)) {
    clearTimeout(roomMusicTimers.get(key));
    roomMusicTimers.delete(key);
  }
}

function advanceNextTrack(state, startTimestamp) {
  const now = startTimestamp || Date.now();
  const mode = state.loopMode || 'off';
  if (mode === 'one' && state.current) {
    state.isPlaying = true;
    state.startedAt = now;
    state.pausedAt = 0;
    return;
  }
  if (mode === 'queue' && state.current) {
    state.queue.push({ ...state.current });
  }
  const nextItem = state.queue.shift() || null;
  state.current = nextItem;
  state.isPlaying = Boolean(nextItem);
  state.startedAt = nextItem ? now : 0;
  state.pausedAt = 0;
}

function advanceTrackIfElapsed(state) {
  const now = Date.now();
  while (state.isPlaying && state.current && Number(state.current.duration) > 0) {
    const durMs = Number(state.current.duration) * 1000;
    const endAt = Number(state.startedAt || now) + durMs;
    if (now < endAt) break;
    advanceNextTrack(state, endAt);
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
    loopMode: ['off', 'queue', 'one'].includes(state.loopMode) ? state.loopMode : 'off',
  };
  HubRoom.updateOne({ roomId: key }, { $set: { musicState: payload } }).catch(() => {});
}

async function loadRoomMusicState(roomId) {
  const key = String(roomId || '').trim();
  if (!key) return getDefaultMusicState();
  if (roomMusicStates.has(key)) {
    const cached = roomMusicStates.get(key);
    const prevId = cached.current?.id;
    const prevStart = cached.startedAt;
    advanceTrackIfElapsed(cached);
    if (cached.current?.id !== prevId || cached.startedAt !== prevStart) persistRoomMusicState(key, cached);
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
        loopMode: ['off', 'queue', 'one'].includes(doc.musicState.loopMode) ? doc.musicState.loopMode : 'off',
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
    advanceNextTrack(curState, Date.now());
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
  return { current: null, queue: [], isPlaying: false, startedAt: 0, pausedAt: 0, loopMode: 'off' };
}

function getRoomMusicState(roomId) {
  const key = String(roomId || '').trim();
  if (!roomMusicStates.has(key)) roomMusicStates.set(key, getDefaultMusicState());
  const state = roomMusicStates.get(key);
  advanceTrackIfElapsed(state);
  return state;
}

async function serializeRoomMessagesWithAvatars(history = []) {
  const missing = history.filter((m) => !m.isSystem && !m.senderAvatar);
  const avatarById = {};
  const avatarByUsername = {};

  if (missing.length > 0) {
    try {
      const uncachedIds = [];
      for (const m of missing) {
        const sid = String(m.senderId || '').trim();
        const cached = userProfileCache.get(sid);
        if (cached && Date.now() - cached.cachedAt < USER_CACHE_TTL_MS) {
          if (cached.avatarUrl) avatarById[sid] = cached.avatarUrl;
        } else if (/^[a-fA-F0-9]{24}$/.test(sid)) {
          uncachedIds.push(sid);
        }
      }
      const objectIds = [...new Set(uncachedIds)];
      const usernames = [...new Set(missing.map((m) => String(m.senderName || '').replace(/^@/, '').trim()).filter(Boolean))];
      const orClauses = [];
      if (objectIds.length) orClauses.push({ _id: { $in: objectIds } });
      if (!objectIds.length && usernames.length) orClauses.push({ username: { $in: usernames } });
      if (orClauses.length) {
        const users = await User.find({ $or: orClauses }).select('_id username avatarUrl').lean();
        for (const u of users) {
          const uid = String(u._id);
          userProfileCache.set(uid, { username: u.username, avatarUrl: u.avatarUrl || '', cachedAt: Date.now() });
          if (u.avatarUrl) {
            avatarById[uid] = u.avatarUrl;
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
      text: m.text || '',
      emojiUrl: m.emojiUrl || '',
      replyTo: m.replyTo?.messageId ? m.replyTo : null,
      mentions: Array.isArray(m.mentions) ? m.mentions : [],
      isSystem: Boolean(m.isSystem),
      systemType: m.systemType || '',
      createdAt: m.createdAt,
    };
  });
}

function registerRoomsHub(io, app) {
  if (app) {
    app.get('/api/rooms-hub/:roomId/messages', async (req, res) => {
      try {
        const roomId = String(req.params.roomId || '').trim();
        if (!roomId) return res.json({ messages: [], hasMore: false, nextCursor: null });

        const limit = Math.min(60, Math.max(5, Number(req.query.limit) || 20));
        const before = req.query.before ? String(req.query.before).trim() : '';

        const query = { roomId };
        if (before) {
          const beforeDate = new Date(before);
          if (!Number.isNaN(beforeDate.getTime())) {
            query.createdAt = { $lt: beforeDate };
          }
        }

        const docsDesc = await RoomMessage.find(query)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit + 1)
          .lean();

        const hasMore = docsDesc.length > limit;
        const pageDesc = hasMore ? docsDesc.slice(0, limit) : docsDesc;
        const pageAsc = pageDesc.reverse();
        const messages = await serializeRoomMessagesWithAvatars(pageAsc);
        const nextCursor = hasMore && messages.length > 0 ? messages[0].createdAt : null;

        res.json({ messages, hasMore, nextCursor });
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
        roomLiveUsers.delete(String(roomId));
        io.to(`hub_room:${roomId}`).emit('room_closed', { roomId });
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('join_custom_room', async ({ roomId, userId, username, avatarUrl, passcode } = {}) => {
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
          HubRoom.updateOne({ roomId }, { $addToSet: { members: uid } }).catch(() => {});
        }

        socket.join(`hub_room:${roomId}`);

        // Emit cached/DB music state immediately so song starts without waiting for chat history
        const musicStatePromise = loadRoomMusicState(roomId);
        if (roomMusicStates.has(String(roomId).trim())) {
          socket.emit('room_music_state', { roomId, music: roomMusicStates.get(String(roomId).trim()) });
        }

        // Track live user in room BEFORE setting socket.id so we know if user was already in room
        const cleanRoomId = String(roomId).trim();
        if (!roomLiveUsers.has(cleanRoomId)) roomLiveUsers.set(cleanRoomId, new Map());
        const roomMap = roomLiveUsers.get(cleanRoomId);
        const targetUid = uid || socket.id;
        const wasAlreadyInRoom = Array.from(roomMap.values()).some(
          (u) => String(u.userId) === String(targetUid)
        );

        let resolvedName = String(username || '').replace(/^@/, '').trim();
        let resolvedAvatar = String(avatarUrl || '').trim();
        if ((!resolvedName || !resolvedAvatar) && /^[a-fA-F0-9]{24}$/.test(uid)) {
          const cachedUser = userProfileCache.get(uid);
          if (cachedUser && Date.now() - cachedUser.cachedAt < USER_CACHE_TTL_MS) {
            if (!resolvedName) resolvedName = cachedUser.username || 'Member';
            if (!resolvedAvatar) resolvedAvatar = cachedUser.avatarUrl || '';
          } else {
            try {
              const uDoc = await User.findById(uid).select('username name avatarUrl').lean();
              if (uDoc) {
                if (!resolvedName) resolvedName = uDoc.username || uDoc.name || 'Member';
                if (!resolvedAvatar && uDoc.avatarUrl) resolvedAvatar = uDoc.avatarUrl;
                userProfileCache.set(uid, { username: resolvedName, avatarUrl: resolvedAvatar, cachedAt: Date.now() });
              }
            } catch {}
          }
        }
        roomMap.set(socket.id, {
          socketId: socket.id,
          userId: targetUid,
          username: resolvedName || 'Member',
          avatarUrl: resolvedAvatar,
        });
        emitRoomLiveUsers(io, cleanRoomId);

        const limit = 20;
        const [docsDesc, musicState] = await Promise.all([
          RoomMessage.find({ roomId }).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean(),
          musicStatePromise,
        ]);
        const hasMore = docsDesc.length > limit;
        const pageAsc = (hasMore ? docsDesc.slice(0, limit) : docsDesc).reverse();
        const messages = await serializeRoomMessagesWithAvatars(pageAsc);
        const nextCursor = hasMore && messages.length > 0 ? messages[0].createdAt : null;

        socket.emit('room_messages_history', { roomId, messages, hasMore, nextCursor });
        socket.emit('room_music_state', { roomId, music: musicState });

        const joinKey = `${cleanRoomId}:${targetUid}`;
        const lastJoinAt = recentJoinBroadcasts.get(joinKey) || 0;
        if (!wasAlreadyInRoom && resolvedName && Date.now() - lastJoinAt > 15000) {
          recentJoinBroadcasts.set(joinKey, Date.now());
          const joinText = `@${resolvedName} joined the room`;
          RoomMessage.create({
            roomId: cleanRoomId,
            senderId: uid || 'system',
            senderName: resolvedName,
            text: joinText,
            isSystem: true,
            systemType: 'join',
          })
            .then((sysDoc) => {
              socket.to(`hub_room:${cleanRoomId}`).emit('room_message_received', {
                roomId: cleanRoomId,
                message: {
                  id: String(sysDoc._id),
                  roomId: cleanRoomId,
                  senderId: sysDoc.senderId,
                  senderName: sysDoc.senderName,
                  text: sysDoc.text,
                  isSystem: true,
                  systemType: 'join',
                  createdAt: sysDoc.createdAt,
                },
              });
            })
            .catch(() => {});
        }
        broadcastRooms(io).catch(() => {});
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('leave_custom_room', ({ roomId } = {}) => {
      const cleanRoomId = String(roomId || '').trim();
      if (!cleanRoomId) return;
      socket.leave(`hub_room:${cleanRoomId}`);
      const map = roomLiveUsers.get(cleanRoomId);
      if (map && map.has(socket.id)) {
        const removedUser = map.get(socket.id);
        map.delete(socket.id);
        if (map.size === 0) roomLiveUsers.delete(cleanRoomId);
        emitRoomLiveUsers(io, cleanRoomId);
        const stillInRoom = getLiveUsersList(cleanRoomId).some(
          (u) => String(u.userId) === String(removedUser?.userId)
        );
        if (!stillInRoom && removedUser?.username) {
          const leaveText = `@${removedUser.username} left the room`;
          RoomMessage.create({
            roomId: cleanRoomId,
            senderId: String(removedUser.userId || 'system'),
            senderName: removedUser.username,
            text: leaveText,
            isSystem: true,
            systemType: 'leave',
          })
            .then((sysDoc) => {
              io.to(`hub_room:${cleanRoomId}`).emit('room_message_received', {
                roomId: cleanRoomId,
                message: {
                  id: String(sysDoc._id),
                  roomId: cleanRoomId,
                  senderId: sysDoc.senderId,
                  senderName: sysDoc.senderName,
                  text: sysDoc.text,
                  isSystem: true,
                  systemType: 'leave',
                  createdAt: sysDoc.createdAt,
                },
              });
            })
            .catch(() => {});
        }
      }
    });

    socket.on('get_roomshub_total_live', () => {
      socket.emit('roomshub_total_live', { totalLive: getTotalRoomHubLiveCount() });
    });

    socket.on('get_room_dms', async ({ userId } = {}) => {
      const uid = String(userId || '').trim();
      if (!uid) return;
      try {
        const docs = await RoomDirectMessage.find({
          $or: [{ fromUserId: uid }, { toUserId: uid }],
        })
          .sort({ createdAt: 1 })
          .limit(200)
          .lean();
        socket.emit('room_dms_history', {
          dms: docs.map((d) => ({
            id: String(d._id),
            roomId: d.roomId || '',
            fromUserId: d.fromUserId,
            fromUsername: d.fromUsername || 'Member',
            fromAvatar: d.fromAvatar || '',
            toUserId: d.toUserId,
            toUsername: d.toUsername || 'Member',
            toAvatar: d.toAvatar || '',
            text: d.text,
            createdAt: d.createdAt,
          })),
        });
      } catch {}
    });

    socket.on('room_dm_send', async ({ roomId, toUserId, toUsername, toAvatar, fromUserId, fromUsername, fromAvatar, text } = {}) => {
      const cleanRoomId = String(roomId || '').trim();
      const targetId = String(toUserId || '').trim();
      const senderId = String(fromUserId || '').trim();
      const cleanText = String(text || '').trim();
      if (!targetId || !senderId || !cleanText) return;

      let savedDoc = null;
      try {
        savedDoc = await RoomDirectMessage.create({
          roomId: cleanRoomId,
          fromUserId: senderId,
          fromUsername: String(fromUsername || 'Member').replace(/^@/, '').trim(),
          fromAvatar: String(fromAvatar || ''),
          toUserId: targetId,
          toUsername: String(toUsername || 'Member').replace(/^@/, '').trim(),
          toAvatar: String(toAvatar || ''),
          text: cleanText,
        });
      } catch {}

      const dmPayload = {
        id: savedDoc ? String(savedDoc._id) : `dm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        roomId: cleanRoomId,
        fromUserId: senderId,
        fromUsername: String(fromUsername || 'Member').replace(/^@/, '').trim(),
        fromAvatar: String(fromAvatar || ''),
        toUserId: targetId,
        toUsername: String(toUsername || 'Member').replace(/^@/, '').trim(),
        toAvatar: String(toAvatar || ''),
        text: cleanText,
        createdAt: savedDoc ? savedDoc.createdAt : new Date().toISOString(),
      };

      const targetSockets = new Set();
      for (const map of roomLiveUsers.values()) {
        for (const [sid, u] of map.entries()) {
          if (String(u.userId) === targetId || String(u.userId) === senderId) {
            targetSockets.add(sid);
          }
        }
      }
      targetSockets.add(socket.id);
      for (const sid of targetSockets) {
        io.to(sid).emit('room_dm_received', dmPayload);
      }
    });

    socket.on('get_room_live_users', ({ roomId } = {}) => {
      const cleanRoomId = String(roomId || '').trim();
      if (!cleanRoomId) return;
      const users = getLiveUsersList(cleanRoomId);
      socket.emit('room_live_users', { roomId: cleanRoomId, count: users.length, users });
    });

    socket.on('disconnect', () => {
      removeSocketFromAllRooms(io, socket.id);
    });

    socket.on('send_room_message', async ({ roomId, senderId, senderName, senderAvatar, clientMsgId, text, emojiUrl, replyTo } = {}) => {
      try {
        const cleanText = String(text || '').trim();
        const cleanEmojiUrl = String(emojiUrl || '').trim();
        const uid = String(senderId || '').trim();
        if (!roomId || !uid || (!cleanText && !cleanEmojiUrl)) return;

        const doc = await HubRoom.findOne({ roomId, isActive: true }).lean();
        if (!doc) return;

        let avatar = String(senderAvatar || '').trim();
        if (!avatar) {
          const cached = userProfileCache.get(uid);
          if (cached?.avatarUrl) {
            avatar = cached.avatarUrl;
          } else {
            try {
              let u = /^[a-fA-F0-9]{24}$/.test(uid)
                ? await User.findById(uid).select('avatarUrl').lean()
                : null;
              if (!u && senderName) {
                u = await User.findOne({ username: String(senderName).replace(/^@/, '').trim() }).select('avatarUrl').lean();
              }
              if (u?.avatarUrl) {
                avatar = String(u.avatarUrl);
                userProfileCache.set(uid, { username: senderName, avatarUrl: avatar, cachedAt: Date.now() });
              }
            } catch { }
          }
        }

        const cleanReply = replyTo && replyTo.messageId
          ? {
              messageId: String(replyTo.messageId || ''),
              senderId: String(replyTo.senderId || ''),
              senderName: String(replyTo.senderName || '').replace(/^@/, '').trim(),
              text: String(replyTo.text || '').slice(0, 140),
              emojiUrl: String(replyTo.emojiUrl || ''),
            }
          : undefined;

        const mentionMatches = cleanText.match(/@([a-zA-Z0-9_.-]+)/g) || [];
        const mentions = [...new Set(mentionMatches.map((m) => m.slice(1).toLowerCase()))];

        const msg = await RoomMessage.create({
          roomId,
          senderId: uid,
          senderName: senderName || 'Member',
          senderAvatar: avatar,
          text: cleanText,
          emojiUrl: cleanEmojiUrl,
          replyTo: cleanReply,
          mentions,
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
            text: msg.text || '',
            emojiUrl: msg.emojiUrl || '',
            replyTo: cleanReply || null,
            mentions,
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
      } else if (action === 'set_title') {
        const vid = String(payload.videoId || '').trim();
        const newTitle = String(payload.title || '').trim().slice(0, 80);
        if (!vid || !newTitle) return;
        let changed = false;
        if (state.current && state.current.videoId === vid) {
          state.current.title = newTitle;
          changed = true;
        }
        for (const q of state.queue) {
          if (q.videoId === vid) {
            q.title = newTitle;
            changed = true;
          }
        }
        if (!changed) return;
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
      } else if (action === 'loop') {
        const allowed = ['off', 'queue', 'one'];
        if (payload.loopMode && allowed.includes(String(payload.loopMode))) {
          state.loopMode = String(payload.loopMode);
        } else {
          const curIdx = allowed.indexOf(state.loopMode || 'off');
          state.loopMode = allowed[(curIdx + 1) % allowed.length];
        }
      } else if (action === 'next') {
        if (payload.trackId && state.current && String(state.current.id) !== String(payload.trackId)) return;
        advanceNextTrack(state, now);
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
