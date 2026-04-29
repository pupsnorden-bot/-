import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.js';
import './index.css';

window.Telegram?.WebApp?.ready();
window.Telegram?.WebApp?.expand();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element was not found');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
