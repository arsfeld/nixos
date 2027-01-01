// Cargo signs, drawn in strokes on a 24 by 24 square, and the few other marks the screens need.
import { CARGO } from './data.js';
const P = {
  people: '<circle cx="12" cy="7.500" r="3.600"/><path d="M5 20c0-5 3-7.500 7-7.500s7 2.500 7 7.500"/>',
  coal: '<path d="M3.500 18.500l2-5 4-1 2.500 3-1 3ZM12 18.500l1.500-4.500 4.500-.5 2.500 5ZM8 11.500l2-5 4.500-.5 2 4.500-3 2.500Z"/>',
  ore: '<path d="M4 18l2-8 5-4.500 6 1.500 3 6-2 5ZM6 10l6 2.500 5-5M12 12.500 11 18"/>',
  steel: '<path d="M5 5h14M5 19h14M12 5v14M8 5v1.500M16 5v1.500M8 19v-1.500M16 19v-1.500"/>',
  logs: '<circle cx="7.500" cy="16" r="3.700"/><circle cx="16.500" cy="16" r="3.700"/><circle cx="12" cy="8.200" r="3.700"/>',
  lumber: '<path d="M3.500 18.500h17M3.500 14h17M6 9.500h12M6 9.500V5h12v4.500M3.500 14v4.500M20.500 14v4.500M6 9.500V14M18 9.500V14"/>',
  grain: '<path d="M12 21V8M12 8c-2-1.500-2-4 0-5.500C14 4 14 6.500 12 8ZM12 13c-3 0-4.500-1.500-4.500-4C10 9 12 10.500 12 13ZM12 13c3 0 4.500-1.500 4.500-4C14 9 12 10.500 12 13ZM12 18c-3 0-4.500-1.500-4.500-4C10 14 12 15.500 12 18ZM12 18c3 0 4.500-1.500 4.500-4C14 14 12 15.500 12 18Z"/>',
  food: '<path d="M4 11.500C4 8 7.500 6 12 6s8 2 8 5.500c0 1.500-1 2.300-2 2.500v5H6v-5c-1-.2-2-1-2-2.500ZM9.500 9.500l1 2.500M13.500 9.500l1 2.500"/>',
  oil: '<path d="M12 3.500c3.500 4.500 5.500 7.500 5.500 10.500a5.500 5.500 0 0 1-11 0C6.500 11 8.500 8 12 3.500Z"/>',
  fuel: '<path d="M6 20.500V8l3-3.500h9v16ZM9.500 4.500V8H6M10 12l4.500 5M14.500 12 10 17"/>',
  goods: '<path d="M4 7.500 12 3.500l8 4v9l-8 4-8-4ZM4 7.500l8 4 8-4M12 11.500v9"/>',
};
export const sign = (c) => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[c]}</svg>`;
export const ink = (c) => (['people', 'lumber', 'grain'].includes(c) ? '#1d2b40' : '#fff8e6');
export const dot = (c, hollow) => `<i class="${hollow ? 'in' : ''}" style="--c:${CARGO[c].color};--k:${ink(c)}">${sign(c)}</i>`;
export const chip = (c, text = CARGO[c].name, hollow = false, cls = '') => `<span class="chip ${cls}">${dot(c, hollow)}${text}</span>`;
export const STAR = '<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8Z"/>';
export const star = (on) => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}">${STAR}</svg>`;
export const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
