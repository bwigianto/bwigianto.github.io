import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { DecisionProvider } from './context/DecisionContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DecisionProvider>
      <App />
    </DecisionProvider>
  </StrictMode>,
);
