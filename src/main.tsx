import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DesktopClock } from './look/DesktopClock';
import { Captions } from './look/Captions';
import { Notch } from './notch/Notch';
import { Setup } from './setup/Setup';
import './index.css';

const query = new URLSearchParams(location.search);
const Page = query.has('notch') ? Notch : query.has('clock') ? DesktopClock : query.has('captions') ? Captions : query.has('setup') ? Setup : App;
if (Page !== App) document.documentElement.classList.add('notch-page');

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode><Page /></React.StrictMode>
);
