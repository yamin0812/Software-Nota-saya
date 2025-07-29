import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App'; // Ini akan mengimpor komponen App dari App.js

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);