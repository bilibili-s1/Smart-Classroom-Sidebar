import React from 'react';
import ReactDOM from 'react-dom/client';
import { LockScreen } from './components/LockScreen';
import './styles.css';
import './lock.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><LockScreen /></React.StrictMode>,
);
