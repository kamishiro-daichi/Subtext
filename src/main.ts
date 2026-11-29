import './style.css';
import { mount } from './app';
import { APP_NAME } from './i18n';
import { registerOfflineShell } from './offline';

document.title = APP_NAME;
const root = document.querySelector<HTMLElement>('#app');
if (root) mount(root);

registerOfflineShell();
