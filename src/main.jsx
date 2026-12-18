import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { AppProvider } from './store.jsx';
import { ImportQueueProvider } from './importQueue.jsx';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppProvider>
      <ImportQueueProvider>
        <App />
      </ImportQueueProvider>
    </AppProvider>
  </React.StrictMode>
);
