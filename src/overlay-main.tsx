import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Overlay } from './components/Overlay';
import './overlay.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Overlay />
  </StrictMode>,
);
