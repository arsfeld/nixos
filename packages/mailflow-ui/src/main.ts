import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

if (import.meta.env.VITE_MOCK) (await import('./mock')).installMock();

mount(App, { target: document.getElementById('app')! });
