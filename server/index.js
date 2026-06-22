const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');

const User = require('./models/User');
const Message = require('./models/Message');
const Group = require('./models/Group');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());

mongoose
  .connect('mongodb://localhost:27017/chat-app')
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));

const onlineUsers = new Map();

app.post('/api/login', async (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ error: 'Username required' });

  let user = await User.findOne({ username });
  if (!user) {
    user = new User({ username });
    await user.save();
  }
  res.json({ user: { username: user.username } });
});

app.get('/api/users', async (_req, res) => {
  const users = await User.find({}, 'username');
  res.json(users);
});

app.post('/api/groups', async (req, res) => {
  const { name, members, createdBy } = req.body;
  if (!name || !members || !createdBy) {
    return res.status(400).json({ error: 'Missing fields' });
  }
  const group = new Group({ name, members, createdBy });
  await group.save();
  res.json(group);
});

app.get('/api/groups/:username', async (req, res) => {
  const groups = await Group.find({ members: req.params.username });
  res.json(groups);
});

io.on('connection', (socket) => {
  socket.on('join', async (username) => {
    onlineUsers.set(socket.id, username);
    socket.username = username;
    io.emit('users_online', Array.from(onlineUsers.values()));

    const groups = await Group.find({ members: username });
    socket.emit('groups', groups);
  });

  socket.on('join_dm', async (otherUser) => {
    if (!socket.username) return;
    const users = [socket.username, otherUser].sort();
    const room = `dm:${users[0]}:${users[1]}`;
    socket.join(room);

    const messages = await Message.find({
      type: 'dm',
      $or: [
        { sender: socket.username, receiver: otherUser },
        { sender: otherUser, receiver: socket.username },
      ],
    }).sort({ timestamp: 1 });

    socket.emit('message_history', { type: 'dm', messages, otherUser });
  });

  socket.on('join_group', async (groupId) => {
    if (!socket.username) return;
    const room = `group:${groupId}`;
    socket.join(room);

    const messages = await Message.find({ type: 'group', groupId }).sort({
      timestamp: 1,
    });

    socket.emit('message_history', { type: 'group', messages, groupId });
  });

  socket.on('send_message', async (data) => {
    const { type, to, content } = data;
    const sender = socket.username;
    if (!sender || !content) return;

    const messageData = { sender, type, content, timestamp: new Date() };
    let room;

    if (type === 'dm') {
      messageData.receiver = to;
      const users = [sender, to].sort();
      room = `dm:${users[0]}:${users[1]}`;
    } else if (type === 'group') {
      messageData.groupId = to;
      room = `group:${to}`;
    }

    const message = await Message.create(messageData);
    io.to(room).emit('new_message', message);
  });

  socket.on('disconnect', () => {
    onlineUsers.delete(socket.id);
    io.emit('users_online', Array.from(onlineUsers.values()));
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
