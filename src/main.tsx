import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope/index.css';
import '@fontsource/noto-serif-sc/chinese-simplified-600.css';
import './styles/base.css';
import './styles/app.css';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);
