import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NoticePopup } from './components/NoticePopup';
import './notice.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NoticePopup />
  </StrictMode>,
);
