import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';

// Demo build entry: fonts come from Google Fonts (see index-demo.html), not bundled.
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
