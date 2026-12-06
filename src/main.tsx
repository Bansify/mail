import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {applyEmbedMode} from './lib/embedMode';

// Must run before the first paint, or the full header flashes before it is hidden.
applyEmbedMode();

createRoot(document.getElementById('root')!).render(<App />);
