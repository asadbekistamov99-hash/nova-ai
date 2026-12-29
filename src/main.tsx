import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { Notch } from './notch/Notch';
import './index.css';

const isNotch = new URLSearchParams(location.search).has('notch');
if (isNotch) document.documentElement.classList.add('notch-page');

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>{isNotch ? <Notch /> : <App />}</React.StrictMode>
);
