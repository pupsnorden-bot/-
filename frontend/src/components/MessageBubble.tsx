import React from 'react';

interface MessageBubbleProps {
  message: string;
  sender: 'user' | 'ai';
  timestamp: Date;
}

const MessageBubble: React.FC<MessageBubbleProps> = ({ message, sender, timestamp }) => {
  const time = timestamp.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const isUser = sender === 'user';

  return (
    <div className={`message-row ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`message-bubble ${isUser ? 'message-bubble-user' : 'message-bubble-ai'}`}>
        <div className="message-bubble-header">
          <span>{isUser ? 'Ты' : 'Nexus-Бро'}</span>
          <span>{time}</span>
        </div>
        <div className="message-bubble-text">{message}</div>
      </div>
    </div>
  );
};

export default MessageBubble;
