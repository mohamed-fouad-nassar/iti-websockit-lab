import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import './Chat.css';

const socket = io('http://localhost:5000');

function Chat({ user, onLogout }) {
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]);
  const messagesEndRef = useRef(null);
  const activeChatRef = useRef(activeChat);

  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);

  useEffect(() => {
    socket.emit('join', user.username);

    socket.on('users_online', (users) => setOnlineUsers(users));

    socket.on('groups', (userGroups) => setGroups(userGroups));

    socket.on('message_history', (data) => {
      setMessages(data.messages);
    });

    socket.on('new_message', (message) => {
      const current = activeChatRef.current;
      if (!current) return;

      let match = false;
      if (message.type === 'dm' && current.type === 'dm') {
        const participants = [message.sender, message.receiver].sort();
        const chatUsers = [user.username, current.id].sort();
        match =
          participants[0] === chatUsers[0] && participants[1] === chatUsers[1];
      } else if (message.type === 'group' && current.type === 'group') {
        match = message.groupId === current.id;
      }

      if (match) {
        setMessages((prev) => [...prev, message]);
      }
    });

    fetch('/api/users')
      .then((res) => res.json())
      .then((data) =>
        setUsers(data.filter((u) => u.username !== user.username))
      );

    return () => {
      socket.off('users_online');
      socket.off('groups');
      socket.off('message_history');
      socket.off('new_message');
    };
  }, [user.username]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const openDM = (otherUser) => {
    setActiveChat({ type: 'dm', id: otherUser, label: otherUser });
    setMessages([]);
    socket.emit('join_dm', otherUser);
  };

  const openGroup = (group) => {
    setActiveChat({ type: 'group', id: group._id, label: group.name });
    setMessages([]);
    socket.emit('join_group', group._id);
  };

  const sendMessage = (e) => {
    e.preventDefault();
    if (!input.trim() || !activeChat) return;

    socket.emit('send_message', {
      type: activeChat.type,
      to: activeChat.id,
      content: input.trim(),
    });
    setInput('');
  };

  const createGroup = async () => {
    if (!groupName.trim() || selectedMembers.length === 0) return;

    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: groupName.trim(),
        members: [...selectedMembers, user.username],
        createdBy: user.username,
      }),
    });
    const group = await res.json();
    setGroups((prev) => [...prev, group]);
    setShowCreateGroup(false);
    setGroupName('');
    setSelectedMembers([]);
  };

  const toggleMember = (username) => {
    setSelectedMembers((prev) =>
      prev.includes(username)
        ? prev.filter((m) => m !== username)
        : [...prev, username]
    );
  };

  return (
    <div className="chat">
      <div className="sidebar">
        <div className="sidebar-header">
          <h2>Chats</h2>
          <div className="sidebar-header-actions">
            <span className="logged-in-user">{user.username}</span>
            <button className="btn-logout" onClick={onLogout}>
              Logout
            </button>
          </div>
        </div>

        <div className="sidebar-section">
          <h3>Direct Messages</h3>
          <div className="user-list">
            {users.map((u) => (
              <div
                key={u.username}
                className={`user-item ${
                  activeChat?.type === 'dm' && activeChat?.id === u.username
                    ? 'active'
                    : ''
                }`}
                onClick={() => openDM(u.username)}
              >
                <span
                  className={`status-dot ${
                    onlineUsers.includes(u.username) ? 'online' : 'offline'
                  }`}
                />
                {u.username}
              </div>
            ))}
          </div>
        </div>

        <div className="sidebar-section">
          <div className="section-header">
            <h3>Groups</h3>
            <button
              className="btn-add"
              onClick={() => setShowCreateGroup(true)}
            >
              +
            </button>
          </div>
          <div className="group-list">
            {groups.map((g) => (
              <div
                key={g._id}
                className={`group-item ${
                  activeChat?.type === 'group' && activeChat?.id === g._id
                    ? 'active'
                    : ''
                }`}
                onClick={() => openGroup(g)}
              >
                <span className="group-icon">#</span>
                {g.name}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="main">
        {activeChat ? (
          <>
            <div className="chat-header">
              <h3>
                {activeChat.type === 'dm' ? '@' : '#'}
                {activeChat.label}
              </h3>
            </div>
            <div className="messages">
              {messages.map((msg, i) => (
                <div
                  key={msg._id || i}
                  className={`message ${
                    msg.sender === user.username ? 'sent' : 'received'
                  }`}
                >
                  <div className="message-sender">{msg.sender}</div>
                  <div className="message-content">{msg.content}</div>
                  <div className="message-time">
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            <form className="input-area" onSubmit={sendMessage}>
              <input
                type="text"
                placeholder="Type a message..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button type="submit">Send</button>
            </form>
          </>
        ) : (
          <div className="no-chat">
            <div className="no-chat-content">
              <h2>Welcome, {user.username}!</h2>
              <p>Select a chat from the sidebar to start messaging</p>
            </div>
          </div>
        )}
      </div>

      {showCreateGroup && (
        <div className="modal-overlay" onClick={() => setShowCreateGroup(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Create Group</h3>
            <input
              type="text"
              placeholder="Group name"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <h4>Select Members</h4>
            <div className="member-list">
              {users.map((u) => (
                <label key={u.username} className="member-item">
                  <input
                    type="checkbox"
                    checked={selectedMembers.includes(u.username)}
                    onChange={() => toggleMember(u.username)}
                  />
                  {u.username}
                </label>
              ))}
            </div>
            <div className="modal-actions">
              <button
                className="btn-primary"
                onClick={createGroup}
                disabled={!groupName.trim() || selectedMembers.length === 0}
              >
                Create
              </button>
              <button
                className="btn-secondary"
                onClick={() => setShowCreateGroup(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Chat;
