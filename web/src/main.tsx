import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { installGitHubMock } from './github/setup';
import { installPublicCache } from './lib/publicCache';
import './styles.css';

installGitHubMock();
installPublicCache();

// La APK Android usa sus propios botones flotantes: se oculta la navegación del sitio.
if (/AlquileresQvaAndroid/i.test(navigator.userAgent) || 'AndroidBridge' in window) {
  document.body.classList.add('android-app');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
